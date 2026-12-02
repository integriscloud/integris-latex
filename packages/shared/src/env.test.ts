import { describe, expect, it } from 'vitest';
import { apiEnvSchema, collabEnvSchema, parseEnv, seedEnvSchema, workerEnvSchema } from './env.js';

describe('parseEnv', () => {
  const worker = {
    REDIS_URL: 'redis://localhost:6379',
    MINIO_WORKER_ACCESS_KEY: 'integris-worker',
    MINIO_WORKER_SECRET_KEY: 'worker-secret',
  };

  it('returns typed values when the environment is valid', () => {
    const env = parseEnv(workerEnvSchema, worker);
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      REDIS_URL: 'redis://localhost:6379',
      SANDBOX_RUNTIME: 'runsc',
      COMPILE_MEMORY_MB: 2048,
      COMPILE_WORKDIR_MB: 1024,
    });
  });

  it('names invalid variables without leaking their values', () => {
    const invalid = { ...worker, REDIS_URL: 'not-a-url-secret' };
    expect(() => parseEnv(workerEnvSchema, invalid)).toThrow(/REDIS_URL/);
    expect(() => parseEnv(workerEnvSchema, invalid)).not.toThrow(/not-a-url/);
  });

  it('requires gVisor in production and memory above the in-memory directories', () => {
    expect(() =>
      parseEnv(workerEnvSchema, { ...worker, NODE_ENV: 'production', SANDBOX_RUNTIME: 'runc' }),
    ).toThrow(/SANDBOX_RUNTIME/);
    expect(() => parseEnv(workerEnvSchema, { ...worker, COMPILE_MEMORY_MB: '1024' })).toThrow(
      /COMPILE_MEMORY_MB/,
    );
  });

  it('requires TLS to Redis and a real MinIO secret in production', () => {
    let message = '';
    try {
      parseEnv(workerEnvSchema, {
        ...worker,
        NODE_ENV: 'production',
        MINIO_WORKER_SECRET_KEY: 'change-me-dev-minio-worker-secret',
      });
    } catch (error) {
      message = String(error);
    }
    expect(message).toContain('REDIS_URL');
    expect(message).toContain('MINIO_WORKER_SECRET_KEY');
    expect(message).toContain('MINIO_ENDPOINT');
  });

  it('accepts the production worker: TLS, ACL user worker (step 15)', () => {
    const production = {
      ...worker,
      NODE_ENV: 'production',
      MINIO_ENDPOINT: 'https://data.latex.internal:9000',
      MINIO_WORKER_SECRET_KEY: 'a-real-secret',
    };
    expect(() =>
      parseEnv(workerEnvSchema, {
        ...production,
        REDIS_URL: 'rediss://worker:secret@data.latex.internal:6379',
      }),
    ).not.toThrow();
    expect(() =>
      parseEnv(workerEnvSchema, {
        ...production,
        REDIS_URL: 'rediss://api:secret@data.latex.internal:6379',
      }),
    ).toThrow(/REDIS_URL/);
  });
});

describe('seedEnvSchema', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/db',
    MINIO_ROOT_USER: 'user',
    MINIO_ROOT_PASSWORD: 'password',
  };

  it('defaults to the local MinIO', () => {
    expect(parseEnv(seedEnvSchema, base).MINIO_ENDPOINT).toBe('http://127.0.0.1:9000');
  });

  it('refuses plain HTTP outside localhost', () => {
    expect(() =>
      parseEnv(seedEnvSchema, { ...base, MINIO_ENDPOINT: 'http://102.204.24.221:9000' }),
    ).toThrow(/MINIO_ENDPOINT/);
    expect(
      parseEnv(seedEnvSchema, { ...base, MINIO_ENDPOINT: 'https://minio.internal:9000' })
        .MINIO_ENDPOINT,
    ).toBe('https://minio.internal:9000');
  });
});

describe('apiEnvSchema', () => {
  const base = {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/db',
    REDIS_URL: 'redis://127.0.0.1:6379',
    AUTH_SECRET: 'a'.repeat(32),
    ALTCHA_HMAC_KEY: 'b'.repeat(32),
    MINIO_API_ACCESS_KEY: 'api',
    MINIO_API_SECRET_KEY: 'c'.repeat(32),
    COLLAB_INTERNAL_SECRET: 'd'.repeat(32),
    LIGDICASH_API_KEY: 'test-key',
    LIGDICASH_AUTH_TOKEN: 'test-token',
    LIGDICASH_API_URL: 'https://app.ligdicash.com',
  };

  it('accepts empty legal mentions in development and defaults the VAT rate to 0', () => {
    const env = parseEnv(apiEnvSchema, {
      ...base,
      BILLING_COMPANY_NAME: '',
      BILLING_RCCM: '',
      BILLING_IFU: '',
      BILLING_ADDRESS: '',
      BILLING_SUPPORT_EMAIL: '',
    });
    expect(env.BILLING_RCCM).toBeUndefined();
    expect(env.BILLING_COMPANY_NAME).toBeUndefined();
    expect(env.VAT_RATE_PERCENT).toBe(0);
    expect(parseEnv(apiEnvSchema, { ...base, VAT_RATE_PERCENT: '18' }).VAT_RATE_PERCENT).toBe(18);
    expect(() => parseEnv(apiEnvSchema, { ...base, VAT_RATE_PERCENT: '-1' })).toThrow(
      /VAT_RATE_PERCENT/,
    );
  });

  it('applies the V1 anti-abuse defaults', () => {
    const env = parseEnv(apiEnvSchema, base);
    expect(env.OTP_LENGTH).toBe(6);
    expect(env.SEND_LIMIT_PER_ID_15MIN).toBe(3);
    expect(env.AUTH_CAPTCHA_AFTER_FAILURES).toBe(3);
    expect(env.AUTH_ALLOWED_DIAL_CODES[0]).toBe('226');
  });

  it('applies the ZIP import limits decided for V1', () => {
    const env = parseEnv(apiEnvSchema, base);
    expect(env.ZIP_MAX_ARCHIVE_BYTES).toBe(50 * 1024 * 1024);
    expect(env.ZIP_MAX_TOTAL_BYTES).toBe(200 * 1024 * 1024);
    expect(env.ZIP_MAX_FILES).toBe(2000);
    expect(env.ZIP_MAX_RATIO).toBe(100);
  });

  it('requires the MinIO access key of the API', () => {
    expect(() => parseEnv(apiEnvSchema, { ...base, MINIO_API_SECRET_KEY: undefined })).toThrow(
      /MINIO_API_SECRET_KEY/,
    );
  });

  it('parses list and number overrides', () => {
    const env = parseEnv(apiEnvSchema, {
      ...base,
      AUTH_ALLOWED_DIAL_CODES: '225, 226',
      OTP_TTL_SECONDS: '300',
    });
    expect(env.AUTH_ALLOWED_DIAL_CODES).toEqual(['225', '226']);
    expect(env.OTP_TTL_SECONDS).toBe(300);
  });

  it('requires NODE_ENV', () => {
    expect(() => parseEnv(apiEnvSchema, { ...base, NODE_ENV: undefined })).toThrow(/NODE_ENV/);
  });

  it('refuses development fakes and placeholders in production', () => {
    let message = '';
    try {
      parseEnv(apiEnvSchema, {
        ...base,
        NODE_ENV: 'production',
        AUTH_SECRET: 'change-me-dev-auth-secret-at-least-32-characters',
        MINIO_API_SECRET_KEY: 'change-me-dev-minio-api',
        COLLAB_INTERNAL_SECRET: 'change-me-dev-collab-internal-secret-0123456789',
        PAYMENT_PROVIDER: 'simulated',
        LIGDICASH_API_URL: 'http://127.0.0.1:4999',
      });
    } catch (error) {
      message = String(error);
    }
    for (const name of [
      'SMS_PROVIDER',
      'WEB_ORIGINS',
      'PUBLIC_WEB_URL',
      'AUTH_SECRET',
      'MINIO_API_SECRET_KEY',
      'COLLAB_INTERNAL_SECRET',
      'REDIS_URL',
      'FILES_PUBLIC_URL',
      'PAYMENT_PROVIDER',
      'LIGDICASH_API_URL',
      'BILLING_SUPPORT_EMAIL',
      'BILLING_COMPANY_NAME',
      'BILLING_ADDRESS',
    ]) {
      expect(message).toContain(name);
    }
    // Shown on the invoices and the legal pages only when set (decision of 2 December 2026).
    expect(message).not.toContain('BILLING_RCCM');
    expect(message).not.toContain('BILLING_IFU');
  });

  it('needs the SMTP and sms.ligdicash.io settings in production only (step 14)', () => {
    const issues = (env: Record<string, string | undefined>) => {
      try {
        parseEnv(apiEnvSchema, env);
        return '';
      } catch (error) {
        return String(error);
      }
    };
    const settings = ['SMTP_HOST', 'SMTP_FROM', 'LIGDICASH_SMS_API_KEY', 'LIGDICASH_SMS_TOKEN'];
    // Development: optional, the log providers stand in for them.
    expect(() => parseEnv(apiEnvSchema, base)).not.toThrow();
    const production = {
      ...base,
      NODE_ENV: 'production',
      SMS_PROVIDER: 'ligdicash',
      MAIL_PROVIDER: 'smtp',
    };
    const missing = issues(production);
    for (const name of settings) expect(missing).toContain(name);
    // As on the platform of Integris Cloud: no SMS user, an address and a sender name.
    expect(missing).not.toContain('LIGDICASH_SMS_USER');
    const filled = issues({
      ...production,
      SMTP_HOST: 'smtp.integriscloud.com',
      SMTP_FROM: 'no-reply@integriscloud.com',
      SMTP_FROM_NAME: 'Integris LaTeX',
      LIGDICASH_SMS_API_KEY: 'key',
      LIGDICASH_SMS_TOKEN: 'token',
    });
    for (const name of settings) expect(filled).not.toContain(name);
  });

  it('takes an optional name for the certificate of an SMTP server given by its address', () => {
    expect(
      parseEnv(apiEnvSchema, { ...base, SMTP_TLS_SERVERNAME: '' }).SMTP_TLS_SERVERNAME,
    ).toBeUndefined();
    expect(
      parseEnv(apiEnvSchema, { ...base, SMTP_TLS_SERVERNAME: 'mail.integriscloud.com' })
        .SMTP_TLS_SERVERNAME,
    ).toBe('mail.integriscloud.com');
    expect(() => parseEnv(apiEnvSchema, { ...base, SMTP_TLS_SERVERNAME: 'bad name' })).toThrow(
      /SMTP_TLS_SERVERNAME/,
    );
  });

  it('needs TLS to PostgreSQL, Redis and MinIO with the ACL user api in production (step 15)', () => {
    const production = {
      ...base,
      NODE_ENV: 'production',
      PUBLIC_WEB_URL: 'https://latex.integriscloud.com',
      WEB_ORIGINS: 'https://latex.integriscloud.com',
      FILES_PUBLIC_URL: 'https://latex-files.integriscloud.com',
    };
    const issues = (env: Record<string, string | undefined>) => {
      try {
        parseEnv(apiEnvSchema, env);
        return '';
      } catch (error) {
        return String(error);
      }
    };
    const plain = issues(production);
    for (const name of ['DATABASE_URL', 'REDIS_URL', 'MINIO_ENDPOINT']) {
      expect(plain).toContain(name);
    }
    const secured = issues({
      ...production,
      DATABASE_URL: 'postgresql://app:p@data.latex.internal:5432/db?sslmode=verify-full',
      REDIS_URL: 'rediss://api:secret@data.latex.internal:6379',
      MINIO_ENDPOINT: 'https://data.latex.internal:9000',
    });
    for (const name of ['DATABASE_URL', 'REDIS_URL', 'MINIO_ENDPOINT']) {
      expect(secured).not.toContain(name);
    }
    expect(
      issues({ ...production, REDIS_URL: 'rediss://worker:secret@data.latex.internal:6379' }),
    ).toContain('REDIS_URL');
  });

  it('serves files from a sibling domain, never from the app or one of its subdomains', () => {
    const production = {
      ...base,
      NODE_ENV: 'production',
      SMS_PROVIDER: undefined,
      PUBLIC_WEB_URL: 'https://latex.integriscloud.com',
      WEB_ORIGINS: 'https://latex.integriscloud.com',
    };
    const files = (url: string) => () =>
      parseEnv(apiEnvSchema, { ...production, FILES_PUBLIC_URL: url });
    // The production check also refuses the log SMS provider: only FILES_PUBLIC_URL matters here.
    expect(files('https://latex.integriscloud.com')).toThrow(/FILES_PUBLIC_URL/);
    expect(files('https://files.latex.integriscloud.com')).toThrow(/FILES_PUBLIC_URL/);
    expect(files('https://latex-files.integriscloud.com')).not.toThrow(/FILES_PUBLIC_URL/);
  });
});

describe('collabEnvSchema', () => {
  const base = {
    NODE_ENV: 'development',
    COLLAB_REDIS_URL: 'redis://collab:secret@127.0.0.1:6379',
    COLLAB_INTERNAL_SECRET: 'd'.repeat(32),
  };

  it('reads the events with its own Redis user', () => {
    const env = parseEnv(collabEnvSchema, base);
    expect(env.COLLAB_REDIS_URL).toBe(base.COLLAB_REDIS_URL);
    expect(() => parseEnv(collabEnvSchema, { ...base, COLLAB_REDIS_URL: undefined })).toThrow(
      /COLLAB_REDIS_URL/,
    );
  });

  it('requires TLS and the ACL user collab in production', () => {
    const production = {
      ...base,
      NODE_ENV: 'production',
      WEB_ORIGINS: 'https://latex.integriscloud.com',
      COLLAB_INTERNAL_SECRET: 'e'.repeat(48),
    };
    expect(() =>
      parseEnv(collabEnvSchema, {
        ...production,
        COLLAB_REDIS_URL: 'rediss://collab:secret@redis.internal:6379',
      }),
    ).not.toThrow();
    expect(() => parseEnv(collabEnvSchema, production)).toThrow(/COLLAB_REDIS_URL/);
    expect(() =>
      parseEnv(collabEnvSchema, {
        ...production,
        COLLAB_REDIS_URL: 'rediss://api:secret@redis.internal:6379',
      }),
    ).toThrow(/COLLAB_REDIS_URL/);
  });
});
