export interface ModelEntry {
  id: string
  name: string
  contextWindow: number
  maxTokens: number
}

// Mirrored from the pi-ai kimi-coding catalog; a hand-declared llm-pi-ai
// route must name its models explicitly.
export const K3_MODELS: ModelEntry[] = [
  { id: 'k3', name: 'Kimi K3', contextWindow: 1048576, maxTokens: 131072 },
  { id: 'k3-256k', name: 'Kimi K3-256K', contextWindow: 262144, maxTokens: 131072 },
  { id: 'k3.1-pro', name: 'Kimi K3.1 Pro', contextWindow: 1048576, maxTokens: 131072 },
  {
    id: 'k3.1-pro-highspeed',
    name: 'Kimi K3.1 Pro Highspeed',
    contextWindow: 1048576,
    maxTokens: 131072,
  },
]
