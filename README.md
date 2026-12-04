# BookLoop API

REST API for **BookLoop**, a book-sharing application built for the **Software Engineering course at ESILV**. Users can register, list books, discover available books, request loans, and manage lending and returns.

**Repository:** https://github.com/Ertyswarp/bookloop-api  
**Frontend:** https://github.com/Ertyswarp/bookloop-app

## Features

- Registration and login with bcrypt; short-lived JWT access tokens (15 min) with refresh-token rotation (7 days); roles `USER` and `ADMIN` (RBAC).
- Personal catalog: add, edit (`PUT`/`PATCH`), hide, and delete books.
- Search by title, author, genre and city (proximity), showing each owner's reliability rating.
- Loan lifecycle: request (with message), accept/reject, cancel, handover with due date, two-party return confirmation.
- Email notifications on every loan status change and automatic reminders before the due date (hourly job).
- Mutual reviews after return; average reliability rating and public user profile.
- Reports (user, book, disputed loan) and an admin API: moderate reports, suspend/reactivate accounts, audit log.
- GDPR: data export and account deletion (soft delete with anonymisation, refused while a loan is active).
- Audit log of sensitive actions (account creation/deletion/suspension, reports).
- Atomic, conditional MongoDB updates for competing loan acceptances (HTTP 409 for the loser).
- Secure coding: helmet security headers, request logging (morgan), rate limiting (express-rate-limit), NoSQL-injection sanitizing, Zod validation.
- MVC structure (Mongoose models, controllers, minimal routes); unit, integration and end-to-end tests with a coverage quality gate.

## Technology stack

- Node.js 24, Express 5, TypeScript, **ES modules** (`"type": "module"`, imports with the `.js` extension)
- MongoDB (Atlas in production, Docker locally) and Mongoose 9
- Third-party middleware: `cors`, `helmet`, `morgan`, `express-rate-limit`
- Zod for request validation; JWT (`jsonwebtoken`) and bcrypt for authentication
- Vitest, Supertest and `@vitest/coverage-v8`; ESLint; nodemon in development
- Docker / Docker Compose; GitHub Actions (CI and release to GHCR)

## Prerequisites

Git, Node.js 24 and npm, and Docker Desktop (or Docker Engine with Compose). Commands below use PowerShell on Windows. If PowerShell blocks `npm` or `npx`, run `npm.cmd` and `npx.cmd` instead.

## Setup with MongoDB Atlas (Lab 7)

1. Create a free account on https://www.mongodb.com/atlas, then **Build a cluster** → **Free** → name it (e.g. `bookloop`) → an **EU** region → **Create**.
2. **Security Quickstart**: create a database user (role *Read and write to any database*) and add your IP address under **Network Access** (or `0.0.0.0/0` for a class demo only).
3. **Database → Connect → Drivers → Node.js**: copy the URI and replace `<db_password>`.
4. Create `.env` from the example and paste the URI, with the database name before the `?`:

```powershell
Copy-Item .env.example .env
```

```dotenv
MONGODB_URI=mongodb+srv://<user>:<db_password>@<cluster>.mongodb.net/bookloop?retryWrites=true&w=majority
JWT_SECRET=<64 hex characters: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))">
JWT_REFRESH_SECRET=<another, different 64-hex-character secret>
```

5. Start the API. The terminal must show:

```powershell
npm.cmd ci
npm.cmd run seed
npm.cmd run dev
```

```text
Connected to MongoDB: bookloop
API running at http://localhost:3000
```

### Inspect the database with mongosh

Install the shell from https://www.mongodb.com/try/download/shell, then:

```powershell
mongosh "<your full connection URI>"
```

```javascript
show dbs
use bookloop
show collections            // users, books, loans, reviews, reports, audit_logs
db.books.find().pretty()
db.books.countDocuments()
db.loans.getIndexes()       // includes the partial unique index on active loans
```

## Local development without Atlas

A MongoDB container replaces Atlas on your machine:

```powershell
docker compose up -d mongo
npm.cmd ci
npm.cmd run seed
npm.cmd run dev
```

With `MONGODB_URI=mongodb://localhost:27017/bookloop` in `.env` (the older name `MONGO_URI` is still accepted). `npm run dev` uses **nodemon**: the server restarts on every change in `src/`. To run the API in Docker too: `docker compose up -d --build` (it uses `MONGODB_URI` from `.env` when set, otherwise the `mongo` container).

```powershell
Invoke-RestMethod http://localhost:3000/api
Invoke-RestMethod http://localhost:3000/api/health/db
```

## API endpoints

**Authentication:** Private endpoints require `Authorization: Bearer <JWT>`. A ready-to-import Postman collection is in [`postman/BookLoop.postman_collection.json`](postman/BookLoop.postman_collection.json).

| Method | Endpoint | Purpose | Auth |
|---|---|---|---|
| GET | `/api` | Welcome message (used by the frontend) | No |
| GET | `/api/health` | API health | No |
| GET | `/api/health/db` | Database health | No |
| POST | `/api/auth/register` | Register | No |
| POST | `/api/auth/login` | Access token (15 min) + refresh token (7 days) | No |
| POST | `/api/auth/refresh` | Rotate: refresh token → new token pair | No |
| POST | `/api/auth/logout` | Revoke the session's refresh token | No |
| GET | `/api/auth/me` | Current user | Yes |
| GET | `/api/books?query=&genre=&location=` | Search available books | No |
| GET | `/api/books/filters` | Available genres and cities | No |
| GET | `/api/books/:id` | Book details | No |
| GET | `/api/books/mine` | Current user's books | Yes |
| POST | `/api/books` | Add a book | Yes |
| PUT / PATCH | `/api/books/:id` | Edit an owned book | Yes |
| DELETE | `/api/books/:id` | Delete an eligible owned book | Yes |
| POST | `/api/loans` | Request a loan | Yes |
| GET | `/api/loans/mine` | Loan history (borrowed and lent) | Yes |
| PATCH | `/api/loans/:id/accept` | Accept a request (owner) | Yes |
| PATCH | `/api/loans/:id/reject` | Reject a request (owner) | Yes |
| PATCH | `/api/loans/:id/cancel` | Cancel a request (borrower) | Yes |
| PATCH | `/api/loans/:id/start` | Confirm handover and set due date (owner) | Yes |
| PATCH | `/api/loans/:id/return` | Confirm return (each party) | Yes |
| GET | `/api/loans/:id/contact` | Contact of the other party | Yes |
| POST | `/api/reviews` | Review the other party after return | Yes |
| GET | `/api/reviews/mine` | Reviews written | Yes |
| GET | `/api/users/:id` | Public profile and rating | No |
| GET / PATCH | `/api/profile/me` | Own profile | Yes |
| GET | `/api/profile/me/export` | GDPR data export | Yes |
| DELETE | `/api/profile/me` | GDPR account deletion | Yes |
| POST | `/api/reports` | Report a user, book or loan | Yes |
| GET | `/api/reports/mine` | Reports filed | Yes |
| GET | `/api/admin/reports?status=` | List reports | Admin |
| PATCH | `/api/admin/reports/:id/resolve` | Resolve a report | Admin |
| GET | `/api/admin/users` | List accounts | Admin |
| PATCH | `/api/admin/users/:id/suspend` | Suspend / reactivate (`{ "suspended": true }`) | Admin |
| GET | `/api/admin/audit-logs` | Audit log | Admin |
| POST | `/api/admin/reminders/run` | Send due-date reminders now | Admin |

### Notifications

`NotificationService` (`src/services/notification.service.ts`) emails the other party at each loan status change. A background job started by `server.ts` sends one reminder per ongoing loan `REMINDER_DAYS_BEFORE` days before the due date (and alerts the lender when overdue). Without `SENDGRID_API_KEY`/`MAIL_FROM`, emails are written to stdout as structured JSON logs.

### Demo data

```powershell
npm.cmd run seed
```

Creates `admin@bookloop.test` (ADMIN), `alice@`, `bob@`, `chloe@bookloop.test` with books. Password: `BookLoop123!`.

### Example: register and sign in

```json
{
  "name": "Alice",
  "email": "alice@example.com",
  "password": "ExamplePassword123!"
}
```

Send this body to `POST /api/auth/register`. Use `email` and `password` with `POST /api/auth/login`, which returns:

```json
{ "accessToken": "…15 min…", "refreshToken": "…7 days…", "token": "same as accessToken", "user": { "id": "…", "role": "USER" } }
```

Send `Authorization: Bearer <accessToken>` on private routes. When it expires (`401 TOKEN_EXPIRED`), call `POST /api/auth/refresh` with `{ "refreshToken": "…" }`: you get a **new pair**, and the old refresh token stops working (rotation). Reusing an old refresh token is treated as theft: every session of that account is closed.

### Example: create a book

`POST /api/books`, authenticated:

```json
{
  "title": "1984",
  "author": "George Orwell",
  "genre": "Dystopian Fiction",
  "condition": "Good"
}
```

The backend derives ownership from the authenticated user. A newly created book starts as `AVAILABLE`.

### Loan lifecycle

```text
REQUESTED -> ACCEPTED -> ONGOING -> RETURNED
          \-> REJECTED
REQUESTED -> CANCELLED
```

When the owner accepts a request, the book is reserved as `LOANED` and other pending requests for that book are rejected. The owner confirms handover and return in this MVP. On return, the book becomes `AVAILABLE` again.

Loan status transitions and book modifications are checked on the server, not only in the React interface. Each transition is a conditional, atomic MongoDB update (for example: set the book to `LOANED` only if it is still `AVAILABLE`), so two concurrent acceptances cannot both succeed; the second receives HTTP 409. A partial unique index (`bookId` + `borrowerId` where `isActive: true`) prevents duplicate active requests.

## Mongoose models

| Collection | Model | Main fields |
|---|---|---|
| `users` | `User` | name, email (unique), passwordHash and refreshTokenIds (never returned), role, location, phoneNumber, ratingAvg, isSuspended, deletedAt |
| `books` | `Book` | ownerId → User, title, author, genre, condition, photoUrl, status |
| `loans` | `Loan` | bookId, borrowerId, lenderId, message, requestDate, startDate, dueDate, returnDate, status, borrowerConfirmed, lenderConfirmed, reminderSentAt, isActive |
| `reviews` | `Review` | loanId, authorId, targetId, rating (1–5), comment |
| `reports` | `Report` | reporterId, targetUserId, targetBookId, loanId, reason, status, resolvedAt |
| `audit_logs` | `AuditLog` | actorId, action, entity, entityId, createdAt |

JSON responses expose `id` (not `_id`) and the related documents (`owner`, `book`, `borrower`, `lender`) through populated virtuals, so the API contract did not change when moving from PostgreSQL.

**Mongoose middleware**

| Model | Hook | Role |
|---|---|---|
| `User` | `pre("validate")` | hashes the `password` virtual with bcrypt; the plain password is never stored |
| `Book` | `pre("validate")` | stores an empty genre or photo URL as `null` |
| `Loan` | `pre("validate")`, `pre(["updateOne","updateMany","findOneAndUpdate"])` | keeps `isActive` in sync with `status` |
| `Review` | `post("save")` | recomputes the reviewed user's `ratingAvg` |
| `Report` | `pre("validate")` | requires a target user, book or loan |

**Query helpers**: `User.find().active().inCity("Paris")`, `Book.find().available().matching("dune").ofGenre("Roman").ownedBy(ids)`, `Loan.find().involving(userId).active()`, `Report.find().withStatus("OPEN")`.

## Testing

Vitest runs three projects, the three kinds of tests seen in class:

| Project | Folder | What it tests | Tests | Needs MongoDB |
|---|---|---|---:|---|
| `unit` | `tests/unit/` | small isolated pieces: loan rules, text helpers, NoSQL sanitizing, JWT, Zod validators, Mongoose models, error middleware | 66 | No |
| `integration` | `tests/integration/` | one module at a time over HTTP (Supertest): Express → controllers → Mongoose → MongoDB, plus helmet, rate limiting and token rotation | 97 | Yes |
| `e2e` | `tests/e2e/` | complete user flows: signup → login → refresh → logout; search → borrow → return → review | 3 | Yes |

```powershell
npm.cmd run test:unit          # ~2 s, no database
npm.cmd run test:integration
npm.cmd run test:e2e
npm.cmd test                   # all three projects (166 tests)
npm.cmd run test:coverage      # all tests + v8 coverage report in coverage/
npm.cmd run test:watch         # re-runs on every change
npm.cmd run lint               # ESLint
```

**Coverage quality gate:** `test:coverage` fails below 80 % of lines, functions and statements, or 70 % of branches (current: lines 91 %, functions 91 %, statements 86 %, branches 73 %).

**Safety:** integration and E2E tests empty the collections before each file. `tests/integration/setup.ts` loads `.env.test` only and refuses any database whose name does not end with `_test`. Create `.env.test` (never committed):

```dotenv
MONGODB_URI=mongodb://localhost:27017/bookloop_test
JWT_SECRET=<a test secret of at least 32 characters>
JWT_REFRESH_SECRET=<another test secret of at least 32 characters>
LOGIN_RATE_LIMIT_MAX=10000
SIGNUP_RATE_LIMIT_MAX=10000
REFRESH_RATE_LIMIT_MAX=10000
```

## CI/CD (GitHub Actions)

| Workflow | Trigger | Steps |
|---|---|---|
| `ci.yml` | every pull request and push to `main` / `mern` | lint → typecheck → build → dependency scan (`npm audit`, high and critical) → unit tests → all tests with coverage (quality gate) → coverage report artifact → Docker image build |
| `release.yml` | a version tag `vX.Y.Z` | build the Docker image and push it to the GitHub Container Registry (`ghcr.io/<owner>/bookloop-api:<version>` and `:latest`) |

To publish a release: `git tag v1.0.0` then `git push origin v1.0.0`.

## Project architecture (MVC)

```text
src/
  app.ts                 Express app (no DB connection: tests reuse it)
  server.ts              connects to MongoDB, starts the server and the reminder job
  db/
    mongo.ts             connectToDb() → "Connected to MongoDB: <db>"
    seed.ts              demo data (npm run seed)
  models/                Model: Mongoose schemas, middleware, query helpers
    user.model.ts  book.model.ts  loan.model.ts
    review.model.ts  report.model.ts  auditLog.model.ts
  controllers/           Controller: validation, business rules, HTTP response
    auth  book  loan  review  profile  user  report  admin  health
  routes/                Routes: endpoint → middleware → controller, nothing else
  middlewares/           auth (JWT), role (RBAC), security (helmet, morgan, NoSQL sanitizing),
                         rateLimit (express-rate-limit), error (404 and error handler)
  services/              cross-cutting: tokens (JWT issue/rotate/revoke), notifications, audit log
  validators/            Zod schemas for request bodies and queries
  utils/                 pure helpers (loan rules, ids, text, sanitizing, errors)
tests/
  unit/
  integration/
  e2e/
```

- **Models** define the data and all database rules (indexes, hooks, helpers).
- **Controllers** validate input, apply business rules and throw `HttpError`s; Express 5 forwards async errors to `error.middleware.ts`.
- **Routes** only map endpoints to middleware and controllers.

**Middleware order** (`app.ts`): `helmet` → `morgan` → `cors` → `express.json` → NoSQL sanitizing → `/api` routers (each adds `authMiddleware`, `requireRole`, rate limiters) → 404 → error handler `(err, req, res, next)`.

## Security and limitations

| Course topic | In BookLoop |
|---|---|
| Input validation & sanitization | Zod schemas (type, length, format, required fields, `.trim()`), Mongoose validators, and a middleware that removes `$…` and dotted keys from JSON bodies: `{ "password": { "$ne": null } }` is answered `400`, never a login |
| Password hashing | bcrypt, cost factor 12, in a Mongoose hook; the hash is never returned |
| JWT expiration & rotation | access token 15 min (`JWT_SECRET`), refresh token 7 days (`JWT_REFRESH_SECRET`), rotated on each use; reuse of an old refresh token closes all sessions; logout revokes |
| RBAC | `authMiddleware` + `requireRole("ADMIN")` on every admin route (`403` otherwise) |
| Rate limiting | login: 5 **failed** attempts / 15 min / IP; signup: 3 / hour / IP; refresh: 30 / 15 min / IP → `429` |
| Security headers | `helmet` (CSP, `X-Content-Type-Options`, HSTS…); `X-Powered-By` removed |
| Logging | `morgan` (`dev` locally, `combined` in production) and structured JSON logs for emails and injection attempts |
| Dependency scan | `npm audit` in CI fails the build on a high or critical vulnerability |

- Never commit `.env`, `.env.test`, the Atlas URI, JWTs, passwords, or production secrets.
- On Atlas, restrict **Network Access** to known IP addresses outside of class demos.
- Rate-limit counters live in memory: with several API instances, a shared store (e.g. Redis) would be needed.
- Proximity search is by city (approximate location, as accepted in the BRD), not by distance.
- Encryption at rest is expected from the database host (disk encryption); it is not implemented in the application.

## Collaboration

Use feature branches (`feature/BL-xx-…`) and pull requests; reference the backlog key in commit messages (`feat(BL-91): …`). Before merging, run `npm run lint`, `npm run typecheck`, `npm run build` and `npm run test:coverage`; the CI runs the same checks.

**BookLoop — ESILV Software Engineering**