import { parseEnv, sandboxProxyEnvSchema } from '@integris/shared';
import { pino } from 'pino';
import { createSocketProxy } from './server.js';

// Filtering proxy of the Docker socket (deploy/compile/compose.yml): its own container, with
// the daemon's socket and no other secret.
const env = parseEnv(sandboxProxyEnvSchema, process.env);
const logger = pino({
  name: 'sandbox-proxy',
  level: env.NODE_ENV === 'production' ? 'info' : 'debug',
});
const server = createSocketProxy({
  policy: env,
  listen: env.SANDBOX_PROXY_SOCKET,
  upstream: env.DOCKER_SOCKET,
  maxContainers: env.SANDBOX_MAX_CONTAINERS,
  logger,
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    logger.info({ signal }, 'sandbox proxy stopping');
    server.close(() => process.exit(0));
    // Streams of compilations still attached end with the containers.
    setTimeout(() => process.exit(0), 10_000).unref();
  });
}
