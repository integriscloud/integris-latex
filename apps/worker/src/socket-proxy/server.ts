import { chmodSync, rmSync } from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import net from 'node:net';
import type { Duplex } from 'node:stream';
import type { Logger } from 'pino';
import { SANDBOX_LABEL } from '../sandbox.js';
import { checkCreate, isSandbox, route, type SandboxPolicy } from './policy.js';

export interface ProxyOptions {
  policy: SandboxPolicy;
  /** Socket served to the worker. */
  listen: string;
  /** Socket of the Docker daemon. */
  upstream: string;
  maxContainers: number;
  logger: Logger;
}

/** Largest body of a container creation (the Docker CLI sends about 2 KB). */
const MAX_BODY = 64 * 1024;

class Refused extends Error {
  constructor(
    readonly status: number,
    reason: string,
  ) {
    super(reason);
  }
}

/**
 * Filtering proxy of the Docker socket on a compilation server (docs/spec.md, "décisions étape
 * 15"). The worker gets this socket instead of the daemon's: it may run and clean up sandboxes
 * as policy.ts describes them, nothing else (no other image or runtime, no network, no mount, no
 * privilege, no other container).
 */
export function createSocketProxy(options: ProxyOptions): http.Server {
  const { policy, upstream, logger } = options;

  /** One call to the daemon, its JSON answer. */
  const ask = (method: string, path: string) =>
    new Promise<{ status: number; body: unknown }>((resolve, reject) => {
      const request = http.request({ socketPath: upstream, method, path }, (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => {
          let body: unknown = null;
          try {
            body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          } catch {
            // Not JSON: only the status matters.
          }
          resolve({ status: response.statusCode ?? 500, body });
        });
      });
      request.on('error', reject);
      request.end();
    });

  const requireSandbox = async (id: string) => {
    const { status, body } = await ask('GET', `/containers/${encodeURIComponent(id)}/json`);
    if (status === 404) throw new Refused(404, 'no such container');
    if (status !== 200 || !isSandbox(body, policy)) throw new Refused(403, 'not a sandbox');
  };

  const countSandboxes = async () => {
    const filters = encodeURIComponent(JSON.stringify({ label: [`${SANDBOX_LABEL}=1`] }));
    const { status, body } = await ask('GET', `/containers/json?all=1&filters=${filters}`);
    if (status !== 200 || !Array.isArray(body)) throw new Refused(502, 'daemon unavailable');
    return body.length;
  };

  const readBody = (req: IncomingMessage) =>
    new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      let size = 0;
      req.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_BODY) {
          reject(new Refused(413, 'body too large'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });

  /** Forwards a checked request; the headers of the answer go out at once (wait, logs). */
  const forward = (req: IncomingMessage, res: ServerResponse, body?: Buffer) => {
    const headers = { ...req.headers };
    if (body) {
      delete headers['transfer-encoding'];
      headers['content-length'] = String(body.length);
    }
    const request = http.request(
      { socketPath: upstream, method: req.method, path: req.url, headers },
      (response) => {
        res.writeHead(response.statusCode ?? 502, response.headers);
        res.flushHeaders();
        response.pipe(res);
      },
    );
    request.on('error', () => refuse(res, new Refused(502, 'daemon unavailable')));
    if (body) request.end(body);
    else req.pipe(request);
  };

  const refuse = (res: ServerResponse, error: unknown) => {
    const status = error instanceof Refused ? error.status : 500;
    const reason = error instanceof Error ? error.message : 'error';
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ message: `refused by the sandbox proxy: ${reason}` }));
  };

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const method = req.method ?? '';
    const found = route(method, req.url ?? '');
    if ('refused' in found) throw new Refused(403, found.refused);
    if (found.kind === 'container') {
      if (found.action === 'attach') throw new Refused(400, 'attach needs an upgrade');
      await requireSandbox(found.id);
    }
    if (found.kind !== 'create') return forward(req, res);
    const body = await readBody(req);
    let parsed: unknown;
    try {
      parsed = JSON.parse(body.toString('utf8'));
    } catch {
      throw new Refused(400, 'body');
    }
    const reason = checkCreate(parsed, policy);
    if (reason) throw new Refused(403, `container ${reason}`);
    if ((await countSandboxes()) >= options.maxContainers) {
      throw new Refused(409, 'too many sandboxes');
    }
    forward(req, res, body);
  };

  const server = http.createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      logger.warn(
        { method: req.method, url: req.url, reason: (error as Error).message },
        'refused',
      );
      refuse(res, error);
    });
  });

  // `docker run --interactive` attaches its streams through an upgraded connection.
  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const found = route(req.method ?? '', req.url ?? '');
    const deny = (reason: string) => {
      logger.warn({ method: req.method, url: req.url, reason }, 'refused');
      socket.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
    };
    if ('refused' in found || found.kind !== 'container' || found.action !== 'attach') {
      deny('refused' in found ? found.refused : 'upgrade');
      return;
    }
    requireSandbox(found.id).then(
      () => {
        const daemon = net.connect(upstream, () => {
          const lines = [`${req.method} ${req.url} HTTP/1.1`];
          for (let index = 0; index < req.rawHeaders.length; index += 2) {
            lines.push(`${req.rawHeaders[index]}: ${req.rawHeaders[index + 1]}`);
          }
          daemon.write(`${lines.join('\r\n')}\r\n\r\n`);
          if (head.length) daemon.write(head);
          socket.pipe(daemon);
          daemon.pipe(socket);
        });
        const close = () => {
          socket.destroy();
          daemon.destroy();
        };
        daemon.on('error', close);
        socket.on('error', close);
      },
      (error: unknown) => deny((error as Error).message),
    );
  });

  rmSync(options.listen, { force: true });
  server.listen(options.listen, () => {
    // Only the user of the worker (same uid) may connect.
    chmodSync(options.listen, 0o600);
    logger.info({ socket: options.listen }, 'sandbox proxy listening');
  });
  return server;
}
