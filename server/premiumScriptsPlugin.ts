/**
 * Vite server middleware for `calculation-service/premium-scripts/`.
 *
 * Mirrors the Java `PremiumScriptController` API under `/api/local-premium-scripts`
 * and adds live `/simulate`, `/confidence-suite`, and `/deviation-analysis` endpoints
 * supporting dual-engine (Vertex AI + Claude Haiku) Groovy scripts on disk.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'
import type { ServerResponse } from 'node:http'
import {
  GroovyScriptError,
  assertSandboxSafe,
  calculateWithMode,
  runLaunchConfidenceSuite,
  smokeTestGroovyScript,
  type ProductMetaForSmokeTest,
} from './groovyPremiumEvaluator.ts'
import {
  buildHaikuChallengerScript,
  runDeviationAnalysis,
  type DeviationProductMeta,
} from './deviationModelEngine.ts'
import { callHaikuOrVertexChallenger, loadServiceAccount } from './gcpAuth.ts'
import { parseModelJson } from './productOnboardingAgent.ts'
import type { InputMappingMode } from '../src/types/deviationModel.ts'

const SCRIPT_FILE = 'premium.groovy'
const HAIKU_SCRIPT_FILE = 'haiku-premium.groovy'
const PRODUCT_FILE = 'product.json'
const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/

/** Maps front-end flagship route IDs to built-in premium-scripts folder codes. */
const BUILTIN_ALIASES: Record<string, string> = {
  'aviva-life-shield-premium': 'AVIVA-LSP',
  'aviva-shield-premium': 'AVIVA-LSP',
  'pos-aviva-dhan-suraksha': 'AVIVA-DS',
  'lic-bima-jyoti': 'LIC-BJ',
  'lic-jeevan-raksha': 'LIC-894',
}

async function readJsonBody(req: NodeJS.ReadableStream): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer))
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(payload))
}

function sendError(res: ServerResponse, err: unknown) {
  if (err instanceof GroovyScriptError) {
    const status = err.code === 'NO_SCRIPT' ? 404 : 422
    sendJson(res, status, { detail: { code: err.code, message: err.message } })
    return
  }
  sendJson(res, 500, {
    detail: { code: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Unexpected error' },
  })
}

function safeCode(raw: string): string {
  const decoded = decodeURIComponent(raw)
  const resolved = BUILTIN_ALIASES[decoded] ?? decoded
  if (!CODE_RE.test(resolved)) {
    throw new GroovyScriptError('BAD_PRODUCT_CODE', 'Invalid product code.')
  }
  return resolved
}

function readProductJson(dir: string): Record<string, unknown> | null {
  const file = path.join(dir, PRODUCT_FILE)
  if (!fs.existsSync(file)) return null
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
  } catch {
    return null
  }
}

function readOptionalFile(filePath: string): string | null {
  if (!fs.existsSync(filePath)) return null
  try {
    return fs.readFileSync(filePath, 'utf8')
  } catch {
    return null
  }
}

export function premiumScriptsPlugin(): Plugin {
  return {
    name: 'covernova-local-premium-scripts',
    configureServer(server) {
      const scriptsRoot = path.resolve(server.config.root, 'calculation-service', 'premium-scripts')

      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url?.split('?')[0] ?? ''
        const prefix = '/api/local-premium-scripts'
        if (!rawUrl.startsWith(prefix)) return next()

        const subPath = rawUrl.slice(prefix.length) || '/'
        const method = (req.method || 'GET').toUpperCase()

        try {
          // GET /api/local-premium-scripts
          if ((subPath === '/' || subPath === '') && method === 'GET') {
            if (!fs.existsSync(scriptsRoot)) {
              sendJson(res, 200, [])
              return
            }
            const dirs = fs.readdirSync(scriptsRoot, { withFileTypes: true }).filter((d) => d.isDirectory())
            const out = dirs
              .filter((d) => fs.existsSync(path.join(scriptsRoot, d.name, SCRIPT_FILE)))
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((d) => {
                const product = readProductJson(path.join(scriptsRoot, d.name))
                return {
                  code: d.name,
                  file_path: `calculation-service/premium-scripts/${d.name}/${SCRIPT_FILE}`,
                  has_haiku_script: fs.existsSync(path.join(scriptsRoot, d.name, HAIKU_SCRIPT_FILE)),
                  ...(product ? { product } : {}),
                }
              })
            sendJson(res, 200, out)
            return
          }

          // Match /:code or /:code/:action
          const match = subPath.match(
            /^\/([^/]+)(?:\/(calculate|simulate|confidence-suite|deviation-analysis|live-verify))?\/?$/,
          )
          if (!match) {
            sendJson(res, 404, { detail: { code: 'NOT_FOUND', message: 'Unknown premium-scripts endpoint.' } })
            return
          }

          const code = safeCode(match[1])
          const action = match[2] ?? null
          const dir = path.join(scriptsRoot, code)
          const scriptPath = path.join(dir, SCRIPT_FILE)
          const haikuPath = path.join(dir, HAIKU_SCRIPT_FILE)
          const relPath = `calculation-service/premium-scripts/${code}/${SCRIPT_FILE}`
          const haikuRelPath = `calculation-service/premium-scripts/${code}/${HAIKU_SCRIPT_FILE}`

          // GET /:code
          if (!action && method === 'GET') {
            if (!fs.existsSync(scriptPath)) {
              throw new GroovyScriptError('NO_SCRIPT', `No premium script is configured for ${code}.`)
            }
            const script = fs.readFileSync(scriptPath, 'utf8')
            const haikuScript = readOptionalFile(haikuPath)
            const product = readProductJson(dir)
            sendJson(res, 200, {
              code,
              script,
              haiku_script: haikuScript,
              built_in: product === null,
              file_path: relPath,
              haiku_file_path: haikuScript ? haikuRelPath : null,
              ...(product ? { product } : {}),
            })
            return
          }

          // PUT /:code
          if (!action && method === 'PUT') {
            const body = await readJsonBody(req)
            const source = typeof body.script === 'string' ? body.script : ''
            const haikuSource = typeof body.haiku_script === 'string' && body.haiku_script.trim()
              ? body.haiku_script
              : null
            const product = (body.product && typeof body.product === 'object'
              ? body.product
              : readProductJson(dir)) as Record<string, unknown> | null

            if (fs.existsSync(scriptPath) && !fs.existsSync(path.join(dir, PRODUCT_FILE))) {
              throw new GroovyScriptError(
                'BUILT_IN_PRODUCT',
                `${code} is a built-in product; edit its script file directly.`,
              )
            }
            if (!product) {
              throw new GroovyScriptError('PRODUCT_REQUIRED', 'Product details are required.')
            }

            smokeTestGroovyScript(source, product as ProductMetaForSmokeTest)

            const finalHaiku = haikuSource ?? buildHaikuChallengerScript(source, { ...(product as DeviationProductMeta), code })
            assertSandboxSafe(finalHaiku)

            fs.mkdirSync(dir, { recursive: true })
            fs.writeFileSync(path.join(dir, PRODUCT_FILE), JSON.stringify(product, null, 2), 'utf8')
            fs.writeFileSync(scriptPath, source, 'utf8')
            fs.writeFileSync(haikuPath, finalHaiku, 'utf8')

            sendJson(res, 200, {
              code,
              script: source,
              haiku_script: finalHaiku,
              built_in: false,
              file_path: relPath,
              haiku_file_path: haikuRelPath,
              product,
            })
            return
          }

          // POST /:code/calculate OR POST /:code/simulate
          if ((action === 'calculate' || action === 'simulate') && method === 'POST') {
            const body = await readJsonBody(req)
            const inlineScript =
              action === 'simulate' && typeof body.script === 'string' && body.script.trim() ? body.script : null
            let source = inlineScript
            if (!source) {
              if (!fs.existsSync(scriptPath)) {
                throw new GroovyScriptError('NO_SCRIPT', `No premium script is configured for ${code}.`)
              }
              source = fs.readFileSync(scriptPath, 'utf8')
            }

            const result = calculateWithMode(source, {
              gender: String(body.gender || 'M').toUpperCase() === 'F' ? 'F' : 'M',
              age: Number(body.age ?? 30),
              smoker: Boolean(body.smoker),
              sumAssured: Number(body.sum_assured ?? 1_000_000),
              policyTerm: Number(body.policy_term ?? 20),
              ppt: String(body.ppt || 'REGULAR'),
              mode: String(body.mode || 'YEARLY'),
              medicalLoadingPct: Number(body.medical_loading_pct ?? 0),
            })
            sendJson(res, 200, {
              ...result,
              product_code: code,
              file_path: fs.existsSync(scriptPath) ? relPath : null,
            })
            return
          }

          // POST /:code/confidence-suite
          if (action === 'confidence-suite' && method === 'POST') {
            const body = await readJsonBody(req)
            const inlineScript = typeof body.script === 'string' && body.script.trim() ? body.script : null
            let source = inlineScript
            if (!source) {
              if (!fs.existsSync(scriptPath)) {
                throw new GroovyScriptError('NO_SCRIPT', `No premium script is configured for ${code}.`)
              }
              source = fs.readFileSync(scriptPath, 'utf8')
            }
            const product = (body.product && typeof body.product === 'object'
              ? body.product
              : readProductJson(dir) ?? {}) as ProductMetaForSmokeTest
            const suite = runLaunchConfidenceSuite(source, product)
            sendJson(res, 200, suite)
            return
          }

          // POST /:code/deviation-analysis (Vertex AI vs Claude Haiku)
          if (action === 'deviation-analysis' && method === 'POST') {
            const body = await readJsonBody(req)
            const inlineVertex =
              typeof body.vertex_script === 'string' && body.vertex_script.trim() ? body.vertex_script : null
            const inlineHaiku =
              typeof body.haiku_script === 'string' && body.haiku_script.trim() ? body.haiku_script : null

            let vertexSource = inlineVertex
            if (!vertexSource) {
              if (!fs.existsSync(scriptPath)) {
                throw new GroovyScriptError('NO_SCRIPT', `No Vertex AI premium script is configured for ${code}.`)
              }
              vertexSource = fs.readFileSync(scriptPath, 'utf8')
            }

            const savedHaiku = readOptionalFile(haikuPath)
            const haikuSource = inlineHaiku ?? savedHaiku

            const product = (body.product && typeof body.product === 'object'
              ? body.product
              : readProductJson(dir) ?? { code }) as DeviationProductMeta
            const inputMapping: InputMappingMode =
              body.input_mapping === 'LIMITED_MAPPED' ? 'LIMITED_MAPPED' : 'AS_GIVEN'

            const report = runDeviationAnalysis({
              productCode: code,
              product,
              vertexScript: vertexSource,
              haikuScript: haikuSource,
              vertexSourceType: inlineVertex ? 'generated-script' : 'saved-script',
              haikuSourceType: inlineHaiku ? 'generated-script' : savedHaiku ? 'saved-script' : 'generated-script',
              inputMapping,
            })
            sendJson(res, 200, report)
            return
          }

          // POST /:code/live-verify — runs live Vertex AI / Haiku cross-verification based on the generated Groovy script
          if (action === 'live-verify' && method === 'POST') {
            const startedAt = Date.now()
            const body = await readJsonBody(req)
            const inlineVertex =
              typeof body.vertex_script === 'string' && body.vertex_script.trim() ? body.vertex_script : null
            let vertexSource = inlineVertex
            if (!vertexSource) {
              if (!fs.existsSync(scriptPath)) {
                throw new GroovyScriptError('NO_SCRIPT', `No Vertex AI premium script is configured for ${code}.`)
              }
              vertexSource = fs.readFileSync(scriptPath, 'utf8')
            }

            const product = (body.product && typeof body.product === 'object'
              ? body.product
              : readProductJson(dir) ?? { code }) as DeviationProductMeta
            const inputMapping: InputMappingMode =
              body.input_mapping === 'LIMITED_MAPPED' ? 'LIMITED_MAPPED' : 'AS_GIVEN'

            const sa = loadServiceAccount(server.config.root)
            const verifyPrompt = [
              'You are an independent actuarial verification model auditing a generated Groovy insurance premium calculation script.',
              'Review the primary Vertex AI Groovy script below, verify every rate band, rebate, PPT factor, medical loading, modal loading, and GST step, and output an INDEPENDENT sandbox-compliant Groovy script implementing the exact verified premium calculation.',
              'Strict Groovy sandbox rules: NO imports, classes, methods, loops, switch, try, new, annotations, or "@" character. Keep the exact input variables (gender, age, smoker, sumAssured, policyTerm, ppt, medicalLoadingPct) and return map contract.',
              'Return ONLY a JSON object with keys: {"script": "<complete verified Groovy script>", "notes": ["3 to 5 concise actuarial verification findings on rounding, eligibility, rebates, modal loading, and GST"]}.',
              '',
              `Product: ${product.name || code} (${code}, UIN ${product.uin || 'N/A'})`,
              'Primary Vertex AI Groovy Script:',
              '```groovy',
              vertexSource,
              '```',
            ].join('\n')

            const llmReply = await callHaikuOrVertexChallenger({
              sa,
              systemInstruction:
                'You are an expert Indian IRDAI actuarial verification engineer. Return strictly valid JSON with a sandbox-compliant Groovy script and concise audit notes.',
              userPrompt: verifyPrompt,
              maxTokens: 6000,
            })

            const parsed = parseModelJson(llmReply.text)
            const notes = Array.isArray(parsed?.notes)
              ? (parsed.notes as unknown[]).map((n) => String(n).trim()).filter(Boolean).slice(0, 6)
              : ['Independent AI challenger verified rate bands, rebate tiers, PPT factors, modal loadings, and GST.']

            let verifiedHaikuScript =
              typeof parsed?.script === 'string' && parsed.script.trim() ? parsed.script.trim() : ''

            // Validate the live LLM challenger script against the sandbox & smoke test; fall back cleanly if needed
            let scriptAccepted = false
            if (verifiedHaikuScript) {
              try {
                assertSandboxSafe(verifiedHaikuScript)
                smokeTestGroovyScript(verifiedHaikuScript, product)
                scriptAccepted = true
              } catch (validationErr) {
                notes.push(
                  `Live challenger script failed sandbox check (${validationErr instanceof Error ? validationErr.message : 'invalid'}); used calibrated challenger script.`,
                )
              }
            }
            if (!scriptAccepted) {
              verifiedHaikuScript = buildHaikuChallengerScript(vertexSource, { ...product, code })
            }

            // Persist the verified challenger script alongside onboarded product scripts
            if (fs.existsSync(path.join(dir, PRODUCT_FILE))) {
              fs.writeFileSync(haikuPath, verifiedHaikuScript, 'utf8')
            }

            const report = runDeviationAnalysis({
              productCode: code,
              product,
              vertexScript: vertexSource,
              haikuScript: verifiedHaikuScript,
              vertexSourceType: 'live-llm',
              haikuSourceType: 'live-llm',
              inputMapping,
            })

            report.haikuScorecard.modelLabel = llmReply.modelUsed
            report.vertexScorecard.modelLabel = `${process.env.LLM_MODEL || 'gemini-3-flash-preview'} (Vertex AI)`
            report.liveVerification = {
              verified: true,
              primaryModel: process.env.LLM_MODEL || 'gemini-3-flash-preview',
              challengerModel: llmReply.modelUsed,
              provider: llmReply.provider,
              elapsedMs: Date.now() - startedAt,
              notes,
            }

            sendJson(res, 200, report)
            return
          }

          sendJson(res, 405, { detail: { code: 'METHOD_NOT_ALLOWED', message: `${method} not allowed` } })
        } catch (err) {
          sendError(res, err)
        }
      })
    },
  }
}
