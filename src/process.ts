import { spawn, type ChildProcess } from 'node:child_process'
import { createServer, createConnection } from 'node:net'

export interface ProxyProcessOptions {
  pythonPath: string
  scriptPath: string
  listenHost: string
  port: number
  env: Record<string, string>
  onLog: (line: string) => void
}

export interface RunningProxyProcess {
  baseUrl: string
  port: number
  close(): Promise<void>
}

async function freePort(host: string): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, host, () => resolve())
  })
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  await new Promise<void>((resolve) => server.close(() => resolve()))
  return port
}

function waitForListen(host: string, port: number, child: ChildProcess, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs
  return new Promise<void>((resolve, reject) => {
    const attempt = () => {
      if (child.exitCode !== null) {
        reject(new Error(`proxy process exited with code ${child.exitCode} before listening`))
        return
      }
      const socket = createConnection({ host, port })
      socket.once('connect', () => {
        socket.destroy()
        resolve()
      })
      socket.once('error', () => {
        socket.destroy()
        if (Date.now() > deadline) {
          reject(new Error(`proxy did not listen on ${host}:${port} within ${timeoutMs}ms`))
        } else {
          setTimeout(attempt, 200)
        }
      })
    }
    attempt()
  })
}

export async function startProxyProcess(options: ProxyProcessOptions): Promise<RunningProxyProcess> {
  const port = options.port === 0 ? await freePort(options.listenHost) : options.port
  const child: ChildProcess = spawn(options.pythonPath, [options.scriptPath], {
    env: {
      ...process.env,
      JB_HOST: options.listenHost,
      JB_PORT: String(port),
      ...options.env,
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  let lineBuffer = ''
  child.stderr?.on('data', (chunk: Buffer) => {
    lineBuffer += chunk.toString('utf8')
    const lines = lineBuffer.split('\n')
    lineBuffer = lines.pop() ?? ''
    for (const line of lines) if (line.length > 0) options.onLog(line)
  })
  await waitForListen(options.listenHost, port, child, 15000)
  return {
    baseUrl: `http://${options.listenHost}:${port}/v1`,
    port,
    close: () =>
      new Promise<void>((resolve) => {
        if (child.exitCode !== null) {
          resolve()
          return
        }
        const killTimer = setTimeout(() => child.kill('SIGKILL'), 3000)
        child.once('exit', () => {
          clearTimeout(killTimer)
          resolve()
        })
        child.kill('SIGTERM')
      }),
  }
}
