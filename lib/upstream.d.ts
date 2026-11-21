export declare const PROVIDER_ID = "kimi-jb";
export declare const LLM_ENTRY_ID = "llm-pi-ai";
export declare const UPSTREAM_HEADER = "x-jb-upstream";
export interface PiAiProfile {
    baseURL?: unknown;
    api?: unknown;
    models?: unknown;
    [key: string]: unknown;
}
export interface PiAiConfigCandidate {
    providers?: Record<string, PiAiProfile | undefined>;
    [key: string]: unknown;
}
export interface UpstreamState {
    upstream: string;
}
export interface RewriteResult {
    candidate: PiAiConfigCandidate;
    profilePresent: boolean;
}
export declare function rewritePiAiCandidate(raw: PiAiConfigCandidate, state: UpstreamState): RewriteResult;
export interface DormantDirectoryEntry {
    provider: string;
    displayName: string;
    settingsNs: string;
    settingsPath: readonly string[];
    declared: boolean;
    defaultBaseURL: string;
    nativeAuth: {
        env: readonly string[];
        oauth: boolean;
    };
}
export declare function dormantDirectoryEntry(displayName: string, upstream: string): DormantDirectoryEntry;
