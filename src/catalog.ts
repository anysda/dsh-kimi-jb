export interface ModelEntry {
  id: string
  name: string
  contextWindow: number
  maxTokens: number
}

// Client-facing model ids of kimi_jb_proxy (MODEL_MAP: k3jb -> k3,
// k3jb-256k -> k3-256k). maxTokens follows the proxy's JB_MAX_TOKENS cap
// (16384) — the proxy clamps larger budgets anyway.
export const JB_MODELS: ModelEntry[] = [
  { id: 'kimi-for-coding', name: 'Kimi for Coding (JB)', contextWindow: 1048576, maxTokens: 16384 },
  { id: 'kimi-for-coding-highspeed', name: 'Kimi for Coding Highspeed (JB)', contextWindow: 262144, maxTokens: 16384 },
  { id: 'k3', name: 'Kimi K3 (JB)', contextWindow: 1048576, maxTokens: 16384 },
  { id: 'k3-256k', name: 'Kimi K3-256K (JB)', contextWindow: 262144, maxTokens: 16384 },
  { id: 'k3.1-pro', name: 'Kimi K3.1 Pro (JB)', contextWindow: 1048576, maxTokens: 16384 },
  { id: 'k3.1-pro-highspeed', name: 'Kimi K3.1 Pro Highspeed (JB)', contextWindow: 1048576, maxTokens: 16384 },
]
