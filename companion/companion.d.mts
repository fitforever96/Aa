export function handle(request: Request, env?: Record<string, string | undefined>, options?: { fetchImpl?: typeof fetch; now?: number }): Promise<Response>;
export function serve(options?: { env?: Record<string, string | undefined>; port?: number; host?: string; options?: object }): Promise<import("node:http").Server>;
declare const worker: { fetch(request: Request, env: Record<string, string | undefined>): Promise<Response> };
export default worker;
