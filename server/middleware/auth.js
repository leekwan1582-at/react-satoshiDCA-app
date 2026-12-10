import jwt from 'jsonwebtoken';
import { loadEnv, getJwtSecret } from '../config/env.js';

loadEnv();

export function authenticateWithJWT(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Authorization Bearer token required.' });
  }

  try {
    const payload = jwt.verify(token, getJwtSecret());
    req.userId = payload.userId;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
}

export function optionalJWT(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (!scheme && !token) {
    req.userId = null;
    return next();
  }

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Malformed Authorization header.' });
  }

  try {
    const payload = jwt.verify(token, getJwtSecret());
    req.userId = payload.userId;
    return next();
  } catch {
    // A presented-but-invalid token must fail loudly, not silently downgrade
    // to anonymous (which would drop persistence without any client signal).
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
}
