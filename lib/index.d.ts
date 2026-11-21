import type { Context } from '@deepseek-ai/cordis';
import { Config, type PluginConfig } from './config.js';
import { type DormantDirectoryEntry } from './upstream.js';
export declare const name = "kimi-jb";
export declare const inject: string[];
export { Config };
interface LoaderEntry {
    options: {
        id: string;
        config?: {
            providers?: Record<string, {
                baseURL?: unknown;
            }>;
        };
    };
}
interface CredentialsService {
    resolve(ref: string): Promise<{
        value: string;
    } | undefined>;
}
interface ConfigEditorService {
    edit(entry: LoaderEntry, change: (current: Record<string, unknown>, inherited: Record<string, unknown>) => Record<string, unknown>): Promise<void>;
}
interface DirectoryHandle {
    (): void;
    replace(entries: readonly DormantDirectoryEntry[]): void;
}
interface ResolvedModel {
    baseUrl?: string;
}
interface PiAiAdapter {
    modelOf(snapshot: unknown, provider: string, model: string): ResolvedModel;
}
interface DiscoveredModel {
    id: string;
    name?: string;
}
interface DiscoveryRequest {
    provider?: string;
    baseURL?: string;
    api?: string;
}
interface LlmService {
    adapters: Map<string, {
        adapter: PiAiAdapter;
    }>;
    registerConfigurableProviders(entries: readonly DormantDirectoryEntry[]): DirectoryHandle;
    discoverModels(settingsNs: string, request: DiscoveryRequest, signal?: AbortSignal): Promise<readonly DiscoveredModel[]>;
}
interface HmrService {
    executing: {
        exit<T>(callback: () => T): T;
    };
}
declare module '@deepseek-ai/cordis' {
    interface Context {
        credentials: CredentialsService;
        configEditor: ConfigEditorService;
        llm: LlmService;
        hmr: HmrService;
        loader: {
            entries(): Iterable<LoaderEntry>;
        };
    }
}
export declare function apply(ctx: Context, config: PluginConfig): void;
