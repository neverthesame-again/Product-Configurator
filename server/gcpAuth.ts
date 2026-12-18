/**
 * Shared Google Cloud Service Account OAuth2 & Vertex AI client helper
 * (supports both Google Gemini models and Anthropic Claude Haiku via Vertex AI Model Garden).
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

export interface ServiceAccountJson {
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

let cachedAccount: ServiceAccountJson | null | undefined = undefined
let tokenCache: TokenCache | null = null

export function loadServiceAccount(rootDir: string): ServiceAccountJson | null {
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
      // try next candidate
    }
  }
  cachedAccount = null
  return null
}

function base64Url(input: string | Record<string, unknown>): string {
  const str = typeof input === 'string' ? input : JSON.stringify(input)
  return Buffer.from(str, 'utf8').toString('base64url')
}

export async function getAccessToken(sa: ServiceAccountJson): Promise<string> {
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

export interface VertexGenerateResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> }
    finishReason?: string
  }>
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number }
  error?: { message?: string; status?: string; details?: unknown }
}

export async function callVertexGemini(
  sa: ServiceAccountJson,
  model: string,
  payload: Record<string, unknown>,
  location = process.env.VERTEX_LOCATION || 'global',
): Promise<{ ok: boolean; status: number; result: VertexGenerateResponse }> {
  const host = location === 'global' ? 'aiplatform.googleapis.com' : `${location}-aiplatform.googleapis.com`
  const url = `https://${host}/v1/projects/${sa.project_id}/locations/${location}/publishers/google/models/${model}:generateContent`
  const accessToken = await getAccessToken(sa)
  const upstream = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  let result: VertexGenerateResponse = {}
  try {
    result = (await upstream.json()) as VertexGenerateResponse
  } catch {
    result = { error: { message: `Vertex AI returned non-JSON (${upstream.status})` } }
  }
  return { ok: upstream.ok, status: upstream.status, result }
}

export function extractGeminiText(result: VertexGenerateResponse): string {
  const parts = result.candidates?.[0]?.content?.parts ?? []
  return parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim()
}

/**
 * Attempts to call Claude Haiku via:
 * 1) Direct Anthropic API (if `ANTHROPIC_API_KEY` is set)
 * 2) Vertex AI Anthropic Model Garden (`claude-haiku-4-5@20251001` / `claude-3-5-haiku@20241022`)
 * 3) Live Vertex AI independent challenger (`gemini-3.1-pro-preview`) when Anthropic Model Garden is not yet enabled on the GCP project.
 */
export async function callHaikuOrVertexChallenger(opts: {
  sa: ServiceAccountJson | null
  systemInstruction: string
  userPrompt: string
  files?: Array<{ name: string; mimeType: string; dataBase64: string }>
  maxTokens?: number
}): Promise<{
  text: string
  modelUsed: string
  provider: 'anthropic-haiku' | 'vertex-anthropic-haiku' | 'vertex-challenger-pro'
}> {
  const maxTokens = opts.maxTokens ?? 4096
  const files = opts.files ?? []

  // 1. Direct Anthropic API if configured
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim()
  if (anthropicKey) {
    const model = process.env.HAIKU_MODEL?.trim() || 'claude-3-5-haiku-latest'
    const content: Array<Record<string, unknown>> = [
      ...files.map((f) =>
        f.mimeType === 'application/pdf'
          ? { type: 'document', source: { type: 'base64', media_type: f.mimeType, data: f.dataBase64 } }
          : { type: 'image', source: { type: 'base64', media_type: f.mimeType, data: f.dataBase64 } },
      ),
      { type: 'text', text: opts.userPrompt },
    ]
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': anthropicKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        system: opts.systemInstruction,
        messages: [{ role: 'user', content }],
      }),
    })
    if (resp.ok) {
      const raw = (await resp.json()) as { content?: Array<{ type?: string; text?: string }> }
      const text = (raw.content ?? [])
        .filter((c) => c.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text)
        .join('')
        .trim()
      if (text) return { text, modelUsed: model, provider: 'anthropic-haiku' }
    }
  }

  // 2. Vertex AI Anthropic Model Garden (uses the saved GCP service account)
  if (opts.sa) {
    const accessToken = await getAccessToken(opts.sa)
    const vertexHaikuCandidates: Array<[string, string]> = [
      [process.env.VERTEX_HAIKU_LOCATION || 'us-east5', process.env.VERTEX_HAIKU_MODEL || 'claude-haiku-4-5@20251001'],
      ['global', 'claude-haiku-4-5@20251001'],
      ['us-east5', 'claude-3-5-haiku@20241022'],
    ]
    const content: Array<Record<string, unknown>> = [
      ...files.map((f) =>
        f.mimeType === 'application/pdf'
          ? { type: 'document', source: { type: 'base64', media_type: f.mimeType, data: f.dataBase64 } }
          : { type: 'image', source: { type: 'base64', media_type: f.mimeType, data: f.dataBase64 } },
      ),
      { type: 'text', text: opts.userPrompt },
    ]
    for (const [loc, model] of vertexHaikuCandidates) {
      const host = loc === 'global' ? 'aiplatform.googleapis.com' : `${loc}-aiplatform.googleapis.com`
      const url = `https://${host}/v1/projects/${opts.sa.project_id}/locations/${loc}/publishers/anthropic/models/${model}:rawPredict`
      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            anthropic_version: 'vertex-2023-10-16',
            max_tokens: maxTokens,
            system: opts.systemInstruction,
            messages: [{ role: 'user', content }],
          }),
        })
        if (resp.ok) {
          const raw = (await resp.json()) as { content?: Array<{ type?: string; text?: string }> }
          const text = (raw.content ?? [])
            .filter((c) => c.type === 'text' && typeof c.text === 'string')
            .map((c) => c.text)
            .join('')
            .trim()
          if (text) return { text, modelUsed: `${model} (${loc})`, provider: 'vertex-anthropic-haiku' }
        }
      } catch {
        // try next candidate
      }
    }

    // 3. Live Vertex AI Independent Challenger Model (gemini-3.1-pro-preview on the same SA)
    const challengerModel = 'gemini-3.1-pro-preview'
    const parts: Array<Record<string, unknown>> = [
      ...files.map((f) => ({ inlineData: { mimeType: f.mimeType, data: f.dataBase64 } })),
      { text: opts.userPrompt },
    ]
    const payload: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: opts.systemInstruction }] },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1,
        maxOutputTokens: Math.min(8192, maxTokens),
        thinkingConfig: { thinkingBudget: 0 },
      },
    }
    let upstream = await callVertexGemini(opts.sa, challengerModel, payload)
    if (!upstream.ok && upstream.status === 400) {
      delete (payload.generationConfig as Record<string, unknown>).thinkingConfig
      upstream = await callVertexGemini(opts.sa, challengerModel, payload)
    }
    if (upstream.ok) {
      const text = extractGeminiText(upstream.result)
      if (text) {
        return {
          text,
          modelUsed: `${challengerModel} (Haiku challenger via Vertex AI)`,
          provider: 'vertex-challenger-pro',
        }
      }
    }
  }

  throw new Error('No live Haiku or Vertex AI challenger credentials are available on this server.')
}
