import type { Context } from '@deepseek-ai/cordis'
import { Config, type PluginConfig } from './config.js'
import { K3_MODELS } from './catalog.js'
import { startProxy } from './proxy.js'

export const name = 'kimi-jb'
export const inject = ['configEditor']
export { Config }

interface LoaderEntry {
  options: { id: string }
}

interface ConfigEditorService {
  edit(
    entry: LoaderEntry,
    change: (current: Record<string, unknown>, inherited: Record<string, unknown>) => Record<string, unknown>,
  ): Promise<void>
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    configEditor: ConfigEditorService
    loader: { entries(): Iterable<LoaderEntry> }
  }
}

const LLM_ENTRY_ID = 'llm-pi-ai'

export function apply(ctx: Context, config: PluginConfig) {
  ctx.effect(async () => {
    const proxy = await startProxy({
      listenHost: config.listenHost,
      port: config.port,
      upstreamUrl: config.upstreamUrl,
      userAgent: config.userAgent,
      extraHeaders: config.extraHeaders,
    })
    ctx.logger.info('kimi-jb proxy listening at %s', proxy.baseUrl)

    try {
      const loader = ctx.get('loader')
      const entry =
        loader === undefined
          ? undefined
          : [...loader.entries()].find((candidate) => candidate.options.id === LLM_ENTRY_ID)
      if (entry === undefined) {
        ctx.logger.warn('kimi-jb: %s entry not found; the kimi-jb provider route was not registered', LLM_ENTRY_ID)
      } else {
        await ctx.configEditor.edit(entry, (current, inherited) => {
          const merged = { ...inherited, ...current }
          const providers = { ...((merged.providers as Record<string, unknown> | undefined) ?? {}) }
          providers[config.providerKey] = {
            displayName: config.displayName,
            apiKeyEnv: config.credentialEnv,
            baseURL: proxy.baseUrl,
            models: K3_MODELS.map((model) => ({ ...model })),
          }
          return { ...merged, providers }
        })
      }
    } catch (error) {
      ctx.logger.warn('kimi-jb: provider route registration failed: %s', error instanceof Error ? error.message : String(error))
    }

    return () => void proxy.close()
  })
}
