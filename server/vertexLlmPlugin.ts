import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import type { Plugin } from 'vite'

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

/**
 * Server-side Vite middleware exposing `/api/llm/status` and `/api/llm/generate`
 * backed by Google Cloud Vertex AI (Gemini 3). Credentials remain strictly on disk
 * in `.secrets/` and are never bundled into browser code.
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
