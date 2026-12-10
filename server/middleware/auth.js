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

export function optionalJWT(req, _res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme === 'Bearer' && token) {
    try {
      const payload = jwt.verify(token, getJwtSecret());
      req.userId = payload.userId;
    } catch {
      req.userId = null;
    }
  } else {
    req.userId = null;
  }
  return next();
}
