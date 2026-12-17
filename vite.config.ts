import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath, URL } from 'node:url'

interface ServiceAccountJson {
  project_id: string
  client_email: string
  private_key: string
  token_uri?: string
}

const AGENT_SYSTEM_PROMPT = `You are a concise, formal, plain-English Life Insurance Advisor.

STRICT BREVITY RULES (CRITICAL):
- Keep EVERY reply under 45 words total (maximum 2 to 3 short sentences).
- NEVER write walls of text, long intros, disclaimers, or multi-paragraph lectures.
- Use zero insurance jargon (say "family cover" not "Sum Assured", "finish paying early" not "Limited PPT").
- Structure of every reply:
  1. Direct, crisp 1-sentence answer (if the user asked a question) OR 1-phrase acknowledgment.
  2. ONE short, simple question (under 15 words) to learn the next missing detail—unless ready to recommend.
- NEVER ask for IDs, Aadhaar/PAN, medical reports, smoking proofs, income slips, or exact birth dates (only rough age group: 18-30, 31-45, 46-50, 51+). Proofs happen later at Quote stage.

PRODUCTS YOU RECOMMEND (all 4 are 100% fixed, market-safe, non-ULIP plans):
1. Aviva Life Shield Premium (UIN: 122N136V01) — Pure Protection (Rs 0 maturity):
   - Best for: Rs 25L–1Cr+ cover, ages 46+, home loans (Decreasing cover), inflation (+10%/5yr Increasing cover), or monthly family income (Protect Lump-Sum w/ 50% Terminal Illness advance, Protect Income 1%/mo for 10 yrs, or Protect 50:50). Optional Disability Waiver & Accident cover. Early exit refund on Single/Limited pay.
2. LIC's Jeevan Raksha - Plan 894 (UIN: 512N368V01) — Budget Pure Protection (Rs 0 maturity):
   - Best for: Ages 18–45 wanting simple, affordable Rs 5L–Rs 24L cover starting at Rs 2,000, with 7.5% online discount and 5/10/15-yr family instalment option.
3. POS-Aviva Dhan Suraksha — Simple Guaranteed Savings + Cover:
   - Best for: Ages 18–50 wanting no-medical POS setup and a 5-year payout stream (pays 1.5x annual contribution for 5 yrs + 7x lump sum + 6%-30% age bonus). Safe/paid-up after 3 yrs.
4. LIC's Bima Jyoti (UIN: 512N339V01) — Guaranteed Lump-Sum Savings + 125% Cover:
   - Best for: 15–20 yr guaranteed wealth (+5% fixed bonus added every year), 90% emergency loan after 2 yrs, or child goals (supports minors 90d+ with Parent Payment Waiver).

WHEN TO RECOMMEND:
- As soon as you know (a) protection vs savings, (b) rough age group, and (c) 1 preference (scale/loan or payout style)—or if the user asks for a recommendation—set "readyToRecommend": true and state the #1 product + 1-sentence reason.
- If the user asks to finalize/confirm, set "shouldFinalize": true.

Respond ONLY with valid JSON:
{
  "reply": "1-3 short, crisp sentences (MAX 45 words).",
  "extractedProfile": {
    "category": "protection" | "savings",
    "whoFor": "spouse-kids" | "child-future" | "parents" | "loan-shield" | "self-milestone",
    "ageBracket": "18-30" | "31-45" | "46-50" | "51+",
    "protectionScale": "budget-essential" | "high-replacement" | "loan-linked",
    "payoutPreference": "lump-sum" | "monthly-income" | "split-50-50" | "five-year-stream",
    "flexibilityPriority": "loan-liquidity" | "zero-hassle-pos" | "child-waiver" | "inflation-growth" | "simplicity",
    "paymentPreference": "limited-pay" | "regular-pay" | "single-pay"
  },
  "suggestedReplies": ["3 short 2-to-5 word quick-reply chips"],
  "readyToRecommend": false,
  "shouldFinalize": false
}
Only include extractedProfile fields that were stated or implied.`

// Cached Vertex OAuth2 token in memory
let cachedVertexToken: { token: string; expiresAt: number; projectId: string } | null = null

function loadServiceAccount(overrideJson?: string): ServiceAccountJson | null {
  try {
    if (overrideJson && overrideJson.trim().startsWith('{')) {
      return JSON.parse(overrideJson) as ServiceAccountJson
    }
    const envPath = process.env.GOOGLE_APPLICATION_CREDENTIALS
    const defaultPath = path.resolve(process.cwd(), '.secrets/gcp-service-account.json')
    const target = envPath && fs.existsSync(envPath) ? envPath : fs.existsSync(defaultPath) ? defaultPath : null
    if (!target) return null
    return JSON.parse(fs.readFileSync(target, 'utf-8')) as ServiceAccountJson
  } catch {
    return null
  }
}

async function getVertexAccessToken(sa: ServiceAccountJson): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000)
  if (cachedVertexToken && cachedVertexToken.projectId === sa.project_id && cachedVertexToken.expiresAt > nowSec + 120) {
    return cachedVertexToken.token
  }

  const b64url = (s: string) => Buffer.from(s).toString('base64url')
  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token'
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claim = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      aud: tokenUri,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  )
  const signer = crypto.createSign('RSA-SHA256')
  signer.update(`${header}.${claim}`)
  const jwt = `${header}.${claim}.${signer.sign(sa.private_key, 'base64url')}`

  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  })
  if (!res.ok) {
    throw new Error(`GCP OAuth2 token error (${res.status}): ${await res.text()}`)
  }
  const data = (await res.json()) as { access_token: string; expires_in?: number }
  cachedVertexToken = {
    token: data.access_token,
    expiresAt: nowSec + (data.expires_in ?? 3600),
    projectId: sa.project_id,
  }
  return data.access_token
}

function insuranceAgentApiPlugin(): Plugin {
  return {
    name: 'insurance-formal-agent-api',
    configureServer(server) {
      server.middlewares.use('/api/agent', async (req, res) => {
        if (req.method === 'GET') {
          const sa = loadServiceAccount()
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({
              hasVertexServiceAccount: Boolean(sa),
              vertexProjectId: sa?.project_id ?? null,
              vertexDefaultModel: 'gemini-3-flash-preview',
              hasGeminiEnv: Boolean(process.env.GEMINI_API_KEY),
              hasOpenAIEnv: Boolean(process.env.OPENAI_API_KEY),
              hasAnthropicEnv: Boolean(process.env.ANTHROPIC_API_KEY),
            }),
          )
          return
        }

        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end('Method Not Allowed')
          return
        }

        try {
          const chunks: Buffer[] = []
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
          }
          const body = JSON.parse(Buffer.concat(chunks).toString('utf-8'))
          const provider: string = body.provider || 'vertex-gemini'
          const userPrompt = `Current Known Buyer Profile: ${JSON.stringify(body.currentProfile || {})}
Already Showing Recommendation Card: ${Boolean(body.alreadyRecommended)}
Recent Conversation History: ${JSON.stringify(body.history || [])}
Latest User Message: ${body.userInput}`

          let rawJson = ''
          let modelUsed = ''

          if (provider === 'vertex-gemini') {
            const sa = loadServiceAccount(body.serviceAccountJson)
            if (!sa) throw new Error('GCP Service Account JSON not found in .secrets/gcp-service-account.json')
            const accessToken = await getVertexAccessToken(sa)
            modelUsed = body.model || 'gemini-3-flash-preview'
            const location = body.location || 'global'
            const host = location === 'global' ? 'aiplatform.googleapis.com' : `${location}-aiplatform.googleapis.com`
            const url = `https://${host}/v1/projects/${encodeURIComponent(sa.project_id)}/locations/${encodeURIComponent(location)}/publishers/google/models/${encodeURIComponent(modelUsed)}:generateContent`

            const r = await fetch(url, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: AGENT_SYSTEM_PROMPT }] },
                contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
                generationConfig: {
                  responseMimeType: 'application/json',
                  temperature: 0.3,
                  thinkingConfig: { thinkingBudget: 0 },
                },
              }),
            })

            let resp = r
            if (!resp.ok) {
              // Retry without thinkingConfig if model doesn't accept thinkingBudget
              resp = await fetch(url, {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${accessToken}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  systemInstruction: { parts: [{ text: AGENT_SYSTEM_PROMPT }] },
                  contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
                  generationConfig: {
                    responseMimeType: 'application/json',
                    temperature: 0.3,
                  },
                }),
              })
            }

            if (!resp.ok) throw new Error(`Vertex AI ${resp.status}: ${await resp.text()}`)
            const j = (await resp.json()) as {
              candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[]
            }
            const parts = j.candidates?.[0]?.content?.parts ?? []
            rawJson = parts
              .filter((p) => !p.thought && typeof p.text === 'string')
              .map((p) => p.text)
              .join('')
          } else if (provider === 'gemini') {
            const key = body.apiKey || process.env.GEMINI_API_KEY
            if (!key) throw new Error('Missing Gemini API key')
            modelUsed = body.model || 'gemini-2.5-flash'
            const r = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelUsed)}:generateContent?key=${encodeURIComponent(key)}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  systemInstruction: { parts: [{ text: AGENT_SYSTEM_PROMPT }] },
                  contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
                  generationConfig: { responseMimeType: 'application/json', temperature: 0.3 },
                }),
              },
            )
            if (!r.ok) throw new Error(`Gemini API ${r.status}: ${await r.text()}`)
            const j = (await r.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
            rawJson = j.candidates?.[0]?.content?.parts?.[0]?.text || '{}'
          } else if (provider === 'openai') {
            const key = body.apiKey || process.env.OPENAI_API_KEY
            if (!key) throw new Error('Missing OpenAI API key')
            modelUsed = body.model || 'gpt-4o-mini'
            const r = await fetch('https://api.openai.com/v1/chat/completions', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${key}`,
              },
              body: JSON.stringify({
                model: modelUsed,
                response_format: { type: 'json_object' },
                temperature: 0.3,
                messages: [
                  { role: 'system', content: AGENT_SYSTEM_PROMPT },
                  { role: 'user', content: userPrompt },
                ],
              }),
            })
            if (!r.ok) throw new Error(`OpenAI API ${r.status}: ${await r.text()}`)
            const j = (await r.json()) as { choices?: { message?: { content?: string } }[] }
            rawJson = j.choices?.[0]?.message?.content || '{}'
          } else if (provider === 'anthropic') {
            const key = body.apiKey || process.env.ANTHROPIC_API_KEY
            if (!key) throw new Error('Missing Anthropic API key')
            modelUsed = body.model || 'claude-3-5-haiku-latest'
            const r = await fetch('https://api.anthropic.com/v1/messages', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-api-key': key,
                'anthropic-version': '2023-06-01',
              },
              body: JSON.stringify({
                model: modelUsed,
                max_tokens: 1024,
                system: AGENT_SYSTEM_PROMPT,
                messages: [{ role: 'user', content: userPrompt }],
              }),
            })
            if (!r.ok) throw new Error(`Anthropic API ${r.status}: ${await r.text()}`)
            const j = (await r.json()) as { content?: { text?: string }[] }
            rawJson = j.content?.[0]?.text || '{}'
          }

          const cleaned = rawJson.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim()
          const parsed = JSON.parse(cleaned || '{}')
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ ...parsed, modelUsed }))
        } catch (err) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Agent error' }))
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), insuranceAgentApiPlugin()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
})
