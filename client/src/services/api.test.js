// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { getDefaultStore } from 'jotai';
import api from './api.js';
import { tokenAtom, userAtom } from '../atoms/index.js';

const store = getDefaultStore();
const rejectHandler = () => api.interceptors.response.handlers[0].rejected;

describe('api 401 interceptor', () => {
  beforeEach(() => {
    localStorage.clear();
    store.set(tokenAtom, 'token');
    store.set(userAtom, { email: 'a@b.c' });
  });

  it('clears storage and in-memory auth on a protected 401', async () => {
    localStorage.setItem('satoshi_jwt', 'token');
    localStorage.setItem('satoshi_user', '{"email":"a@b.c"}');

    await expect(
      rejectHandler()({ response: { status: 401 }, config: { url: '/backtests/history' } })
    ).rejects.toBeTruthy();

    expect(store.get(tokenAtom)).toBeNull();
    expect(store.get(userAtom)).toBeNull();
    expect(localStorage.getItem('satoshi_jwt')).toBeNull();
    expect(localStorage.getItem('satoshi_user')).toBeNull();
  });

  it('ignores 401s from login/register endpoints', async () => {
    localStorage.setItem('satoshi_jwt', 'token');

    await expect(
      rejectHandler()({ response: { status: 401 }, config: { url: '/auth/login' } })
    ).rejects.toBeTruthy();

    expect(store.get(tokenAtom)).toBe('token');
    expect(localStorage.getItem('satoshi_jwt')).toBe('token');
  });
});
