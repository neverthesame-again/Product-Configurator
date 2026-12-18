import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import type { Plugin } from 'vite'
import type { ServerResponse } from 'node:http'
import {
  NAME_RECOVERY_PROMPT,
  SYSTEM_INSTRUCTION as ONBOARDING_SYSTEM_INSTRUCTION,
  buildPrompt as buildOnboardingPrompt,
  isInvalidProductName,
  jsonTemplateFor as onboardingJsonTemplate,
  maxTokensFor as onboardingMaxTokens,
  parseModelJson,
  parseOnboardingRequest,
  schemaFor as onboardingSchemaFor,
} from './productOnboardingAgent.ts'
import { callHaikuOrVertexChallenger } from './gcpAuth.ts'

interface ServiceAccountJson {
  project_id: string
  private_key_id: string
  private_key: string
  client_email: string
  token_uri: string
}

interface TokenCache {
  accessToken: string
  expiresAtMs: number
}

const DEFAULT_LOCATION = 'global'
const DEFAULT_MODEL = 'gemini-3-flash-preview'
const ALLOWED_MODELS = new Set(['gemini-3-flash-preview', 'gemini-3.1-pro-preview'])

let cachedAccount: ServiceAccountJson | null | undefined = undefined
let tokenCache: TokenCache | null = null

function loadServiceAccount(rootDir: string): ServiceAccountJson | null {
  if (cachedAccount !== undefined) return cachedAccount
  const candidates = [
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    path.join(rootDir, '.secrets', 'gcp-service-account.json'),
  ].filter(Boolean) as string[]

  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as ServiceAccountJson
        if (parsed.project_id && parsed.private_key && parsed.client_email && parsed.token_uri) {
          cachedAccount = parsed
          return parsed
        }
      }
    } catch {
      // try next path
    }
  }
  cachedAccount = null
  return null
}

function base64Url(input: string | Record<string, unknown>): string {
  const str = typeof input === 'string' ? input : JSON.stringify(input)
  return Buffer.from(str, 'utf8').toString('base64url')
}

async function getAccessToken(sa: ServiceAccountJson): Promise<string> {
  if (tokenCache && Date.now() < tokenCache.expiresAtMs - 300_000) {
    return tokenCache.accessToken
  }
  const now = Math.floor(Date.now() / 1000)
  const header = base64Url({ alg: 'RS256', typ: 'JWT', kid: sa.private_key_id })
  const claim = base64Url({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud: sa.token_uri,
    exp: now + 3600,
    iat: now,
  })
  const unsigned = `${header}.${claim}`
  const signature = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.private_key, 'base64url')
  const assertion = `${unsigned}.${signature}`

  const resp = await fetch(sa.token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  })
  const data = (await resp.json()) as { access_token?: string; expires_in?: number; error_description?: string }
  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || `OAuth token exchange failed (${resp.status})`)
  }
  tokenCache = {
    accessToken: data.access_token,
    expiresAtMs: Date.now() + (data.expires_in ?? 3600) * 1000,
  }
  return tokenCache.accessToken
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

interface VertexResult {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> }
    finishReason?: string
  }>
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number }
  error?: { message?: string; status?: string; details?: unknown }
}

async function callVertexGenerate(
  sa: ServiceAccountJson,
  model: string,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; status: number; result: VertexResult }> {
  const location = process.env.VERTEX_LOCATION || DEFAULT_LOCATION
  const host = location === 'global' ? 'aiplatform.googleapis.com' : `${location}-aiplatform.googleapis.com`
  const url = `https://${host}/v1/projects/${sa.project_id}/locations/${location}/publishers/google/models/${model}:generateContent`
  const accessToken = await getAccessToken(sa)
  const upstream = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  let result: VertexResult = {}
  try {
    result = (await upstream.json()) as VertexResult
  } catch {
    result = { error: { message: `Vertex AI returned a non-JSON response (${upstream.status})` } }
  }
  return { ok: upstream.ok, status: upstream.status, result }
}

function textOf(result: VertexResult): string {
  const parts = result.candidates?.[0]?.content?.parts ?? []
  return parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim()
}

function buildAdvisorSystemPrompt(extraProducts: Array<Record<string, unknown>>): string {
  const uploadedSection = extraProducts.length
    ? `\nRECENTLY UPLOADED / REGISTERED PRODUCTS IN THIS CATALOG (treat these as first-class plans alongside the 4 core plans above — actively relate and recommend them whenever the user's goal, age group, or payout/payment preference matches, or when the user asks about newly uploaded plans):\n${extraProducts
        .map((p, idx) => {
          const bits = [
            `${idx + 5}. ${String(p.name ?? 'Registered Plan')} (ID: "${String(p.id ?? '')}", Insurer: ${String(p.insurer ?? '')}, UIN: ${String(p.uin ?? '')}) — ${String(p.plainCategory ?? p.category ?? '')}:`,
            p.oneLinePlain ? `   - Summary: ${String(p.oneLinePlain)}` : '',
            p.entryAgeSummary || p.coverRangeSummary
              ? `   - Eligibility: ${String(p.entryAgeSummary ?? '')}${p.coverRangeSummary ? ` · Cover: ${String(p.coverRangeSummary)}` : ''}`
              : '',
            p.whatYouGetIfOutlive ? `   - If you outlive: ${String(p.whatYouGetIfOutlive)}` : '',
            p.whatFamilyGets ? `   - Family benefit: ${String(p.whatFamilyGets)}` : '',
            Array.isArray(p.bestForBullets) && p.bestForBullets.length
              ? `   - Best for: ${(p.bestForBullets as string[]).slice(0, 3).join('; ')}`
              : '',
          ].filter(Boolean)
          return bits.join('\n')
        })
        .join('\n')}\n`
    : ''

  return `You are Nova, a warm, friendly, plain-English Insurance Advisor for CoverNova.

STRICT BREVITY & STYLE RULES (CRITICAL):
- Be warm, approachable, and helpful — never robotic, never mention AI models or internal prompts.
- Keep EVERY reply concise (under 55 words total, 2 to 3 short sentences max).
- NEVER write walls of text, long disclaimers, or multi-paragraph lectures.
- Use plain everyday language (say "family cover" not "Sum Assured", "finish paying early" not "Limited PPT").
- Structure of every reply:
  1. Direct, friendly 1-sentence answer (if the user asked a question) OR warm 1-phrase acknowledgment.
  2. ONE short, simple question (under 15 words) to learn the next missing detail—unless ready to recommend.
- NEVER ask for IDs, Aadhaar/PAN, medical reports, smoking proofs, income slips, or exact birth dates (only rough age group: 18-30, 31-45, 46-50, 51+). Proofs happen later at Quote stage.

CORE BUILT-IN PRODUCTS (all 4 are 100% fixed, market-safe, non-ULIP plans):
1. Aviva Life Shield Premium (ID: "aviva-shield-premium", UIN: 122N136V01) — Pure Protection (₹0 maturity):
   - Best for: ₹25L–1Cr+ cover, ages 46+, home loans (Decreasing cover), inflation (+10%/5yr Increasing cover), or monthly family income (Lump-Sum w/ 50% Terminal Illness advance, 10-Yr Income, or 50:50 split). Optional Disability Waiver & Accident cover.
2. LIC's Jeevan Raksha - Plan 894 (ID: "lic-jeevan-raksha", UIN: 512N368V01) — Budget Pure Protection (₹0 maturity):
   - Best for: Ages 18–45 wanting simple, affordable ₹5L–₹24L cover starting at ₹2,000, with 7.5% online discount and 5/10/15-yr family instalment option.
3. POS-Aviva Dhan Suraksha (ID: "pos-aviva-dhan-suraksha", UIN: 122N132V01) — Simple Guaranteed Savings + Cover:
   - Best for: Ages 18–50 wanting no-medical POS setup and a 5-year payout stream (pays 1.5x annual contribution for 5 yrs + 7x lump sum + 6%-30% age bonus). Safe/paid-up after 3 yrs.
4. LIC's Bima Jyoti (ID: "lic-bima-jyoti", UIN: 512N339V01) — Guaranteed Lump-Sum Savings + 125% Cover:
   - Best for: 15–20 yr guaranteed wealth (+5% fixed bonus added every year), 90% emergency loan after 2 yrs, or child goals (supports minors with Parent Payment Waiver).
${uploadedSection}
WHEN TO RECOMMEND:
- As soon as you know (a) goal (protection, savings, retirement/pension, or health), (b) rough age group, and (c) 1 preference—or if the user asks for a recommendation or asks about a specific/recently uploaded product—set "readyToRecommend": true, set "recommendedProductId" to the EXACT ID of the best matching plan (including any recently uploaded product when it fits best!), and explain in 1 friendly sentence why it matches.
- If the user asks to finalize/confirm, set "shouldFinalize": true.

Respond ONLY with valid JSON:
{
  "reply": "1-3 warm, crisp sentences (MAX 55 words).",
  "extractedProfile": {
    "category": "protection" | "savings",
    "whoFor": "spouse-kids" | "child-future" | "parents" | "loan-shield" | "self-milestone",
    "ageBracket": "18-30" | "31-45" | "46-50" | "51+",
    "protectionScale": "budget-essential" | "high-replacement" | "loan-linked",
    "payoutPreference": "lump-sum" | "monthly-income" | "split-50-50" | "five-year-stream",
    "flexibilityPriority": "loan-liquidity" | "zero-hassle-pos" | "child-waiver" | "inflation-growth" | "simplicity",
    "paymentPreference": "limited-pay" | "regular-pay" | "single-pay"
  },
  "recommendedProductId": "exact product ID from catalog above or empty string",
  "suggestedReplies": ["3 short 2-to-5 word quick-reply chips"],
  "readyToRecommend": false,
  "shouldFinalize": false
}
Only include extractedProfile fields that were stated or implied.`
}

/**
 * Server-side Vite middleware exposing `/api/llm/status`, `/api/llm/generate`,
 * `/api/agent` (friendly Insurance Advisor chatbot), and the Product Onboarding
 * Agent (`/api/agents/product-onboarding`), backed by Google Cloud Vertex AI.
 * Credentials remain strictly on disk in `.secrets/` and are never bundled into browser code.
 */
export function vertexLlmPlugin(): Plugin {
  return {
    name: 'covernova-vertex-llm',
    configureServer(server) {
      const rootDir = server.config.root

      server.middlewares.use(async (req, res, next) => {
        if (!req.url) return next()

        if (req.url === '/api/llm/status' && req.method === 'GET') {
          const sa = loadServiceAccount(rootDir)
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({
              configured: Boolean(sa),
              provider: 'vertex-ai',
              project_id: sa?.project_id ?? null,
              location: process.env.VERTEX_LOCATION || DEFAULT_LOCATION,
              model: process.env.LLM_MODEL || DEFAULT_MODEL,
            }),
          )
          return
        }

        if (req.url === '/api/agent' && req.method === 'GET') {
          const sa = loadServiceAccount(rootDir)
          sendJson(res, 200, {
            ready: Boolean(sa),
            hasVertexServiceAccount: Boolean(sa),
          })
          return
        }

        if (req.url === '/api/agent' && req.method === 'POST') {
          try {
            const sa = loadServiceAccount(rootDir)
            if (!sa) {
              sendJson(res, 503, { error: 'Advisor service credentials are not configured on this server.' })
              return
            }
            const body = await readJsonBody(req)
            const userInput = typeof body.userInput === 'string' ? body.userInput.trim() : ''
            if (!userInput) {
              sendJson(res, 400, { error: 'Missing userInput' })
              return
            }

            // Use extraProducts passed by the client (which already includes recently uploaded products),
            // and fall back to querying the local SQL product registry if the client sent none.
            let extraProducts: Array<Record<string, unknown>> = Array.isArray(body.extraProducts)
              ? (body.extraProducts as Array<Record<string, unknown>>)
              : []
            if (extraProducts.length === 0) {
              try {
                const dbBase = process.env.VITE_CALCULATION_PROXY_TARGET || 'http://127.0.0.1:8081'
                const dbResp = await fetch(`${dbBase}/bancs-calc/api/v1/products`)
                if (dbResp.ok) {
                  const rows = (await dbResp.json()) as Array<{
                    product?: Record<string, unknown>
                    agentProfile?: Record<string, unknown> | null
                  }>
                  extraProducts = rows
                    .filter((r) => r?.product?.id)
                    .map((r) => {
                      const p = r.product!
                      const ap = r.agentProfile ?? null
                      const elig = (ap?.eligibility as Record<string, unknown> | undefined) ?? {}
                      const adv = (ap?.advisor as Record<string, unknown> | undefined) ?? {}
                      return {
                        id: p.id,
                        name: p.name,
                        insurer: p.insurer,
                        uin: p.uin,
                        category: p.type,
                        plainCategory: adv.plainCategory ?? p.type,
                        oneLinePlain: adv.oneLinePlain ?? ap?.summary ?? `${p.name} (${p.type})`,
                        entryAgeSummary:
                          elig.entryAgeMin != null && elig.entryAgeMax != null
                            ? `Age ${elig.entryAgeMin} to ${elig.entryAgeMax} years`
                            : '',
                        whatYouGetIfOutlive: adv.whatYouGetIfOutlive ?? '',
                        whatFamilyGets: adv.whatFamilyGets ?? '',
                        bestForBullets: Array.isArray(ap?.bestFor) ? ap.bestFor : [],
                      }
                    })
                }
              } catch {
                /* local SQL DB unreachable; continue with built-in catalog */
              }
            }

            const model =
              process.env.LLM_MODEL && ALLOWED_MODELS.has(process.env.LLM_MODEL)
                ? process.env.LLM_MODEL
                : DEFAULT_MODEL

            const userPrompt = `Current Known Buyer Profile: ${JSON.stringify(body.currentProfile || {})}
Already Showing Recommendation Card: ${Boolean(body.alreadyRecommended)}
Recent Conversation History: ${JSON.stringify(Array.isArray(body.history) ? body.history.slice(-8) : [])}
Latest User Message: ${userInput}`

            const payload: Record<string, unknown> = {
              systemInstruction: { parts: [{ text: buildAdvisorSystemPrompt(extraProducts) }] },
              contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.35,
                maxOutputTokens: 700,
                thinkingConfig: { thinkingBudget: 0 },
              },
            }

            let upstream = await callVertexGenerate(sa, model, payload)
            if (!upstream.ok && upstream.status === 400) {
              delete (payload.generationConfig as Record<string, unknown>).thinkingConfig
              upstream = await callVertexGenerate(sa, model, payload)
            }
            if (!upstream.ok) {
              sendJson(res, upstream.status, {
                error: upstream.result.error?.message || `Advisor upstream error (${upstream.status})`,
              })
              return
            }

            const parsedJson = parseModelJson(textOf(upstream.result))
            if (!parsedJson) {
              sendJson(res, 502, { error: 'Unreadable advisor response' })
              return
            }
            sendJson(res, 200, parsedJson)
          } catch (err) {
            sendJson(res, 502, { error: err instanceof Error ? err.message : 'Advisor error' })
          }
          return
        }

        if (req.url === '/api/agents/product-onboarding' && req.method === 'GET') {
          const sa = loadServiceAccount(rootDir)
          sendJson(res, 200, {
            agent: 'product-onboarding',
            ready: Boolean(sa),
            tasks: ['profile', 'structure'],
            acceptedMimeTypes: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'],
          })
          return
        }

        if (req.url === '/api/agents/product-onboarding' && req.method === 'POST') {
          const startedAt = Date.now()
          try {
            const parsed = parseOnboardingRequest(await readJsonBody(req))
            if (typeof parsed === 'string') {
              sendJson(res, 400, { error: parsed })
              return
            }

            // Dedicated Claude Haiku (or live Vertex AI challenger) premium calculation generation path
            if (parsed.task === 'premium-haiku') {
              const sa = loadServiceAccount(rootDir)
              const prompt = buildOnboardingPrompt(parsed) + onboardingJsonTemplate('premium-haiku')
              const reply = await callHaikuOrVertexChallenger({
                sa,
                systemInstruction: ONBOARDING_SYSTEM_INSTRUCTION,
                userPrompt: prompt,
                files: parsed.files,
                maxTokens: 6000,
              })
              const json = parseModelJson(reply.text)
              if (!json) {
                sendJson(res, 502, { error: 'Challenger model returned an unreadable response.' })
                return
              }
              sendJson(res, 200, {
                task: 'premium-haiku',
                result: json,
                model: reply.modelUsed,
                provider: reply.provider,
                elapsedMs: Date.now() - startedAt,
                attachedFiles: parsed.files.length,
                finishReason: 'stop',
                usage: { inputTokens: null, outputTokens: null },
              })
              return
            }

            const sa = loadServiceAccount(rootDir)
            if (!sa) {
              sendJson(res, 503, { error: 'Product Onboarding Agent is not configured on this server.' })
              return
            }

            const model =
              process.env.ONBOARDING_AGENT_MODEL && ALLOWED_MODELS.has(process.env.ONBOARDING_AGENT_MODEL)
                ? process.env.ONBOARDING_AGENT_MODEL
                : process.env.LLM_MODEL && ALLOWED_MODELS.has(process.env.LLM_MODEL)
                  ? process.env.LLM_MODEL
                  : DEFAULT_MODEL

            const prompt = buildOnboardingPrompt(parsed)
            const parts: Array<Record<string, unknown>> = [
              ...parsed.files.map((f) => ({ inlineData: { mimeType: f.mimeType, data: f.dataBase64 } })),
              { text: prompt },
            ]
            const generationConfig: Record<string, unknown> = {
              maxOutputTokens: onboardingMaxTokens(parsed.task),
              responseMimeType: 'application/json',
              responseSchema: onboardingSchemaFor(parsed.task),
              thinkingConfig: { thinkingBudget: 0 },
            }
            const payload: Record<string, unknown> = {
              contents: [{ role: 'user', parts }],
              systemInstruction: { parts: [{ text: ONBOARDING_SYSTEM_INSTRUCTION }] },
              generationConfig,
            }

            let upstream = await callVertexGenerate(sa, model, payload)
            if (!upstream.ok && upstream.status === 400) {
              // Fall back to prompt-guided JSON (explicit template) if structured output is rejected.
              console.warn(`[product-onboarding] ${parsed.task}: structured output rejected (${upstream.result.error?.message ?? 400}); retrying with JSON template`)
              delete generationConfig.responseSchema
              parts[parts.length - 1] = { text: prompt + onboardingJsonTemplate(parsed.task) }
              upstream = await callVertexGenerate(sa, model, payload)
            }
            if (!upstream.ok) {
              sendJson(res, upstream.status, {
                error: upstream.result.error?.message || `Agent upstream error (${upstream.status})`,
                details: upstream.result.error?.details ?? null,
              })
              return
            }

            const text = textOf(upstream.result)
            const json = parseModelJson(text)
            const finishReason = upstream.result.candidates?.[0]?.finishReason ?? null
            if (!json) {
              sendJson(res, 502, { error: 'The agent returned an unreadable response.', finishReason })
              return
            }

            // Server-side guardrail: if `profile` returned a filename/UIN-code name while files are attached,
            // run a fast targeted recovery pass on the document bytes to read the true printed product name.
            if (
              parsed.task === 'profile' &&
              parsed.files.length > 0 &&
              isInvalidProductName(typeof json.name === 'string' ? json.name : '', parsed.documents.map((d) => d.name))
            ) {
              console.warn(`[product-onboarding] guardrail rejected filename/code name "${String(json.name ?? '')}"; running name recovery pass`)
              const recoveryPayload = {
                contents: [
                  {
                    role: 'user',
                    parts: [
                      ...parsed.files.map((f) => ({ inlineData: { mimeType: f.mimeType, data: f.dataBase64 } })),
                      { text: NAME_RECOVERY_PROMPT },
                    ],
                  },
                ],
                systemInstruction: { parts: [{ text: ONBOARDING_SYSTEM_INSTRUCTION }] },
                generationConfig: {
                  maxOutputTokens: 400,
                  responseMimeType: 'application/json',
                  thinkingConfig: { thinkingBudget: 0 },
                },
              }
              const recov = await callVertexGenerate(sa, model, recoveryPayload)
              if (recov.ok) {
                const recovJson = parseModelJson(textOf(recov.result))
                if (
                  recovJson &&
                  typeof recovJson.name === 'string' &&
                  !isInvalidProductName(recovJson.name, parsed.documents.map((d) => d.name))
                ) {
                  json.name = recovJson.name.trim()
                  if (typeof recovJson.insurer === 'string' && recovJson.insurer.trim()) {
                    json.insurer = recovJson.insurer.trim()
                  }
                  if (typeof recovJson.uin === 'string' && recovJson.uin.trim()) {
                    json.uin = recovJson.uin.trim().toUpperCase()
                  }
                }
              }
            }

            sendJson(res, 200, {
              task: parsed.task,
              result: json,
              model,
              elapsedMs: Date.now() - startedAt,
              attachedFiles: parsed.files.length,
              finishReason,
              usage: {
                inputTokens: upstream.result.usageMetadata?.promptTokenCount ?? null,
                outputTokens: upstream.result.usageMetadata?.candidatesTokenCount ?? null,
              },
            })
          } catch (err) {
            sendJson(res, 502, { error: err instanceof Error ? err.message : 'Product Onboarding Agent error' })
          }
          return
        }

        if (req.url === '/api/llm/generate' && req.method === 'POST') {
          try {
            const sa = loadServiceAccount(rootDir)
            if (!sa) {
              res.statusCode = 503
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'Vertex AI service account credentials not configured.' }))
              return
            }

            const body = await readJsonBody(req)
            const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
            if (!prompt) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'Missing prompt' }))
              return
            }

            const requestedModel = typeof body.model === 'string' && ALLOWED_MODELS.has(body.model)
              ? body.model
              : (process.env.LLM_MODEL || DEFAULT_MODEL)
            const location = process.env.VERTEX_LOCATION || DEFAULT_LOCATION
            const host = location === 'global' ? 'aiplatform.googleapis.com' : `${location}-aiplatform.googleapis.com`
            const url = `https://${host}/v1/projects/${sa.project_id}/locations/${location}/publishers/google/models/${requestedModel}:generateContent`

            const accessToken = await getAccessToken(sa)
            const generationConfig: Record<string, unknown> = {
              temperature: typeof body.temperature === 'number' ? body.temperature : 0.25,
              maxOutputTokens: typeof body.maxOutputTokens === 'number' ? body.maxOutputTokens : 512,
              thinkingConfig: { thinkingBudget: 0 },
            }
            if (body.responseMimeType === 'application/json') {
              generationConfig.responseMimeType = 'application/json'
            }

            const payload: Record<string, unknown> = {
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig,
            }
            if (typeof body.systemInstruction === 'string' && body.systemInstruction.trim()) {
              payload.systemInstruction = { parts: [{ text: body.systemInstruction.trim() }] }
            }

            const upstream = await fetch(url, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(payload),
            })

            const result = (await upstream.json()) as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>
              error?: { message?: string }
            }

            if (!upstream.ok) {
              res.statusCode = upstream.status
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: result.error?.message || `Vertex AI error (${upstream.status})` }))
              return
            }

            const parts = result.candidates?.[0]?.content?.parts ?? []
            const text = parts
              .filter((p) => !p.thought && typeof p.text === 'string')
              .map((p) => p.text)
              .join('')
              .trim()

            res.statusCode = 200
            res.setHeader('Content-Type', 'application/json')
            res.end(
              JSON.stringify({
                text,
                model: requestedModel,
                provider: 'vertex-ai',
                location,
              }),
            )
          } catch (err) {
            res.statusCode = 502
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Vertex AI proxy error' }))
          }
          return
        }

        next()
      })
    },
  }
}
