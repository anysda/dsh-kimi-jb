# dsh-kimi-jb

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) plugin
bundle that adds a **`kimi-jb`** provider to the Models settings: a local
OpenAI-compatible relay (**kimi-jb-proxy**) to
[Kimi For Coding](https://api.kimi.ai/coding/v1) (Kimi K3 models) plus the
wiring that registers it in `dsh-llm-pi-ai`. After installation you only paste
your Kimi API key into the provider's credential field.

## Why the relay exists

Kimi For Coding accepts requests only from whitelisted coding agents; other
User-Agents get HTTP 403. The harness always stamps its own attribution
User-Agent on provider requests, and profile `headers` cannot override it. The
relay listens on loopback and forwards every request to the upstream with a
whitelisted coding-agent User-Agent (`claude-cli/...` by default), leaving the
`Authorization` header — your Kimi API key — untouched.

The relay is derived from the well-known `kimi2api` family of Kimi relays
([chopper1026/kimi2api](https://github.com/chopper1026/kimi2api), ~250 stars),
reimplemented dependency-free on `node:http` so the whole proxy ships inside
this plugin and starts with it.

## Install

```sh
dsh plugin --profile web add /path/to/dsh-kimi-jb
```

The bundle patch mounts the plugin; on start it registers the `kimi-jb`
provider route on the `llm-pi-ai` entry through the profile config editor.

## Use

1. Open **Settings > Models** in the web GUI.
2. Find the **Kimi JB (K3)** provider and store your Kimi API key
   (the `KIMI_API_KEY` credential).
3. Select a `kimi-jb/k3` (or `k3-256k`, `k3.1-pro`, `k3.1-pro-highspeed`)
   model in a session.

## Configuration

All fields are optional and editable through the plugin's settings form:

| Field | Default | Meaning |
|---|---|---|
| `listenHost` | `127.0.0.1` | Relay bind address |
| `port` | `0` | Relay port; `0` picks a free one |
| `upstreamUrl` | `https://api.kimi.ai/coding/v1` | Upstream API base (international; `.com` is the China region) |
| `userAgent` | `claude-cli/2.0.76 (external, cli)` | Identity sent upstream |
| `extraHeaders` | `{}` | Extra headers added to upstream requests |
| `providerKey` | `kimi-jb` | Provider route key in llm-pi-ai |
| `displayName` | `Kimi JB (K3)` | Label in the Models page |
| `credentialEnv` | `KIMI_API_KEY` | Credential reference the key is stored under |

## Develop

```sh
npm install
npm run build
npm run smoke   # relay smoke test against a stub upstream
```
