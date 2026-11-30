import { describe, expect, it } from 'vitest';
import { checkCreate, isSandbox, route, type SandboxPolicy } from './policy.js';

const policy: SandboxPolicy = {
  SANDBOX_IMAGE: 'integris/texlive:2026',
  SANDBOX_RUNTIME: 'runsc',
  COMPILE_CPUS: 2,
  COMPILE_MEMORY_MB: 2048,
  COMPILE_PIDS: 128,
  COMPILE_WORKDIR_MB: 1024,
  COMPILE_TMP_MB: 256,
  COMPILE_MAX_PDF_MB: 200,
};

/** Body of POST /containers/create as the Docker CLI 29 sends it for sandboxArgs(). */
const body = () => ({
  Hostname: 'sandbox',
  Domainname: '',
  User: '10001:10001',
  AttachStdin: true,
  AttachStdout: true,
  AttachStderr: true,
  Tty: false,
  OpenStdin: true,
  StdinOnce: true,
  Env: null,
  Cmd: ['pdf', 'main.tex', '30'],
  Image: 'integris/texlive:2026',
  Volumes: {},
  WorkingDir: '',
  Entrypoint: null,
  Labels: { 'integris.compile': '1', 'integris.worker': 'compile-1' },
  HostConfig: {
    Binds: null,
    ContainerIDFile: '',
    LogConfig: { Type: 'none', Config: {} },
    NetworkMode: 'none',
    PortBindings: {},
    RestartPolicy: { Name: 'no', MaximumRetryCount: 0 },
    AutoRemove: false,
    VolumeDriver: '',
    VolumesFrom: null,
    ConsoleSize: [0, 0],
    CapAdd: null,
    CapDrop: ['ALL'],
    CgroupnsMode: '',
    Dns: ['127.0.0.1'],
    DnsOptions: [],
    DnsSearch: [],
    ExtraHosts: null,
    GroupAdd: null,
    IpcMode: 'none',
    Cgroup: '',
    Links: null,
    OomScoreAdj: 0,
    PidMode: '',
    Privileged: false,
    PublishAllPorts: false,
    ReadonlyRootfs: true,
    SecurityOpt: ['no-new-privileges'],
    Tmpfs: {
      '/tmp': 'rw,nosuid,nodev,size=256m,mode=1777',
      '/work': 'rw,nosuid,nodev,size=1024m,mode=0700,uid=10001,gid=10001',
    },
    UTSMode: '',
    UsernsMode: '',
    ShmSize: 0,
    Runtime: 'runsc',
    Isolation: '',
    CpuShares: 0,
    Memory: 2147483648,
    NanoCpus: 2000000000,
    CgroupParent: '',
    BlkioWeight: 0,
    Devices: [],
    DeviceCgroupRules: null,
    DeviceRequests: null,
    MemoryReservation: 0,
    MemorySwap: 2147483648,
    MemorySwappiness: -1,
    OomKillDisable: false,
    PidsLimit: 128,
    Ulimits: [
      { Name: 'core', Hard: 0, Soft: 0 },
      { Name: 'fsize', Hard: 1073741824, Soft: 1073741824 },
      { Name: 'nofile', Hard: 1024, Soft: 1024 },
    ],
    MaskedPaths: null,
    ReadonlyPaths: null,
  },
  NetworkingConfig: { EndpointsConfig: {} },
});

type Body = ReturnType<typeof body>;
const changed = (change: (value: Body & Record<string, unknown>) => void) => {
  const value = body() as Body & Record<string, unknown>;
  change(value);
  return checkCreate(value, policy);
};
const host = (key: string, value: unknown) =>
  changed((b) => {
    (b.HostConfig as Record<string, unknown>)[key] = value;
  });

describe('socket proxy: container creation (step 15)', () => {
  it('accepts the sandbox of the worker, previews included', () => {
    expect(checkCreate(body(), policy)).toBeNull();
    expect(
      changed((b) => (b.Cmd = ['xe', 'chapitres/main.tex', '240', 'preview:fr:1,2'])),
    ).toBeNull();
  });

  it('refuses another image, runtime, network, user or entry point', () => {
    expect(changed((b) => (b.Image = 'debian:13'))).toBe('Image');
    expect(host('Runtime', 'runc')).toBe('HostConfig.Runtime');
    expect(host('Runtime', '')).toBe('HostConfig.Runtime');
    expect(host('NetworkMode', 'host')).toBe('HostConfig.NetworkMode');
    expect(host('NetworkMode', 'bridge')).toBe('HostConfig.NetworkMode');
    expect(changed((b) => (b.User = '0:0'))).toBe('User');
    expect(changed((b) => (b.User = ''))).toBe('User');
    expect(changed((b) => (b.Entrypoint = ['/bin/sh'] as unknown as null))).toBe('Entrypoint');
    expect(changed((b) => (b.Cmd = ['sh', '-c', 'id']))).toBe('Cmd');
    expect(changed((b) => (b.Cmd = ['pdf', '--shell-escape', '30']))).toBe('Cmd');
    expect(changed((b) => (b.Cmd = ['pdf', '../../etc/passwd', '30']))).toBe('Cmd');
    expect(changed((b) => (b.Cmd = ['pdf', '/etc/passwd', '30']))).toBe('Cmd');
    expect(changed((b) => (b.Env = ['LD_PRELOAD=/x'] as unknown as null))).toBe('Env');
  });

  it('refuses mounts, devices, privileges and shared namespaces', () => {
    expect(host('Binds', ['/:/host'])).toBe('HostConfig.Binds');
    expect(host('Mounts', [{ Type: 'bind', Source: '/', Target: '/host' }])).toBe(
      'HostConfig.Mounts',
    );
    expect(changed((b) => (b.Volumes = { '/data': {} }))).toBe('Volumes');
    expect(host('VolumesFrom', ['integris-compile-worker'])).toBe('HostConfig.VolumesFrom');
    expect(host('Privileged', true)).toBe('HostConfig.Privileged');
    expect(host('CapAdd', ['SYS_ADMIN'])).toBe('HostConfig.CapAdd');
    expect(host('CapDrop', [])).toBe('HostConfig.CapDrop');
    expect(host('SecurityOpt', ['no-new-privileges', 'seccomp=unconfined'])).toBe(
      'HostConfig.SecurityOpt',
    );
    expect(host('Devices', [{ PathOnHost: '/dev/kvm' }])).toBe('HostConfig.Devices');
    expect(host('PidMode', 'host')).toBe('HostConfig.PidMode');
    expect(host('IpcMode', 'host')).toBe('HostConfig.IpcMode');
    expect(host('UsernsMode', 'host')).toBe('HostConfig.UsernsMode');
    expect(host('ReadonlyRootfs', false)).toBe('HostConfig.ReadonlyRootfs');
    // An empty list would unmask /proc and /sys: only null keeps the defaults.
    expect(host('MaskedPaths', [])).toBe('HostConfig.MaskedPaths');
    expect(host('ReadonlyPaths', [])).toBe('HostConfig.ReadonlyPaths');
    expect(host('Sysctls', { 'kernel.x': '1' })).toBe('HostConfig.Sysctls');
    expect(host('ExtraHosts', ['data.latex.internal:10.0.0.1'])).toBe('HostConfig.ExtraHosts');
    expect(host('LogConfig', { Type: 'json-file', Config: {} })).toBe('HostConfig.LogConfig');
    expect(host('RestartPolicy', { Name: 'always', MaximumRetryCount: 0 })).toBe(
      'HostConfig.RestartPolicy',
    );
    expect(changed((b) => (b.NetworkingConfig = { EndpointsConfig: { bridge: {} } }))).toBe(
      'NetworkingConfig',
    );
  });

  it('refuses other limits than the configured ones', () => {
    expect(host('Memory', 0)).toBe('HostConfig.Memory');
    expect(host('MemorySwap', -1)).toBe('HostConfig.MemorySwap');
    expect(host('NanoCpus', 16e9)).toBe('HostConfig.NanoCpus');
    expect(host('PidsLimit', -1)).toBe('HostConfig.PidsLimit');
    expect(host('Tmpfs', { '/work': 'rw,size=100g' })).toBe('HostConfig.Tmpfs');
    expect(host('Ulimits', [])).toBe('HostConfig.Ulimits');
    expect(host('OomKillDisable', true)).toBe('HostConfig.OomKillDisable');
  });

  it('refuses unknown fields and labels that are not the sandbox ones', () => {
    expect(host('CpuRealtimeRuntime', 1000)).toBe('HostConfig.CpuRealtimeRuntime');
    expect(changed((b) => (b.Healthcheck = { Test: ['CMD', 'x'] }))).toBe('Healthcheck');
    expect(changed((b) => (b.Labels = { 'integris.compile': '1', other: 'x' } as never))).toBe(
      'Labels',
    );
    expect(changed((b) => (b.Labels = {} as never))).toBe('Labels');
    expect(checkCreate('[]', policy)).toBe('body');
  });
});

describe('socket proxy: routes (step 15)', () => {
  it('lets through the calls of docker run, kill, inspect, ps and rm only', () => {
    expect(route('HEAD', '/_ping')).toEqual({ kind: 'ping' });
    expect(route('POST', '/v1.57/containers/create?name=integris-compile-abc')).toEqual({
      kind: 'create',
    });
    expect(
      route('POST', '/v1.57/containers/abc123/attach?stderr=1&stdin=1&stdout=1&stream=1'),
    ).toEqual({ kind: 'container', id: 'abc123', action: 'attach' });
    expect(route('POST', '/v1.57/containers/abc/wait?condition=next-exit')).toMatchObject({
      action: 'wait',
    });
    expect(route('DELETE', '/v1.57/containers/abc?force=1')).toMatchObject({ action: 'remove' });
    const filters = encodeURIComponent(JSON.stringify({ label: { 'integris.compile=1': true } }));
    expect(route('GET', `/v1.57/containers/json?all=1&filters=${filters}`)).toEqual({
      kind: 'list',
    });
  });

  it('refuses everything else', () => {
    expect(route('POST', '/containers/create?name=postgres')).toEqual({
      refused: 'container name',
    });
    expect(route('GET', '/containers/json?all=1')).toHaveProperty('refused');
    expect(route('POST', '/containers/abc/exec')).toHaveProperty('refused');
    expect(route('POST', '/images/create?fromImage=alpine')).toHaveProperty('refused');
    expect(route('POST', '/build')).toHaveProperty('refused');
    expect(route('POST', '/volumes/create')).toHaveProperty('refused');
    expect(route('GET', '/containers/abc/archive?path=/')).toHaveProperty('refused');
    expect(route('POST', '/containers/abc/update')).toHaveProperty('refused');
    expect(route('DELETE', '/containers/abc?link=1')).toHaveProperty('refused');
    expect(route('POST', '/containers/create?name=integris-compile-a&platform=x')).toEqual({
      refused: 'query parameter platform',
    });
  });

  it('acts only on sandboxes', () => {
    const inspect = {
      Name: '/integris-compile-abc',
      Config: { Image: 'integris/texlive:2026', Labels: { 'integris.compile': '1' } },
      HostConfig: { Runtime: 'runsc' },
    };
    expect(isSandbox(inspect, policy)).toBe(true);
    expect(isSandbox({ ...inspect, Name: '/integris-compile-worker-1' }, policy)).toBe(true);
    expect(isSandbox({ ...inspect, Name: '/sandbox-proxy' }, policy)).toBe(false);
    expect(isSandbox({ ...inspect, HostConfig: { Runtime: 'runc' } }, policy)).toBe(false);
    expect(isSandbox({ ...inspect, Config: { Image: 'x', Labels: {} } }, policy)).toBe(false);
  });
});
