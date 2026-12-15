import { describe, expect, it } from 'vitest';
import { toClientError } from './api-client';

describe('toClientError', () => {
  it('keeps a known code and its waiting time', () => {
    expect(toClientError({ code: 'rate_limited', retryAfter: 30 })).toEqual({
      code: 'rate_limited',
      retryAfter: 30,
    });
    expect(toClientError({ code: 'invalid_phone' })).toEqual({ code: 'invalid_phone' });
  });

  it('answers "unknown" to anything else, as the schema of the API errors', () => {
    expect(toClientError(null)).toEqual({ code: 'unknown' });
    expect(toClientError('rate_limited')).toEqual({ code: 'unknown' });
    expect(toClientError({ code: 'not_a_code' })).toEqual({ code: 'unknown' });
    expect(toClientError({ code: 'rate_limited', retryAfter: -1 })).toEqual({ code: 'unknown' });
    expect(toClientError({ code: 'rate_limited', retryAfter: 1.5 })).toEqual({ code: 'unknown' });
    expect(toClientError({ code: 'rate_limited', retryAfter: '3' })).toEqual({ code: 'unknown' });
  });
});
