import { spawn } from 'node:child_process';
import { createServer, createConnection } from 'node:net';
async function freePort(host) {
    const server = createServer();
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, host, () => resolve());
    });
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    await new Promise((resolve) => server.close(() => resolve()));
    return port;
}
function waitForListen(host, port, child, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    return new Promise((resolve, reject) => {
        const attempt = () => {
            if (child.exitCode !== null) {
                reject(new Error(`proxy process exited with code ${child.exitCode} before listening`));
                return;
            }
            const socket = createConnection({ host, port });
            socket.once('connect', () => {
                socket.destroy();
                resolve();
            });
            socket.once('error', () => {
                socket.destroy();
                if (Date.now() > deadline) {
                    reject(new Error(`proxy did not listen on ${host}:${port} within ${timeoutMs}ms`));
                }
                else {
                    setTimeout(attempt, 200);
                }
            });
        };
        attempt();
    });
}
export async function startProxyProcess(options) {
    const port = options.port === 0 ? await freePort(options.listenHost) : options.port;
    // A fixed port can still be held by the previous fiber's proxy while its
    // SIGTERM settles; retry the bind instead of failing the plugin load.
    let child;
    let lastError;
    for (let attempt = 0; attempt < 4; attempt++) {
        if (attempt > 0)
            await new Promise((resolve) => setTimeout(resolve, 750));
        child = spawn(options.pythonPath, [options.scriptPath], {
            env: {
                ...process.env,
                JB_HOST: options.listenHost,
                JB_PORT: String(port),
                ...options.env,
            },
            stdio: ['ignore', 'ignore', 'pipe'],
        });
        let lineBuffer = '';
        child.stderr?.on('data', (chunk) => {
            lineBuffer += chunk.toString('utf8');
            const lines = lineBuffer.split('\n');
            lineBuffer = lines.pop() ?? '';
            for (const line of lines)
                if (line.length > 0)
                    options.onLog(line);
        });
        try {
            await waitForListen(options.listenHost, port, child, 15000);
            // A TCP answer is not ownership: when the child already crashed on bind
            // the answering socket belongs to another instance and must not be
            // adopted as this fiber's proxy.
            if (child.exitCode !== null)
                throw new Error(`proxy exited with code ${child.exitCode} while the port answered`);
            lastError = undefined;
            break;
        }
        catch (error) {
            lastError = error;
            child.kill('SIGKILL');
        }
    }
    if (lastError !== undefined || child === undefined)
        throw lastError;
    return {
        baseUrl: `http://${options.listenHost}:${port}/v1`,
        port,
        close: () => new Promise((resolve) => {
            if (child.exitCode !== null) {
                resolve();
                return;
            }
            const killTimer = setTimeout(() => child.kill('SIGKILL'), 3000);
            child.once('exit', () => {
                clearTimeout(killTimer);
                resolve();
            });
            child.kill('SIGTERM');
        }),
    };
}
