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
      onLog: (line) => ctx.logger.info('%s', line),
    })
    ctx.logger.info('kimi-jb: kimi_jb_proxy listening at %s -> %s', proxy.baseUrl, config.upstreamUrl)
    if (apiKey === undefined || apiKey.length === 0) {
      ctx.logger.warn(
        'kimi-jb: %s is not set; the proxy will use the client bearer from llm-pi-ai — store the Kimi key in the Models page',
        config.credentialEnv,
      )
    }

    try {
      const loader = ctx.get('loader')
      const candidates =
        loader === undefined
          ? []
          : [...loader.entries()].filter(
              (candidate) =>
                (candidate as { parent?: { tree?: { ctx?: { fiber?: { entry?: { id?: string } } } } } })
                  .parent?.tree?.ctx?.fiber?.entry?.id === 'include',
            )
      const counts = new Map<string, number>()
      for (const candidate of candidates) counts.set(candidate.options.id, (counts.get(candidate.options.id) ?? 0) + 1)
      const entry = candidates.find(
        (candidate) => candidate.options.id === LLM_ENTRY_ID && counts.get(candidate.options.id) === 1,
      )
      if (entry === undefined) {
        ctx.logger.warn(
          'kimi-jb: %s entry not found among %d editable entries; the kimi-jb provider route was not registered',
          LLM_ENTRY_ID,
          candidates.length,
        )
      } else {
        await ctx.configEditor.edit(entry, (current, inherited) => {
          const merged = { ...inherited, ...current }
          const providers = { ...((merged.providers as Record<string, unknown> | undefined) ?? {}) }
          providers[config.providerKey] = {
            displayName: config.displayName,
            apiKeyEnv: config.credentialEnv,
            baseURL: proxy.baseUrl,
            models: JB_MODELS.map((model) => ({ ...model })),
          }
          return { ...merged, providers }
        })
        ctx.logger.info('kimi-jb: provider route "%s" registered on %s', config.providerKey, LLM_ENTRY_ID)
      }
    } catch (error) {
      ctx.logger.warn(
        'kimi-jb: provider route registration failed: %s',
        error instanceof Error ? (error.stack ?? error.message) : String(error),
      )
    }

    return () => void proxy.close()
  })
}
