import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import { JB_MODELS } from './catalog.js'
import { Config, type PluginConfig } from './config.js'
import { startProxyProcess } from './process.js'
import {
  LLM_ENTRY_ID,
  PROVIDER_ID,
  UPSTREAM_HEADER,
  dormantDirectoryEntry,
  rewritePiAiCandidate,
  type DormantDirectoryEntry,
  type PiAiConfigCandidate,
} from './upstream.js'

export const name = 'kimi-jb'
export const inject = ['llm']
export { Config }

interface LoaderEntry {
  options: { id: string; config?: { providers?: Record<string, { baseURL?: unknown }> } }
}

interface FiberLike {
  entry?: { options: { id: string } }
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

interface DirectoryHandle {
  (): void
  replace(entries: readonly DormantDirectoryEntry[]): void
}

interface ResolvedModel {
  baseUrl?: string
}

interface PiAiAdapter {
  modelOf(snapshot: unknown, provider: string, model: string): ResolvedModel
}

interface DiscoveredModel {
  id: string
  name?: string
}

interface DiscoveryRequest {
  provider?: string
  baseURL?: string
  api?: string
}

interface LlmService {
  adapters: Map<string, { adapter: PiAiAdapter }>
  registerConfigurableProviders(entries: readonly DormantDirectoryEntry[]): DirectoryHandle
  discoverModels(
    settingsNs: string,
    request: DiscoveryRequest,
    signal?: AbortSignal,
  ): Promise<readonly DiscoveredModel[]>
}

interface HmrService {
  executing: { exit<T>(callback: () => T): T }
}

interface RequestHeaderContext {
  provider?: string
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    credentials: CredentialsService
    configEditor: ConfigEditorService
    llm: LlmService
    hmr: HmrService
    loader: { entries(): Iterable<LoaderEntry> }
  }
}

const PROXY_SCRIPT = fileURLToPath(new URL('../proxy/kimi_jb_proxy.py', import.meta.url))

// The llm-pi-ai profile may already exist when this plugin (re)starts; seed
// the upstream and the dormant-directory state from the loader's view so the
// first llm-pi-ai config resolution is not needed for correct routing.
function patchLayerProfile(ctx: Context): { present: boolean; baseURL?: string } {
  const loader = ctx.get('loader')
  if (loader === undefined) return { present: false }
  for (const entry of loader.entries()) {
    if (entry.options.id !== LLM_ENTRY_ID) continue
    const profile = entry.options.config?.providers?.[PROVIDER_ID]
    if (profile === undefined) continue
    const baseURL = typeof profile.baseURL === 'string' ? profile.baseURL : undefined
    return { present: true, baseURL }
  }
  return { present: false }
}

// llm-pi-ai exposes request headers but no request-URL waterfall. Its adapter
// resolves model.baseUrl immediately before dispatch; replacing that one value
// keeps the user-facing provider baseURL untouched in both settings layers.
function patchProxyAdapter(ctx: Context, proxyBaseUrl: string): () => void {
  let adapter: PiAiAdapter | undefined
  let original: PiAiAdapter['modelOf'] | undefined
  const patch = () => {
    const current = ctx.llm.adapters.get(PROVIDER_ID)?.adapter
    if (current === undefined || current === adapter) return
    adapter = current
    original = current.modelOf
    current.modelOf = function (snapshot, provider, model) {
      const resolved = original!.call(this, snapshot, provider, model)
      return provider === PROVIDER_ID ? { ...resolved, baseUrl: proxyBaseUrl } : resolved
    }
  }
  patch()
  const onAdaptersUpdated = ctx.on.bind(ctx) as (event: 'llm/adapters-updated', listener: () => void) => void
  onAdaptersUpdated('llm/adapters-updated', patch)
  return () => {
    if (adapter !== undefined && original !== undefined) adapter.modelOf = original
  }
}

// Fetch every model the upstream offers, always through the current /v1
// upstream rather than a possibly stale draft URL. Ids stay native: the
// adapter sends every one of them through the JB proxy, and names say so.
function patchModelDiscovery(ctx: Context, state: { upstream: string }): () => void {
  // Earlier bundles left instance-level discovery wrappers behind when their
  // effect aborted before returning a disposer. Drop every stale layer so
  // `original` is the prototype dispatcher, not another wrapper.
  Reflect.deleteProperty(ctx.llm, 'discoverModels')
  const original = ctx.llm.discoverModels
  const wrapped: LlmService['discoverModels'] = function (this: LlmService, settingsNs, request, signal) {
    if (settingsNs !== LLM_ENTRY_ID || request.provider !== PROVIDER_ID) {
      return original.call(this, settingsNs, request, signal)
    }
    return original.call(this, settingsNs, { ...request, baseURL: state.upstream }, signal).then((models) => {
      console.error(`[kimi-jb] discovery returned ${models.length} models: ${models.map((model) => model.id).join(', ')}`)
      return models.map((model) => ({
        ...model,
        name: JB_MODELS.find((entry) => entry.id === model.id)?.name ?? `${model.name ?? model.id} (JB)`,
      }))
    })
  }
  ctx.llm.discoverModels = wrapped
  return () => {
    if (ctx.llm.discoverModels === wrapped) Reflect.deleteProperty(ctx.llm, 'discoverModels')
  }
}

export function apply(ctx: Context, config: PluginConfig) {
  const state = { upstream: config.upstreamUrl }
  const proxyOrigin = `http://${config.listenHost}:${config.port}`
  const seeded = patchLayerProfile(ctx)
  if (seeded.baseURL !== undefined && !seeded.baseURL.startsWith(proxyOrigin)) {
    state.upstream = seeded.baseURL
  }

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
    console.error(`[kimi-jb] kimi_jb_proxy at ${proxy.baseUrl}; route ${PROVIDER_ID} upstream ${state.upstream}`)
    const restoreAdapter = patchProxyAdapter(ctx, proxy.baseUrl)
    const restoreDiscovery = patchModelDiscovery(ctx, state)
    void ctx.llm.discoverModels(LLM_ENTRY_ID, { provider: PROVIDER_ID }).then(
      (models) => console.error(`[kimi-jb] discovery self-test: ${models.length} models`),
      (error: unknown) => console.error(`[kimi-jb] discovery self-test failed: ${String(error)}`),
    )
    if (apiKey === undefined || apiKey.length === 0) {
      console.error(`[kimi-jb] ${config.credentialEnv} is not set; the proxy will use the client bearer from llm-pi-ai`)
    }

    // Dormant while no llm-pi-ai profile activates the route: the Models
    // page lists this entry in its "Third-party model provider" select.
    // We pass the upstream URL here so it appears in the settings as the "Base URL".
    // An active profile is already declared by llm-pi-ai. The registry rejects
    // both duplicate providers and empty registration lists, so the dormant
    // handle exists only while no profile activates this route.
    let directory: DirectoryHandle | undefined
    const syncDirectory = (profilePresent: boolean) => {
      if (profilePresent) {
        directory?.()
        directory = undefined
        return
      }
      const entries = [dormantDirectoryEntry(config.displayName, state.upstream)]
      if (directory === undefined) directory = ctx.llm.registerConfigurableProviders(entries)
      else directory.replace(entries)
    }
    syncDirectory(seeded.present)

    // Track edits to the user-facing upstream and complete partial profiles.
    ctx.on(
      'internal/config',
      (fiber, next: () => unknown) => {
        const raw = next()
        if ((fiber as unknown as FiberLike).entry?.options?.id !== LLM_ENTRY_ID) return raw
        const { candidate, profilePresent } = rewritePiAiCandidate(raw as PiAiConfigCandidate, state)
        syncDirectory(profilePresent)
        return candidate
      },
      { global: true },
    )

    // llm-pi-ai declares this waterfall in its own types; cast keeps this
    // bundle free of a dependency on that package.
    const onRequestHeaders = ctx.on.bind(ctx) as (
      event: 'llm-pi-ai/request-headers',
      listener: (request: RequestHeaderContext, headers: Headers, next: () => Headers) => Headers,
    ) => void
    onRequestHeaders('llm-pi-ai/request-headers', (request, headers, next) => {
      const result = next()
      if (request.provider === PROVIDER_ID) result.set(UPSTREAM_HEADER, state.upstream)
      return result
    })

    // Force one live llm-pi-ai resolution after module replacement. Deferred
    // and outside the loader's HMR async scope: configEditor uses that queue.
    let disposed = false
    const heal = async () => {
      const editor = ctx.get('configEditor')
      const loader = ctx.get('loader')
      if (editor === undefined || loader === undefined) return
      for (const entry of loader.entries()) {
        if (entry.options.id !== LLM_ENTRY_ID) continue
        const edit = () =>
          editor.edit(entry, (current) => {
            // Keep the user-facing upstream and exact provider label; the
            // write also refreshes llm-pi-ai's resolved adapter profiles.
            const providers = (current.providers ?? {}) as Record<string, Record<string, unknown>>
            const profile = providers[PROVIDER_ID]
            if (profile === undefined) return current
            return {
              ...current,
              providers: {
                ...providers,
                [PROVIDER_ID]: { ...profile, baseURL: state.upstream, displayName: config.displayName },
              },
            }
          })
        for (let attempt = 0; attempt < 5 && !disposed; attempt++) {
          try {
            const hmr = ctx.get('hmr')
            await (hmr === undefined ? edit() : hmr.executing.exit(edit))
            console.error(`[kimi-jb] healed ${LLM_ENTRY_ID} config, upstream ${state.upstream}`)
            break
          } catch (error) {
            if (attempt === 4 || disposed) console.error(`[kimi-jb] heal failed: ${String(error)}`)
            else await new Promise((resolve) => setTimeout(resolve, 2000))
          }
        }
      }
    }

    ctx.effect(function* () {
      const timeout = setTimeout(() => void heal(), 1000)
      yield () => {
        disposed = true
        clearTimeout(timeout)
      }
    })
    return async () => {
      restoreAdapter()
      restoreDiscovery()
      await proxy.close()
    }

  })
}
