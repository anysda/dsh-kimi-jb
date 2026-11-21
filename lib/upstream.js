import { JB_MODELS } from './catalog.js';
export const PROVIDER_ID = 'kimi-jb';
export const LLM_ENTRY_ID = 'llm-pi-ai';
export const UPSTREAM_HEADER = 'x-jb-upstream';
// Settings and the resolved profile keep the upstream URL. The adapter seam
// substitutes the local proxy only on resolved models used for actual calls.
export function rewritePiAiCandidate(raw, state) {
    const profile = raw.providers?.[PROVIDER_ID];
    if (profile === undefined)
        return { candidate: raw, profilePresent: false };
    if (typeof profile.baseURL === 'string' && profile.baseURL.length > 0)
        state.upstream = profile.baseURL;
    const rewritten = {
        // Hand-declared routes validate only with api and models present; fill
        // them so a Models-page save of a partial profile still resolves.
        api: 'openai-completions',
        models: JB_MODELS.map((model) => ({ ...model })),
        ...profile,
    };
    return {
        candidate: { ...raw, providers: { ...raw.providers, [PROVIDER_ID]: rewritten } },
        profilePresent: true,
    };
}
// Directory entry that lists the route in the Models page "Third-party model
// provider" select while no profile activates it. Once llm-pi-ai declares the
// route from a stored profile this registration must be empty: the directory
// rejects the same provider from two registrations.
export function dormantDirectoryEntry(displayName, upstream) {
    return {
        provider: PROVIDER_ID,
        displayName,
        settingsNs: LLM_ENTRY_ID,
        settingsPath: ['providers', PROVIDER_ID],
        declared: false,
        defaultBaseURL: upstream,
        nativeAuth: { env: ['KIMI_API_KEY'], oauth: false },
    };
}
