import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { startProxyProcess } from './process.js'

const PROXY_SCRIPT = fileURLToPath(new URL('../proxy/kimi_jb_proxy.py', import.meta.url))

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

await proxy.close()
await new Promise<void>((resolve) => upstream.close(() => resolve()))
console.log('smoke ok: key fallback, k3jb->k3 mapping, temp=1.0, reasoning prefill, non-stream and stream paths')
