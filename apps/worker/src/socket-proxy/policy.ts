import type { SandboxProxyEnv } from '@integris/shared';
import {
  SANDBOX_ENGINES,
  SANDBOX_LABEL,
  SANDBOX_USER,
  type SandboxLimits,
  sandboxMounts,
} from '../sandbox.js';

// What the filtering proxy of the Docker socket lets through (docs/spec.md, "décisions étape
// 15"): the calls of `docker run` for one sandbox, and the inspection, wait, logs, kill and
// removal of sandboxes. Everything else is refused, whatever the worker asks.

export type SandboxPolicy = Pick<SandboxProxyEnv, keyof SandboxLimits>;

/** A request the proxy may forward, once checked. */
export type Route =
  | { kind: 'ping' }
  | { kind: 'create' }
  | { kind: 'list' }
  | { kind: 'container'; id: string; action: ContainerAction };

export type ContainerAction = 'attach' | 'wait' | 'start' | 'kill' | 'inspect' | 'logs' | 'remove';

const ID = '([A-Za-z0-9][A-Za-z0-9_.-]{0,127})';
const NAME = /^integris-compile-[A-Za-z0-9_.-]{1,100}$/;

const CONTAINER_ROUTES: [string, RegExp, ContainerAction][] = [
  ['POST', new RegExp(`^/containers/${ID}/attach$`), 'attach'],
  ['POST', new RegExp(`^/containers/${ID}/wait$`), 'wait'],
  ['POST', new RegExp(`^/containers/${ID}/start$`), 'start'],
  ['POST', new RegExp(`^/containers/${ID}/kill$`), 'kill'],
  ['GET', new RegExp(`^/containers/${ID}/json$`), 'inspect'],
  ['GET', new RegExp(`^/containers/${ID}/logs$`), 'logs'],
  ['DELETE', new RegExp(`^/containers/${ID}$`), 'remove'],
];

/** Query parameters allowed per route; any other one is refused. */
const QUERY: Record<string, readonly string[]> = {
  create: ['name'],
  list: ['all', 'filters', 'limit'],
  attach: ['stream', 'stdin', 'stdout', 'stderr', 'logs'],
  wait: ['condition'],
  start: [],
  kill: ['signal'],
  inspect: ['size'],
  logs: ['stdout', 'stderr', 'follow', 'tail', 'timestamps', 'since', 'until'],
  remove: ['force', 'v'],
  ping: [],
};

/** The route of a request, or the reason it is refused. */
export function route(method: string, url: string): Route | { refused: string } {
  const parsed = new URL(url, 'http://docker');
  // Every API version of the Docker CLI: /v1.57/containers/… and /containers/….
  const path = parsed.pathname.replace(/^\/v1\.\d{1,3}(?=\/)/, '');
  const check = (key: string, found: Route): Route | { refused: string } => {
    const extra = [...parsed.searchParams.keys()].find((name) => !QUERY[key]!.includes(name));
    return extra ? { refused: `query parameter ${extra}` } : found;
  };
  if ((method === 'GET' || method === 'HEAD') && (path === '/_ping' || path === '/version')) {
    return check('ping', { kind: 'ping' });
  }
  if (method === 'POST' && path === '/containers/create') {
    const name = parsed.searchParams.get('name') ?? '';
    if (!NAME.test(name)) return { refused: 'container name' };
    return check('create', { kind: 'create' });
  }
  if (method === 'GET' && path === '/containers/json') {
    // Only the list of the sandboxes (leftovers of a worker that stopped).
    let labels: unknown;
    try {
      labels = (JSON.parse(parsed.searchParams.get('filters') ?? '{}') as { label?: unknown })
        .label;
    } catch {
      return { refused: 'filters' };
    }
    const required = `${SANDBOX_LABEL}=1`;
    const listed = Array.isArray(labels)
      ? labels.includes(required)
      : typeof labels === 'object' &&
        labels !== null &&
        (labels as Record<string, unknown>)[required];
    if (!listed) return { refused: 'list without the sandbox label' };
    return check('list', { kind: 'list' });
  }
  for (const [verb, pattern, action] of CONTAINER_ROUTES) {
    const match = method === verb ? pattern.exec(path) : null;
    if (match) {
      if (action === 'remove' && parsed.searchParams.get('link')) return { refused: 'link' };
      return check(action, { kind: 'container', id: match[1]!, action });
    }
  }
  return { refused: `${method} ${path}` };
}

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** null, false, 0, '' and empty lists or objects: a field left at its default. */
function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined || value === false || value === 0 || value === '') {
    return true;
  }
  if (Array.isArray(value)) return value.length === 0;
  if (isRecord(value)) return Object.keys(value).length === 0;
  return false;
}

/** JSON with the keys of every object sorted: the same content in any order. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isRecord(value)) {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);

/** Fields of the container configuration whose value is imposed. */
function expectedConfig(policy: SandboxPolicy): Json {
  return {
    Image: policy.SANDBOX_IMAGE,
    User: SANDBOX_USER,
    Hostname: 'sandbox',
    Tty: false,
  };
}

/** Fields of the host configuration whose value is imposed (docs/spec.md, "Compilation"). */
function expectedHostConfig(policy: SandboxPolicy): Json {
  const { tmpfs } = sandboxMounts(policy);
  const memory = policy.COMPILE_MEMORY_MB * 1024 * 1024;
  return {
    Runtime: policy.SANDBOX_RUNTIME,
    NetworkMode: 'none',
    ReadonlyRootfs: true,
    CapDrop: ['ALL'],
    SecurityOpt: ['no-new-privileges'],
    IpcMode: 'none',
    Memory: memory,
    MemorySwap: memory,
    NanoCpus: Math.round(policy.COMPILE_CPUS * 1e9),
    PidsLimit: policy.COMPILE_PIDS,
    Tmpfs: tmpfs,
    Dns: ['127.0.0.1'],
  };
}

/**
 * Fields that may keep a harmless non-default value. MaskedPaths and ReadonlyPaths are not in
 * the list: an empty list there would unmask /proc and /sys, only null keeps the defaults.
 */
const TOLERATED: Record<string, (value: unknown) => boolean> = {
  LogConfig: (value) => isRecord(value) && value.Type === 'none' && isEmpty(value.Config),
  RestartPolicy: (value) =>
    isRecord(value) && ['', 'no'].includes(String(value.Name)) && !value.MaximumRetryCount,
  ConsoleSize: (value) => same(value, [0, 0]),
  MemorySwappiness: (value) => value === -1 || value === null,
};

/** Fields that must be null or absent (an empty list would be a change, not the default). */
const NULL_ONLY = new Set(['MaskedPaths', 'ReadonlyPaths']);

/**
 * Checks the body of POST /containers/create: the image, runtime, network, user, capabilities,
 * read-only root, memory, CPU, processes, file limits and in-memory directories of a sandbox,
 * nothing mounted, no device, no added privilege. Returns the reason of a refusal, or null.
 */
export function checkCreate(body: unknown, policy: SandboxPolicy): string | null {
  if (!isRecord(body)) return 'body';
  const config = expectedConfig(policy);
  const hostConfig = expectedHostConfig(policy);
  const host = body.HostConfig;
  if (!isRecord(host)) return 'HostConfig';

  for (const [key, value] of Object.entries(config)) {
    if (!same(body[key], value)) return key;
  }
  // The entry point of the image (compile.sh) with its own arguments only.
  if (!isEmpty(body.Entrypoint)) return 'Entrypoint';
  const cmd = body.Cmd;
  if (
    !Array.isArray(cmd) ||
    cmd.length < 3 ||
    cmd.length > 4 ||
    !cmd.every((item) => typeof item === 'string') ||
    !SANDBOX_ENGINES.includes(cmd[0] as string) ||
    // Same rule as compile.sh: no option, no absolute path, no "..".
    !/^(?![-/])(?!.*\.\.)[A-Za-z0-9._/ -]{1,200}$/.test(cmd[1] as string) ||
    !/^[1-9]\d{0,3}$/.test(cmd[2] as string) ||
    (cmd.length === 4 && !/^preview:(-|fr|en)(:[0-9,]{1,5})?$/.test(cmd[3] as string))
  ) {
    return 'Cmd';
  }
  const labels = body.Labels;
  if (
    !isRecord(labels) ||
    labels[SANDBOX_LABEL] !== '1' ||
    !Object.keys(labels).every((key) => key === SANDBOX_LABEL || key === 'integris.worker') ||
    !/^[A-Za-z0-9._-]{1,100}$/.test(String(labels['integris.worker'] ?? ''))
  ) {
    return 'Labels';
  }
  const KNOWN_CONFIG = new Set([
    ...Object.keys(config),
    'Entrypoint',
    'Cmd',
    'Labels',
    'HostConfig',
    'NetworkingConfig',
    // Streams of `docker run --interactive`.
    'AttachStdin',
    'AttachStdout',
    'AttachStderr',
    'OpenStdin',
    'StdinOnce',
  ]);
  for (const [key, value] of Object.entries(body)) {
    if (!KNOWN_CONFIG.has(key) && !isEmpty(value)) return key;
  }
  const networking = body.NetworkingConfig;
  if (
    networking !== undefined &&
    networking !== null &&
    !(isRecord(networking) && isEmpty(networking.EndpointsConfig))
  ) {
    return 'NetworkingConfig';
  }

  for (const [key, value] of Object.entries(hostConfig)) {
    if (!same(host[key], value)) return `HostConfig.${key}`;
  }
  const ulimits = host.Ulimits;
  const { ulimits: limits } = sandboxMounts(policy);
  if (
    !Array.isArray(ulimits) ||
    ulimits.length !== Object.keys(limits).length ||
    !ulimits.every(
      (item) =>
        isRecord(item) &&
        typeof item.Name === 'string' &&
        item.Name in limits &&
        item.Soft === limits[item.Name as keyof typeof limits] &&
        item.Hard === item.Soft,
    )
  ) {
    return 'HostConfig.Ulimits';
  }
  for (const [key, value] of Object.entries(host)) {
    if (key in hostConfig || key === 'Ulimits') continue;
    if (NULL_ONLY.has(key)) {
      if (value !== null && value !== undefined) return `HostConfig.${key}`;
      continue;
    }
    if (TOLERATED[key]?.(value)) continue;
    if (!isEmpty(value)) return `HostConfig.${key}`;
  }
  return null;
}

/** Whether an inspected container is a sandbox (the only ones the worker may act on). */
export function isSandbox(inspect: unknown, policy: SandboxPolicy): boolean {
  if (!isRecord(inspect) || !isRecord(inspect.Config) || !isRecord(inspect.HostConfig)) {
    return false;
  }
  const labels = inspect.Config.Labels;
  return (
    isRecord(labels) &&
    labels[SANDBOX_LABEL] === '1' &&
    inspect.HostConfig.Runtime === policy.SANDBOX_RUNTIME &&
    inspect.Config.Image === policy.SANDBOX_IMAGE &&
    typeof inspect.Name === 'string' &&
    NAME.test(inspect.Name.replace(/^\//, ''))
  );
}
