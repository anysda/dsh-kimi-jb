import z from '@deepseek-ai/schemastery'

// International Kimi endpoint; api.kimi.com is the China region.
export const DEFAULT_UPSTREAM_URL = 'https://api.kimi.ai/coding'
export const DEFAULT_PROVIDER_KEY = 'kimi-jb'
export const DEFAULT_DISPLAY_NAME = 'Kimi JB (K3)'
export const DEFAULT_CREDENTIAL_ENV = 'KIMI_API_KEY'

export const Config = z.object({
  upstreamUrl: z.string().default(DEFAULT_UPSTREAM_URL),
  listenHost: z.string().default('127.0.0.1'),
  // Fixed so the llm-pi-ai profile entry (baseURL) stays valid across reloads;
  // 0 picks a free port but breaks the registered provider's baseURL.
  port: z.natural().max(65535).default(8878),
  pythonPath: z.string().default('python3'),
  providerKey: z.string().default(DEFAULT_PROVIDER_KEY),
  displayName: z.string().default(DEFAULT_DISPLAY_NAME),
  credentialEnv: z.string().default(DEFAULT_CREDENTIAL_ENV),
  extraEnv: z.dict(z.string()).default({}),
  reloadTrigger: z.string().default('').volatile(),
})

export interface PluginConfig {
  upstreamUrl: string
  listenHost: string
  port: number
  pythonPath: string
  providerKey: string
  displayName: string
  credentialEnv: string
  extraEnv: Record<string, string>
}
