import z from '@deepseek-ai/schemastery'

// International Kimi endpoint; api.kimi.com is the China region.
export const DEFAULT_UPSTREAM_URL = 'https://api.kimi.ai/coding/v1'
// Kimi For Coding rejects agents outside its client whitelist with HTTP 403;
// this is the whitelisted agent identity the relay presents upstream.
export const DEFAULT_USER_AGENT = 'claude-cli/2.0.76 (external, cli)'
export const DEFAULT_PROVIDER_KEY = 'kimi-jb'
export const DEFAULT_DISPLAY_NAME = 'Kimi JB (K3)'
export const DEFAULT_CREDENTIAL_ENV = 'KIMI_API_KEY'

export const Config = z.object({
  listenHost: z.string().default('127.0.0.1'),
  port: z.natural().max(65535).default(0),
  upstreamUrl: z.string().default(DEFAULT_UPSTREAM_URL),
  userAgent: z.string().default(DEFAULT_USER_AGENT),
  extraHeaders: z.dict(z.string()).default({}),
  providerKey: z.string().default(DEFAULT_PROVIDER_KEY),
  displayName: z.string().default(DEFAULT_DISPLAY_NAME),
  credentialEnv: z.string().default(DEFAULT_CREDENTIAL_ENV),
})

export interface PluginConfig {
  listenHost: string
  port: number
  upstreamUrl: string
  userAgent: string
  extraHeaders: Record<string, string>
  providerKey: string
  displayName: string
  credentialEnv: string
}
