# RAGShield Backend (Phase 2)

Node.js, Express.js, and MongoDB application backend for **RAGShield — Secure RAG and Adversarial Evaluation Platform**.

## Folder Structure

```text
backend/
├── src/
│   ├── config/
│   │   ├── env.js             # Zod startup environment validation
│   │   └── db.js              # Mongoose connection helper
│   ├── models/
│   │   ├── User.js
│   │   ├── Document.js
│   │   ├── Conversation.js
│   │   ├── Message.js
│   │   ├── SecurityEvent.js
│   │   ├── EvaluationRun.js
│   │   ├── EvaluationResult.js
│   │   └── RevokedToken.js    # Server-side JWT revocation (TTL index)
│   ├── controllers/
│   │   ├── authController.js
│   │   └── adminController.js
│   ├── routes/
│   │   ├── healthRoutes.js
│   │   ├── authRoutes.js
│   │   └── adminRoutes.js
│   ├── middleware/
│   │   ├── authMiddleware.js
│   │   ├── roleMiddleware.js
│   │   ├── csrfMiddleware.js
│   │   ├── validateMiddleware.js
│   │   ├── rateLimitMiddleware.js
│   │   └── errorMiddleware.js
│   ├── services/
│   │   ├── tokenService.js
│   │   └── securityEventService.js
│   ├── utils/
│   │   ├── appError.js
│   │   ├── logger.js
│   │   └── schemas.js
│   ├── scripts/
│   │   └── createAdmin.js     # One-time local admin bootstrap script
│   ├── app.js
│   └── server.js
├── tests/
│   └── auth.test.js           # Vitest + Supertest functional & security tests
├── .env.example
├── package.json
└── vitest.config.js
```

## Implemented API Endpoints

| Method | Path | Auth | CSRF | Description |
|--------|------|------|------|-------------|
| `GET` | `/api/health` | Public | No | Service & MongoDB status |
| `POST` | `/api/auth/register` | Public | No | Register ordinary user (`user` / `general` only) |
| `POST` | `/api/auth/login` | Public | No | Login; sets HttpOnly JWT cookie + CSRF cookie |
| `POST` | `/api/auth/logout` | Required | Required | Revokes JWT server-side & clears cookies |
| `GET` | `/api/auth/me` | Required | No | Returns live user profile & refreshes CSRF token |
| `GET` | `/api/admin/users` | Admin | No | Lists all users (no password hashes) |
| `PATCH` | `/api/admin/users/:id` | Admin | Required | Updates allowed fields (`name`, `role`, `department`, `isActive`) |

## Quick Start

1. Copy `.env.example` to `.env`:
   ```powershell
   cd backend
   Copy-Item .env.example .env
   ```
2. Set a strong `JWT_SECRET` (at least 32 characters):
   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
3. Configure `MONGODB_URI` (see `../docs/mongodb-setup.md`).
4. Install dependencies:
   ```powershell
   npm install
   ```
5. Create the initial administrator (optional, using `ADMIN_*` vars in `.env`):
   ```powershell
   npm run seed:admin
   ```
6. Start the backend server:
   ```powershell
   npm run dev
   ```
7. Run tests:
   ```powershell
   npm test
   ```
