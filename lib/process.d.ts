export interface ProxyProcessOptions {
    pythonPath: string;
    scriptPath: string;
    listenHost: string;
    port: number;
    env: Record<string, string>;
    onLog: (line: string) => void;
}
export interface RunningProxyProcess {
    baseUrl: string;
    port: number;
    close(): Promise<void>;
}
export declare function startProxyProcess(options: ProxyProcessOptions): Promise<RunningProxyProcess>;
