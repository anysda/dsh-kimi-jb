import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import { Config, type PluginConfig } from './config.js'
import { JB_MODELS } from './catalog.js'
import { startProxyProcess } from './process.js'

export const name = 'kimi-jb'
export const inject = ['configEditor']
export { Config }

interface LoaderEntry {
  options: { id: string }
}

interface CredentialsService {
  resolve(ref: string): Promise<{ value: string } | undefined>
}

interface ConfigEditorService {
  edit(
    entry: LoaderEntry,
    change: (current: Record<string, unknown>, inherited: Record<string, unknown>) => Record<string, unknown>,
  ): Promise<void>
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    credentials: CredentialsService
    configEditor: ConfigEditorService
    loader: { entries(): Iterable<LoaderEntry> }
  }
}

const LLM_ENTRY_ID = 'llm-pi-ai'
const PROXY_SCRIPT = fileURLToPath(new URL('../proxy/kimi_jb_proxy.py', import.meta.url))

export function apply(ctx: Context, config: PluginConfig) {
  console.error('[kimi-jb] apply entered, upstream=', config.upstreamUrl)
  ctx.effect(async () => {
    const credentials = ctx.get('credentials')
    const stored =
      credentials === undefined ? undefined : (await credentials.resolve(config.credentialEnv))?.value
    const apiKey = stored && stored.length > 0 ? stored : process.env[config.credentialEnv]

    const proxy = await startProxyProcess({
      pythonPath: config.pythonPath,
      scriptPath: PROXY_SCRIPT,
      listenHost: config.listenHost,
      port: config.port,
      env: {
        JB_UPSTREAM: config.upstreamUrl,
        JB_ALLOW_EMPTY_POOL: '1',
        ...(apiKey !== undefined && apiKey.length > 0 ? { KIMI_REAL_KEY: apiKey } : {}),
        ...config.extraEnv,
      },
      onLog: (line) => console.error(`[kimi-jb proxy] ${line}`),
    })
    console.error(`[kimi-jb] kimi_jb_proxy listening at ${proxy.baseUrl} -> ${config.upstreamUrl}`)
    if (apiKey === undefined || apiKey.length === 0) {
      console.error(`[kimi-jb] ${config.credentialEnv} is not set; the proxy will use the client bearer from llm-pi-ai`)
    }

    return () => void proxy.close()
  })
}
