import axios from 'axios';
import { getDefaultStore } from 'jotai';
import { navigate } from 'wouter/use-browser-location';
import { tokenAtom, userAtom } from '../atoms/index.js';

const api = axios.create({
  baseURL: '/api',
});

const store = getDefaultStore();

api.interceptors.request.use((config) => {
  try {
    const token = localStorage.getItem('satoshi_jwt');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url = error?.config?.url || '';
    const isAuthEndpoint = url.includes('/auth/login') || url.includes('/auth/register');

    if (status === 401 && !isAuthEndpoint) {
      try {
        localStorage.removeItem('satoshi_jwt');
        localStorage.removeItem('satoshi_user');
      } catch {
        // Ignore storage access errors
      }
      store.set(tokenAtom, null);
      store.set(userAtom, null);

      const path = typeof window !== 'undefined' ? window.location.pathname : '';
      if (path !== '/login' && path !== '/register') {
        navigate('/login', { replace: true });
      }
    }
    return Promise.reject(error);
  }
);

export default api;
