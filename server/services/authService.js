import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { loadEnv } from '../config/env.js';
import * as userRepo from '../data/userRepo.js';

loadEnv();

const SALT_ROUNDS = 10;

function getJwtSecret() {
  return process.env.JWT_SECRET || 'dev_satoshidca_secret_change_me';
}

function signToken(userId) {
  return jwt.sign({ userId }, getJwtSecret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
}

export async function register({ email, password }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    const err = new Error('Valid email is required.');
    err.status = 400;
    throw err;
  }
  if (typeof password !== 'string' || password.length < 6) {
    const err = new Error('Password must be at least 6 characters.');
    err.status = 400;
    throw err;
  }

  const existing = await userRepo.findUserByEmail(normalizedEmail);
  if (existing) {
    const err = new Error('An account with this email already exists.');
    err.status = 409;
    throw err;
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const user = await userRepo.createUser(normalizedEmail, passwordHash);
  const token = signToken(user.id);
  return { token, user };
}

export async function login({ email, password }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const userRow = await userRepo.findUserByEmail(normalizedEmail);

  if (!userRow) {
    const err = new Error('Invalid email or password.');
    err.status = 401;
    throw err;
  }

  const ok = await bcrypt.compare(String(password || ''), userRow.passwordHash);
  if (!ok) {
    const err = new Error('Invalid email or password.');
    err.status = 401;
    throw err;
  }

  const token = signToken(userRow.id);
  return {
    token,
    user: {
      id: userRow.id,
      email: userRow.email,
      createdAt: userRow.createdAt,
    },
  };
}

export async function getCurrentUser(userId) {
  const user = await userRepo.findUserById(userId);
  if (!user) {
    const err = new Error('User not found.');
    err.status = 404;
    throw err;
  }
  return user;
}
