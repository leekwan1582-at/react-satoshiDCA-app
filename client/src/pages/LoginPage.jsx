import { useState } from 'react';
import { useLocation } from 'wouter';
import { useAtom } from 'jotai';
import api from '../services/api.js';
import { getErrorMessage } from '../services/errorMessage.js';
import { tokenAtom, userAtom } from '../atoms/index.js';

function readSavedEmail() {
  try {
    return localStorage.getItem('satoshi_email') || '';
  } catch {
    return '';
  }
}

export default function LoginPage({ defaultMode = 'login' }) {
  const [isRegister, setIsRegister] = useState(defaultMode === 'register');
  const [email, setEmail] = useState(readSavedEmail);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [, setToken] = useAtom(tokenAtom);
  const [, setUser] = useAtom(userAtom);
  const [, setLocation] = useLocation();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = isRegister ? '/auth/register' : '/auth/login';
      const { data } = await api.post(endpoint, { email, password });

      try {
        localStorage.setItem('satoshi_jwt', data.token);
        localStorage.setItem('satoshi_user', JSON.stringify(data.user));
        localStorage.setItem('satoshi_email', data.user?.email || email);
      } catch {
        // Ignore storage errors
      }
      setToken(data.token);
      setUser(data.user);
      setLocation('/');
    } catch (err) {
      setError(getErrorMessage(err, 'Authentication failed.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card shadow-sm mx-auto mt-4" style={{ maxWidth: '420px' }}>
      <div className="card-header fw-semibold">
        <i className="bi bi-shield-lock me-2"></i>
        {isRegister ? 'Create SatoshiDCA Account' : 'Sign In to SatoshiDCA'}
      </div>
      <div className="card-body">
        {error && <div className="alert alert-danger py-2 small">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="mb-3">
            <label className="form-label small">Email</label>
            <input
              type="email"
              className="form-control"
              value={email}
              onChange={(e) => {
                const next = e.target.value;
                setEmail(next);
                try {
                  localStorage.setItem('satoshi_email', next);
                } catch {
                  // Ignore storage errors
                }
              }}
              required
            />
          </div>
          <div className="mb-3">
            <label className="form-label small">Password (min 6 chars)</label>
            <input
              type="password"
              minLength={6}
              className="form-control"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn btn-primary w-100" disabled={loading}>
            {loading ? 'Please wait...' : isRegister ? 'Register' : 'Login'}
          </button>
        </form>
      </div>
      <div className="card-footer text-center small">
        <button
          type="button"
          className="btn btn-link btn-sm text-decoration-none"
          onClick={() => setIsRegister((v) => !v)}
        >
          {isRegister ? 'Already have an account? Sign in' : 'Need an account? Register'}
        </button>
      </div>
    </div>
  );
}
