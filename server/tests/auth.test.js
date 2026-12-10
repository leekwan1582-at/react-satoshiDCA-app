import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../config/env.js';
import { authenticateWithJWT, optionalJWT } from '../middleware/auth.js';

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('bcrypt hashes and verifies passwords without decryption', async () => {
  const hash = await bcrypt.hash('Satoshi2026!', 10);
  assert.notEqual(hash, 'Satoshi2026!');
  assert.equal(await bcrypt.compare('Satoshi2026!', hash), true);
  assert.equal(await bcrypt.compare('WrongPassword', hash), false);
});

test('authenticateWithJWT rejects missing, invalid, and expired tokens', () => {
  const missingRes = createMockRes();
  let nextCalled = false;
  authenticateWithJWT({ headers: {} }, missingRes, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(missingRes.statusCode, 401);

  const invalidRes = createMockRes();
  authenticateWithJWT(
    { headers: { authorization: 'Bearer invalid.jwt.token' } },
    invalidRes,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, false);
  assert.equal(invalidRes.statusCode, 401);

  const expiredToken = jwt.sign({ userId: 42 }, getJwtSecret(), { expiresIn: -10 });
  const expiredRes = createMockRes();
  authenticateWithJWT(
    { headers: { authorization: `Bearer ${expiredToken}` } },
    expiredRes,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, false);
  assert.equal(expiredRes.statusCode, 401);
});

test('authenticateWithJWT attaches req.userId for valid Bearer token', () => {
  const token = jwt.sign({ userId: 7 }, getJwtSecret(), { expiresIn: '1h' });
  const req = { headers: { authorization: `Bearer ${token}` } };
  const res = createMockRes();
  let nextCalled = false;

  authenticateWithJWT(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(req.userId, 7);
});

test('optionalJWT allows anonymous requests and decodes valid tokens', () => {
  const anonReq = { headers: {} };
  let anonNext = false;
  optionalJWT(anonReq, createMockRes(), () => {
    anonNext = true;
  });
  assert.equal(anonNext, true);
  assert.equal(anonReq.userId, null);

  const token = jwt.sign({ userId: 99 }, getJwtSecret(), { expiresIn: '1h' });
  const authReq = { headers: { authorization: `Bearer ${token}` } };
  let authNext = false;
  optionalJWT(authReq, createMockRes(), () => {
    authNext = true;
  });
  assert.equal(authNext, true);
  assert.equal(authReq.userId, 99);
});

test('getJwtSecret rejects the example placeholder and empty secret in production', () => {
  const prevEnv = process.env.NODE_ENV;
  const prevSecret = process.env.JWT_SECRET;

  process.env.NODE_ENV = 'production';

  process.env.JWT_SECRET = 'replace_with_a_long_random_secret_string';
  assert.throws(() => getJwtSecret(), /JWT_SECRET must be set/);

  process.env.JWT_SECRET = '';
  assert.throws(() => getJwtSecret(), /JWT_SECRET must be set/);

  if (prevEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = prevEnv;
  if (prevSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = prevSecret;
});

test('optionalJWT rejects a presented but invalid or expired token with 401', () => {
  const invalidRes = createMockRes();
  let invalidNext = false;
  optionalJWT(
    { headers: { authorization: 'Bearer invalid.jwt.token' } },
    invalidRes,
    () => {
      invalidNext = true;
    }
  );
  assert.equal(invalidNext, false);
  assert.equal(invalidRes.statusCode, 401);

  const expiredToken = jwt.sign({ userId: 5 }, getJwtSecret(), { expiresIn: -10 });
  const expiredRes = createMockRes();
  let expiredNext = false;
  optionalJWT(
    { headers: { authorization: `Bearer ${expiredToken}` } },
    expiredRes,
    () => {
      expiredNext = true;
    }
  );
  assert.equal(expiredNext, false);
  assert.equal(expiredRes.statusCode, 401);
});

test('getJwtSecret enforces non-default secret in production', () => {
  const prevEnv = process.env.NODE_ENV;
  const prevSecret = process.env.JWT_SECRET;

  process.env.NODE_ENV = 'production';
  process.env.JWT_SECRET = 'dev_satoshidca_secret_change_me';
  assert.throws(() => getJwtSecret(), /JWT_SECRET must be set/);

  process.env.JWT_SECRET = 'a_very_strong_production_secret_12345';
  assert.equal(getJwtSecret(), 'a_very_strong_production_secret_12345');

  if (prevEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = prevEnv;
  if (prevSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = prevSecret;
});
