import { describe, it, expect } from 'vitest';
import { getErrorMessage } from './errorMessage.js';

describe('getErrorMessage', () => {
  it('prefers the server-provided error message', () => {
    const err = { response: { status: 400, data: { error: 'amount must be a non-negative number.' } } };
    expect(getErrorMessage(err, 'fallback')).toBe('amount must be a non-negative number.');
  });

  it('reports 5xx without a body as a server error', () => {
    const err = { response: { status: 503, data: {} } };
    expect(getErrorMessage(err, 'fallback')).toMatch(/server hit an error/i);
  });

  it('distinguishes timeouts', () => {
    const err = { code: 'ECONNABORTED' };
    expect(getErrorMessage(err, 'fallback')).toMatch(/timed out/i);
  });

  it('distinguishes network / unreachable failures', () => {
    expect(getErrorMessage({ code: 'ERR_NETWORK' }, 'fallback')).toMatch(/unreachable/i);
    expect(getErrorMessage({ request: {}, message: 'Network Error' }, 'fallback')).toMatch(
      /unreachable/i
    );
  });

  it('falls back for unknown errors', () => {
    expect(getErrorMessage(new Error('boom'), 'Custom fallback')).toBe('Custom fallback');
    expect(getErrorMessage(undefined)).toBe('Something went wrong.');
  });
});
