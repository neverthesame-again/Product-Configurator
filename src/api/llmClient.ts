/**
 * Thin browser client for the server-side Vertex AI (Gemini 3) proxy endpoints
 * (`/api/llm/status` and `/api/llm/generate`).
 *
 * Credentials never touch the browser — signing and OAuth2 token exchange run
 * exclusively inside the Node.js server middleware (`server/vertexLlmPlugin.ts`).
 */

export interface LlmGenerateOptions {
  prompt: string
  systemInstruction?: string
  model?: 'gemini-3-flash-preview' | 'gemini-3.1-pro-preview'
  temperature?: number
  maxOutputTokens?: number
  responseMimeType?: 'text/plain' | 'application/json'
  timeoutMs?: number
}

export interface LlmGenerateResult {
  text: string
  model: string
  provider: string
  location?: string
}

export interface LlmStatus {
  configured: boolean
  provider: string
  project_id: string | null
  location: string
  model: string
}

export async function getLlmStatus(): Promise<LlmStatus | null> {
  try {
    const resp = await fetch('/api/llm/status')
    if (!resp.ok) return null
    return (await resp.json()) as LlmStatus
  } catch {
    return null
  }
}

export async function generateWithVertexLlm(opts: LlmGenerateOptions): Promise<LlmGenerateResult | null> {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), opts.timeoutMs ?? 12_000)
  try {
    const resp = await fetch('/api/llm/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        prompt: opts.prompt,
        systemInstruction: opts.systemInstruction,
        model: opts.model ?? 'gemini-3-flash-preview',
        temperature: opts.temperature ?? 0.25,
        maxOutputTokens: opts.maxOutputTokens ?? 400,
        responseMimeType: opts.responseMimeType ?? 'text/plain',
      }),
    })
    if (!resp.ok) return null
    const data = (await resp.json()) as LlmGenerateResult
    if (!data?.text?.trim()) return null
    return data
  } catch {
    return null
  } finally {
    window.clearTimeout(timeout)
  }
}
