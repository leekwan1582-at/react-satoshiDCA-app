import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
});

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
    if (status === 401 && !url.includes('/auth/login') && !url.includes('/auth/register')) {
      try {
        localStorage.removeItem('satoshi_jwt');
        localStorage.removeItem('satoshi_user');
      } catch {
        // Ignore storage access errors
      }
    }
    return Promise.reject(error);
  }
);

export default api;
