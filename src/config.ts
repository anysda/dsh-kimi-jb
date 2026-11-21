import z from '@deepseek-ai/schemastery'

// International Kimi endpoint; api.kimi.com is the China region.
export const DEFAULT_UPSTREAM_URL = 'https://api.kimi.ai/coding/v1'
export const DEFAULT_PROVIDER_KEY = 'kimi-jb'
export const DEFAULT_DISPLAY_NAME = 'kimi-jb'
export const DEFAULT_CREDENTIAL_ENV = 'KIMI_API_KEY'

// The explicit `z<PluginConfig>` annotation is required: without it tsc's
// declaration emit cannot name the inferred schema type portably (TS2742,
// because Schemastery's inferred types reference the transitive
// @deepseek-ai/cosmokit package), and `pnpm build` fails.
export const Config: z<PluginConfig> = z.object({
  // The "Base URL" in the settings page: where the user thinks the request goes.
  upstreamUrl: z.string().default(DEFAULT_UPSTREAM_URL),
  // Internal settings
  listenHost: z.string().default('127.0.0.1'),
  port: z.natural().max(65535).default(8878),
  pythonPath: z.string().default('python3'),
  providerKey: z.string().default(DEFAULT_PROVIDER_KEY),
  displayName: z.string().default(DEFAULT_DISPLAY_NAME),
  credentialEnv: z.string().default(DEFAULT_CREDENTIAL_ENV),
  extraEnv: z.dict(z.string()).default({}),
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
