import z from '@deepseek-ai/schemastery';
export declare const DEFAULT_UPSTREAM_URL = "https://api.kimi.ai/coding/v1";
export declare const DEFAULT_PROVIDER_KEY = "kimi-jb";
export declare const DEFAULT_DISPLAY_NAME = "kimi-jb";
export declare const DEFAULT_CREDENTIAL_ENV = "KIMI_API_KEY";
export declare const Config: z<PluginConfig>;
export interface PluginConfig {
    upstreamUrl: string;
    listenHost: string;
    port: number;
    pythonPath: string;
    providerKey: string;
    displayName: string;
    credentialEnv: string;
    extraEnv: Record<string, string>;
}
