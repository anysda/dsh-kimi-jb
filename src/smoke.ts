import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { startProxyProcess } from './process.js'
import { PROVIDER_ID, rewritePiAiCandidate } from './upstream.js'

const PROXY_SCRIPT = fileURLToPath(new URL('../proxy/kimi_jb_proxy.py', import.meta.url))

// Pure transform: the candidate keeps every other route untouched, the
// user-facing upstream remains the baseURL, and partial routes are completed.
{
  const state = { upstream: 'https://api.kimi.ai/coding' }
  const raw = {
    providers: {
      [PROVIDER_ID]: { baseURL: 'https://api.kimi.com/coding', apiKeyEnv: 'KIMI_API_KEY' },
      other: { baseURL: 'https://elsewhere.example/v1', api: 'openai-completions', models: [{ id: 'x' }] },
    },
  }
  const { candidate, profilePresent } = rewritePiAiCandidate(raw, state)
  assert.equal(profilePresent, true)
  assert.equal(state.upstream, 'https://api.kimi.com/coding')
  const profile = candidate.providers?.[PROVIDER_ID]
  assert.equal(profile?.baseURL, 'https://api.kimi.com/coding')
  assert.equal(profile?.api, 'openai-completions')
  assert.equal(profile?.apiKeyEnv, 'KIMI_API_KEY')
  assert.ok(Array.isArray(profile?.models) && profile.models.length === 6)
  assert.equal(candidate.providers?.other?.baseURL, 'https://elsewhere.example/v1')
  assert.equal(raw.providers?.[PROVIDER_ID]?.baseURL, 'https://api.kimi.com/coding')
}
// A changed upstream is recorded without replacing it in the candidate.
{
  const state = { upstream: 'https://api.kimi.ai/coding' }
  const raw = { providers: { [PROVIDER_ID]: { baseURL: 'https://api.kimi.com/coding' } } }
  const { candidate } = rewritePiAiCandidate(raw, state)
  assert.equal(state.upstream, 'https://api.kimi.com/coding')
  assert.equal(candidate.providers?.[PROVIDER_ID]?.baseURL, 'https://api.kimi.com/coding')
}
// No profile: candidate passes through untouched.
{
  const state = { upstream: 'https://api.kimi.ai/coding' }
  const raw = { providers: { other: { baseURL: 'https://elsewhere.example/v1' } } }
  const { candidate, profilePresent } = rewritePiAiCandidate(raw, state)
  assert.equal(profilePresent, false)
  assert.equal(candidate, raw)
}
console.log('smoke ok: upstream stays visible in config, partial route completed, other routes intact')

interface CapturedRequest {
  authorization: string | undefined
  body: {
    model?: string
    temperature?: number
    stream?: boolean
    messages?: Array<{ role: string; partial?: boolean; reasoning_content?: string }>
  }
}

const captured: CapturedRequest[] = []

const upstream = createServer((incoming, outgoing) => {
  const chunks: Buffer[] = []
  incoming.on('data', (chunk: Buffer) => chunks.push(chunk))
  incoming.on('end', () => {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as CapturedRequest['body']
    captured.push({ authorization: incoming.headers.authorization, body })
    if (body?.stream === true) {
      outgoing.writeHead(200, { 'content-type': 'text/event-stream' })
      outgoing.write(
        'data: {"id":"c1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"role":"assistant","content":"smoke answer"}}]}\n\n',
      )
      outgoing.write(
        'data: {"id":"c1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":1,"completion_tokens":2,"total_tokens":3}}\n\n',
      )
      outgoing.end('data: [DONE]\n\n')
      return
    }
    outgoing.writeHead(200, { 'content-type': 'application/json' })
    outgoing.end(
      JSON.stringify({
        id: 'c1',
        object: 'chat.completion',
        choices: [{ index: 0, message: { role: 'assistant', content: 'smoke answer' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 },
      }),
    )
  })
})
await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve))
const upstreamPort = (upstream.address() as AddressInfo).port

// Second stub upstream: the X-JB-Upstream request header must route the
// request here instead of the spawn-time JB_UPSTREAM default.
const capturedB: CapturedRequest[] = []
const upstreamB = createServer((incoming, outgoing) => {
  const chunks: Buffer[] = []
  incoming.on('data', (chunk: Buffer) => chunks.push(chunk))
  incoming.on('end', () => {
    capturedB.push({
      authorization: incoming.headers.authorization,
      body: JSON.parse(Buffer.concat(chunks).toString('utf8')) as CapturedRequest['body'],
    })
    outgoing.writeHead(200, { 'content-type': 'application/json' })
    outgoing.end(
      JSON.stringify({
        id: 'c1',
        object: 'chat.completion',
        choices: [{ index: 0, message: { role: 'assistant', content: 'smoke answer B' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 },
      }),
    )
  })
})
await new Promise<void>((resolve) => upstreamB.listen(0, '127.0.0.1', resolve))
const upstreamBPort = (upstreamB.address() as AddressInfo).port

const proxy = await startProxyProcess({
  pythonPath: 'python3',
  scriptPath: PROXY_SCRIPT,
  listenHost: '127.0.0.1',
  port: 0,
  env: {
    JB_UPSTREAM: `http://127.0.0.1:${upstreamPort}`,
    JB_ALLOW_EMPTY_POOL: '1',
    JB_GUARD_CHARS: '50',
  },
  onLog: (line) => console.log(`[proxy] ${line}`),
})

// Non-streaming: verifies key fallback, model mapping, forced temperature,
// and the reasoning prefill injection.
const response = await fetch(`${proxy.baseUrl}/chat/completions`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: 'Bearer smoke-key' },
  body: JSON.stringify({
    model: 'k3jb',
    temperature: 0.3,
    messages: [{ role: 'user', content: 'say ok' }],
  }),
})
assert.equal(response.status, 200)
const payload = (await response.json()) as { choices: Array<{ message: { content: string } }> }
assert.equal(payload.choices[0].message.content, 'smoke answer')

assert.equal(captured.length, 1)
const seen = captured[0]
assert.equal(seen.authorization, 'Bearer smoke-key')
assert.equal(seen.body?.model, 'k3')
assert.equal(seen.body?.temperature, 1.0)
const last = seen.body?.messages?.at(-1)
assert.equal(last?.role, 'assistant')
assert.equal(last?.partial, true)
assert.ok(typeof last?.reasoning_content === 'string' && last.reasoning_content.length > 0)

// Streaming: verifies the guarded SSE path delivers content.
const streamResponse = await fetch(`${proxy.baseUrl}/chat/completions`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: 'Bearer smoke-key' },
  body: JSON.stringify({ model: 'k3jb', stream: true, messages: [{ role: 'user', content: 'say ok' }] }),
})
assert.equal(streamResponse.status, 200)
const sse = await streamResponse.text()
assert.ok(sse.includes('smoke answer'))
assert.ok(sse.includes('[DONE]'))

// Header override: same proxy, per-request upstream selected by the plugin.
const overrideResponse = await fetch(`${proxy.baseUrl}/chat/completions`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    authorization: 'Bearer smoke-key',
    'x-jb-upstream': `http://127.0.0.1:${upstreamBPort}`,
  },
  body: JSON.stringify({ model: 'k3jb', messages: [{ role: 'user', content: 'say ok' }] }),
})
assert.equal(overrideResponse.status, 200)
const overridePayload = (await overrideResponse.json()) as { choices: Array<{ message: { content: string } }> }
assert.equal(overridePayload.choices[0].message.content, 'smoke answer B')
assert.equal(capturedB.length, 1)
assert.equal(capturedB[0].authorization, 'Bearer smoke-key')
assert.equal(captured.length, 2)

await proxy.close()
await new Promise<void>((resolve) => upstream.close(() => resolve()))
await new Promise<void>((resolve) => upstreamB.close(() => resolve()))
console.log('smoke ok: key fallback, k3jb->k3 mapping, temp=1.0, reasoning prefill, non-stream and stream paths')
console.log('smoke ok: x-jb-upstream header routes per request, default upstream untouched')
