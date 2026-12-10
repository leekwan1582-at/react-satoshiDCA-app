# Authentication Implementation Plan (`bcryptjs` + Stateless JWT)

> **Security Note on "bcrypt decrypt":**  
> `bcrypt` is a **one-way salted adaptive hashing function**, not reversible encryption—passwords are **never decrypted**.  
> - **Registration:** Hash the plaintext password with `bcrypt.hash(password, 10)` and store only `password_hash` in MariaDB.  
> - **Login:** Verify the submitted plaintext password against the stored hash using constant-time `bcrypt.compare(password, userRow.passwordHash)`.

---

## 1. Architecture & 3-Tier Flow

```text
Client (LoginPage / Axios)
   │  Authorization: Bearer <satoshi_jwt>
   ▼
Express Router (server/routes/auth.js)
   ├── POST /api/auth/register  ──► authService.register()  ──► userRepo.createUser()
   ├── POST /api/auth/login     ──► authService.login()     ──► userRepo.findUserByEmail()
   └── GET  /api/auth/me        ──► authenticateWithJWT     ──► authService.getCurrentUser()
```

### Existing Modules in Repository
| Layer | File | Responsibilities |
|---|---|---|
| **Data ("The Vault")** | `server/data/userRepo.js` | `findUserByEmail(email)` (includes `passwordHash` for login), `findUserById(id)` (omits `password_hash`), `createUser(email, passwordHash)` inside a SQL transaction (`beginTransaction` → `commit` / `rollback`). |
| **Service ("The Brain")** | `server/services/authService.js` | Email normalization, password length validation (`>= 6`), `bcryptjs` hashing (`SALT_ROUNDS = 10`), `bcrypt.compare` verification, `jsonwebtoken` signing (`{ userId }`, `expiresIn: JWT_EXPIRES_IN || '7d'`), DTO sanitization. |
| **Middleware** | `server/middleware/auth.js` | `authenticateWithJWT` (requires `Authorization: Bearer <token>`, attaches `req.userId`, returns `401` on missing/invalid/expired token) and `optionalJWT` (attaches `req.userId` if valid, `null` otherwise). |
| **Routes ("The Triage Desk")** | `server/routes/auth.js` | Thin controllers unwrapping `req.body` and delegating to `authService`. |
| **Client** | `client/src/services/api.js`, `client/src/pages/LoginPage.jsx`, `client/src/atoms/index.js` | Axios request interceptor injects `Bearer` token from `localStorage` (`satoshi_jwt`); `LoginPage` handles both `/login` and `/register`. |

---

## 2. Step-by-Step Endpoint & Middleware Contracts

### A. Register (`POST /api/auth/register`)
1. Normalize `email` (`trim().toLowerCase()`) and validate format + password length (`>= 6`).
2. Check `userRepo.findUserByEmail(email)` → return `409 Conflict` if already registered.
3. Hash password with `await bcrypt.hash(password, 10)`.
4. Insert user inside a MariaDB transaction (`userRepo.createUser`) and return sanitized `{ id, email, createdAt }` (never `password_hash`).
5. Mint JWT `{ userId }` signed with `process.env.JWT_SECRET` and return `201 Created` with `{ token, user }`.

### B. Login (`POST /api/auth/login`)
1. Look up user via `userRepo.findUserByEmail(email)`.
2. If not found, return `401 Unauthorized` (`"Invalid email or password."`).
3. Compare `await bcrypt.compare(password, userRow.passwordHash)`.
4. If `false`, return the same generic `401 Unauthorized` (prevents user enumeration).
5. Mint JWT `{ userId }` and return `200 OK` with `{ token, user }` (stripping `passwordHash`).

### C. JWT Authentication Middleware (`server/middleware/auth.js`)
- **`authenticateWithJWT` (Protected Routes: `/api/auth/me`, `/api/backtests/history`, `GET/DELETE /api/backtests/:id`):**
  1. Parse `Authorization: Bearer <token>`.
  2. Reject missing/malformed headers with `401`.
  3. Verify signature & expiration with `jwt.verify(token, secret)`.
  4. Bind `req.userId = payload.userId` so downstream queries scope strictly to `WHERE user_id = ?` (preventing IDOR).
- **`optionalJWT` (Hybrid Routes: `POST /api/backtests/run`, `POST /api/chat`):**
  - Allows unauthenticated exploration while persisting runs/chats whenever a valid token is present.

---

## 3. Recommended Hardening & Next Steps

1. **Production Secret Guard:** Throw an explicit startup error if `NODE_ENV === 'production'` and `JWT_SECRET` is unset or uses the dev fallback.
2. **Client `401` Expiry Interceptor (`client/src/services/api.js`):** Add an Axios response interceptor that clears `satoshi_jwt` / `satoshi_user` and redirects to `/login` when a protected endpoint returns `401`.
3. **Automated Auth & Middleware Tests (`server/tests/auth.test.js`):**
   - Verify `bcrypt.hash` + `bcrypt.compare` round-trip and mismatch rejection.
   - Verify `authenticateWithJWT` returns `401` on missing header, invalid signature, and expired token, and sets `req.userId` on a valid token.
   - Verify `optionalJWT` sets `req.userId = null` without failing on anonymous requests.
4. **Brute-Force Protection (Optional):** Add rate limiting (e.g. `express-rate-limit`) on `POST /api/auth/login` and `POST /api/auth/register`.
