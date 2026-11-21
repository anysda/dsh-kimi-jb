import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import assert from 'node:assert/strict'
import { startProxy } from './proxy.js'

interface CapturedRequest {
  method: string | undefined
  url: string | undefined
  userAgent: string | undefined
  authorization: string | undefined
  body: string
}

const captured: CapturedRequest[] = []
const upstream = createServer((incoming, outgoing) => {
  const chunks: Buffer[] = []
  incoming.on('data', (chunk: Buffer) => chunks.push(chunk))
  incoming.on('end', () => {
    captured.push({
      method: incoming.method,
      url: incoming.url,
      userAgent: incoming.headers['user-agent'],
      authorization: incoming.headers.authorization,
      body: Buffer.concat(chunks).toString('utf8'),
    })
    outgoing.writeHead(200, { 'content-type': 'application/json' })
    outgoing.end(JSON.stringify({ id: 'chatcmpl-stub', choices: [] }))
  })
})
await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve))
const upstreamPort = (upstream.address() as AddressInfo).port

const proxy = await startProxy({
  listenHost: '127.0.0.1',
  port: 0,
  upstreamUrl: `http://127.0.0.1:${upstreamPort}/coding/v1`,
  userAgent: 'claude-cli/2.0.76 (external, cli)',
  extraHeaders: { 'x-stub': 'yes' },
})

const response = await fetch(`${proxy.baseUrl}/chat/completions`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    authorization: 'Bearer sk-test-key',
    'user-agent': 'deepseek-harness/0.2.2 (+https://example.com)',
  },
  body: JSON.stringify({ model: 'k3', messages: [{ role: 'user', content: 'hi' }] }),
})
assert.equal(response.status, 200)
const payload = (await response.json()) as { id: string }
assert.equal(payload.id, 'chatcmpl-stub')

assert.equal(captured.length, 1)
const seen = captured[0]
assert.equal(seen.method, 'POST')
assert.equal(seen.url, '/coding/v1/chat/completions')
assert.equal(seen.userAgent, 'claude-cli/2.0.76 (external, cli)')
assert.equal(seen.authorization, 'Bearer sk-test-key')
assert.ok(seen.body.includes('"model":"k3"'))

await proxy.close()
await new Promise<void>((resolve) => upstream.close(() => resolve()))
console.log('smoke ok: UA rewritten, auth and body forwarded, upstream path joined')
