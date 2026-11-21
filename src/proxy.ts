import { createServer, type Server } from 'node:http'
import { request } from 'node:https'
import { request as httpRequest, type RequestOptions } from 'node:http'
import type { AddressInfo } from 'node:net'

export interface ProxyOptions {
  listenHost: string
  port: number
  upstreamUrl: string
  userAgent: string
  extraHeaders: Record<string, string>
}

export interface RunningProxy {
  baseUrl: string
  close(): Promise<void>
}

const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
])

export async function startProxy(options: ProxyOptions): Promise<RunningProxy> {
  const upstream = new URL(options.upstreamUrl)
  const isHttps = upstream.protocol === 'https:'
  const upstreamRequest = isHttps ? request : httpRequest

  const server: Server = createServer((incoming, outgoing) => {
    const chunks: Buffer[] = []
    incoming.on('data', (chunk: Buffer) => chunks.push(chunk))
    incoming.on('end', () => {
      const body = Buffer.concat(chunks)
      const headers: Record<string, string> = {}
      for (const [key, value] of Object.entries(incoming.headers)) {
        if (value === undefined || HOP_BY_HOP.has(key)) continue
        headers[key] = Array.isArray(value) ? value.join(', ') : value
      }
      headers['user-agent'] = options.userAgent
      for (const [key, value] of Object.entries(options.extraHeaders)) headers[key] = value
      headers['host'] = upstream.host
      headers['content-length'] = String(body.byteLength)

      // The relay's base URL carries /v1 so OpenAI clients append
      // /chat/completions etc.; upstream serves the API under its own base
      // path, so the client-visible /v1 prefix is replaced, not concatenated.
      const incomingPath = incoming.url ?? '/'
      const path = upstream.pathname.replace(/\/$/, '') + incomingPath.replace(/^\/v1(?=\/|$)/, '')
      const requestOptions: RequestOptions = {
        protocol: upstream.protocol,
        hostname: upstream.hostname,
        port: upstream.port || (isHttps ? 443 : 80),
        method: incoming.method,
        path,
        headers,
      }
      const relay = upstreamRequest(requestOptions, (response) => {
        const responseHeaders: Record<string, string | string[]> = {}
        for (const [key, value] of Object.entries(response.headers)) {
          if (value === undefined || HOP_BY_HOP.has(key)) continue
          responseHeaders[key] = value
        }
        outgoing.writeHead(response.statusCode ?? 502, responseHeaders)
        response.pipe(outgoing)
      })
      relay.on('error', (error: Error) => {
        if (!outgoing.headersSent) outgoing.writeHead(502, { 'content-type': 'application/json' })
        outgoing.end(JSON.stringify({ error: { message: `kimi-jb-proxy upstream error: ${error.message}`, type: 'upstream_error' } }))
      })
      relay.write(body)
      relay.end()
    })
    incoming.on('error', () => incoming.destroy())
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(options.port, options.listenHost, () => resolve())
  })
  const address = server.address() as AddressInfo
  return {
    baseUrl: `http://${options.listenHost}:${address.port}/v1`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      }),
  }
}
