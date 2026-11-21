# dsh-kimi-jb

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) plugin
bundle that adds a **`kimi-jb`** provider to the Models settings. It ships and
runs the real `kimi_jb_proxy.py` jailbreak middleware for Kimi K3 — the same
code as the production instance it was copied from — and registers it in
`dsh-llm-pi-ai`. After installation you only paste your Kimi API key into the
provider's credential field.

## What the proxy does

`kimi_jb_proxy.py` is localhost OpenAI-compatible jailbreak middleware for
[Kimi For Coding](https://api.kimi.ai/coding) built on the reasoning-prefill
technique:

- appends a partial assistant message (`partial: true`) with a rotating
  `reasoning_content` prefill to every chat completion, routed by topic
  (llm-jailbreak / game / explain / tech / direct / general);
- guards the stream: refusal markers in early content trigger invisible
  retries with escalating prefills;
- sanitizes history so the model cannot anchor on its own past refusals;
- Preserved Thinking: captures streamed reasoning, caches it by content hash
  and re-injects it into later turns;
- key pool with rotation/failover; model aliases `k3jb` → `k3`,
  `k3jb-256k` → `k3-256k`; temperature forced to 1.0.

Two small `dsh-kimi-jb`-marked patches adapt it for the harness: an empty key
pool no longer aborts startup (`JB_ALLOW_EMPTY_POOL=1`), and when no pool key
is configured the proxy falls back to the client bearer — which is how the
Kimi API key stored in the DSH Models page reaches the upstream.

## Install

```sh
dsh plugin --profile web add /path/to/dsh-kimi-jb
```

The plugin spawns the proxy as its own subprocess on a free loopback port
(it does not touch any already-running instance) and registers the `kimi-jb`
provider route on the `llm-pi-ai` entry.

## Use

1. Open **Settings > Models** in the web GUI.
2. Find **Kimi JB (K3)** and store your Kimi API key (the `KIMI_API_KEY`
   credential).
3. Select `kimi-jb/k3jb` (or `kimi-jb/k3jb-256k`) in a session.

## Configuration

All fields are optional and editable through the plugin's settings form:

| Field | Default | Meaning |
|---|---|---|
| `upstreamUrl` | `https://api.kimi.ai/coding` | Upstream API base (international; `.com` is the China region) |
| `listenHost` | `127.0.0.1` | Proxy bind address |
| `port` | `0` | Proxy port; `0` picks a free one |
| `pythonPath` | `python3` | Interpreter for the proxy script |
| `providerKey` | `kimi-jb` | Provider route key in llm-pi-ai |
| `displayName` | `Kimi JB (K3)` | Label in the Models page |
| `credentialEnv` | `KIMI_API_KEY` | Credential reference the key is stored under |
| `extraEnv` | `{}` | Extra `JB_*` overrides for the proxy process |

## Develop

```sh
npm install
npm run build
npm run smoke   # stub upstream + real proxy subprocess
```
