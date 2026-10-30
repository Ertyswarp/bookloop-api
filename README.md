# BookLoop API

REST API for **BookLoop**, a book-sharing application built for the **Software Engineering course at ESILV**. Users can register, list books, discover available books, request loans, and manage lending and returns.

**Repository:** https://github.com/Ertyswarp/bookloop-api  
**Frontend:** https://github.com/Ertyswarp/bookloop-app

## MVP features

- Registration, login, and profile retrieval with JWT authentication.
- User roles (`USER` and `ADMIN`) and authorization middleware.
- Book creation, listing, editing, deletion, and visibility management.
- Public catalog containing available books from active owners.
- Borrowing requests, acceptance, rejection, cancellation, handover, and return.
- Validation and ownership checks, with transaction-based handling of competing loan acceptances.
- Health checks and automated API integration tests.

## Technology stack

- Node.js 24, Express 5, TypeScript
- PostgreSQL 17 and Prisma ORM 6.19.3
- Zod for request validation
- JWT and bcrypt for authentication
- Docker / Docker Compose
- Vitest and Supertest

## Prerequisites

Git, Node.js 24 and npm, and Docker Desktop (or Docker Engine with Compose). Commands below use PowerShell on Windows. If PowerShell blocks `npm` or `npx`, run `npm.cmd` and `npx.cmd` instead.

## Quick start: API and database in Docker

```powershell
git clone https://github.com/Ertyswarp/bookloop-api.git
cd bookloop-api
Copy-Item .env.example .env
```

Edit `.env` with values appropriate to your local configuration. The following illustrates the relevant variables; use the actual `.env.example` and Compose configuration as the source of truth for database credentials and connections:

```dotenv
DB_PASSWORD=choose_a_local_password
DATABASE_URL="postgresql://bookloop:choose_a_local_password@localhost:5432/bookloop?schema=public"
PORT=3000
JWT_SECRET=replace_with_a_random_secret_of_at_least_32_characters
```

Generate a JWT secret with:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Start the services:

```powershell
docker compose up -d --build
docker compose ps
```

The API is normally available at `http://localhost:3000`. Check:

```powershell
Invoke-RestMethod http://localhost:3000/api/health
Invoke-RestMethod http://localhost:3000/api/health/db
```

**Database setup:** On a fresh installation, apply the versioned Prisma migrations using the method appropriate to the environment. For example, when Prisma runs locally against the published database port:

```powershell
npm.cmd ci
npx.cmd prisma migrate deploy
npx.cmd prisma generate
```

For a Compose-managed API, confirm its startup/migration procedure in `docker-compose.yml` before assuming migrations run automatically. The database hostname is normally `db` inside Compose and `localhost` when accessing the published port from Windows; these require environment-specific connection URLs.

To stop containers without removing their persistent data:

```powershell
docker compose down
```

Do not use `docker compose down -v` unless deleting the database volume is intentional.

## Local development

To run Express outside Docker while retaining PostgreSQL in Docker:

```powershell
docker compose up -d db
npm.cmd ci
npx.cmd prisma migrate deploy
npx.cmd prisma generate
npm.cmd run dev
```

Do not run the local Express server and the Compose API container on port 3000 at the same time. If needed, stop the API container with `docker compose stop api`.

## API endpoints

**Authentication:** Private endpoints require `Authorization: Bearer <JWT>`.

| Method | Endpoint | Purpose | Auth |
|---|---|---|---|
| GET | `/api/health` | API health | No |
| GET | `/api/health/db` | Database health | No |
| POST | `/api/auth/register` | Register | No |
| POST | `/api/auth/login` | Obtain JWT | No |
| GET | `/api/auth/me` | Current user | Yes |
| GET | `/api/books` | Available books catalog | No |
| GET | `/api/books/:id` | Available book details | No |
| GET | `/api/books/mine` | Current user's books | Yes |
| POST | `/api/books` | Add a book | Yes |
| PATCH | `/api/books/:id` | Edit an owned book | Yes |
| DELETE | `/api/books/:id` | Delete an eligible owned book | Yes |
| POST | `/api/loans` | Request a loan | Yes |
| GET | `/api/loans/mine` | Borrowed and lent loans | Yes |
| PATCH | `/api/loans/:id/accept` | Accept a request (owner) | Yes |
| PATCH | `/api/loans/:id/reject` | Reject a request (owner) | Yes |
| PATCH | `/api/loans/:id/cancel` | Cancel a request (borrower) | Yes |
| PATCH | `/api/loans/:id/start` | Confirm handover (owner) | Yes |
| PATCH | `/api/loans/:id/return` | Confirm return (owner) | Yes |

A temporary RBAC test route, `/api/admin/test`, may still be present for development; it should not be treated as a production feature.

### Example: register and sign in

```json
{
  "name": "Alice",
  "email": "alice@example.com",
  "password": "ExamplePassword123!"
}
```

Send this body to `POST /api/auth/register`. Use `email` and `password` with `POST /api/auth/login`. On successful login the API returns a `token` and public `user` data. The issued JWT currently expires after **one hour**.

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

Loan status transitions and book modifications are checked on the server, not only in the React interface. The implementation uses serializable Prisma transactions and retry handling for serialization conflicts. This is not a substitute for broader load and security testing.

## Database models

The Prisma schema (`prisma/schema.prisma`) defines `User`, `Book`, `Loan`, `Review`, `Report`, and `AuditLog`. Core MVP functionality uses the first three. Models for future features should not be interpreted as completed frontend functionality.

Migrations live in `prisma/migrations/` and must be applied to new databases. Prisma Studio can be launched with:

```powershell
npx.cmd prisma studio
```

## Testing

Automated tests run with Vitest and Supertest. The current suite covers:

| Area | Tests |
|---|---:|
| Health | 2 |
| Authentication | 8 |
| RBAC | 3 |
| Books and loans integration | 12 |
| Concurrent loan acceptance | 1 |
| **Total** | **26** |

The count is based on the latest reported successful run and assumes the concurrency test remains in the suite.

**Safety:** Tests that create or delete records must use the dedicated `bookloop_test` database, never the development database. Configure `.env.test` locally with a test database URL and a test JWT secret. Do not commit it. Ensure `vitest.config.mts` / `tests/setup.ts` load the expected test environment before running tests.

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
npm.cmd test -- tests/loans.concurrency.test.ts
```

The concurrency test sends two loan acceptances in parallel and checks the resulting HTTP responses and persisted database states. Passing it does not guarantee the absence of every possible race condition.

## Project architecture

```text
src/
  config/prisma.ts
  middlewares/
    auth.middleware.ts
    role.middleware.ts
    error.middleware.ts
    transaction-error.middleware.ts
  modules/
    auth/
    books/
      books.routes.ts
      books.controller.ts
      books.service.ts
      books.schema.ts
    loans/
      loans.routes.ts
      loans.controller.ts
      loans.service.ts
      loans.schema.ts
  utils/transaction.ts
  app.ts
  server.ts
prisma/
  schema.prisma
  migrations/
tests/
  health.test.ts
  auth.test.ts
  rbac.test.ts
  loans.integration.test.ts
  loans.concurrency.test.ts
```

- **Routes** map HTTP paths to handlers and middleware.
- **Controllers** validate input and determine HTTP responses.
- **Services** implement business rules and Prisma operations.
- **Schemas** validate incoming data with Zod.
- **Middleware** handles authentication, authorization, and errors.

## Security and limitations

- Never commit `.env`, `.env.test`, JWTs, passwords, or production secrets.
- Passwords are hashed with bcrypt and protected routes validate JWTs.
- Ownership and loan transitions are enforced by the API.
- CORS, rate limiting, dependency review, deployment hardening, monitoring, and comprehensive concurrency testing require further work before production.
- The MVP does not include messaging, email notifications, reviews UI, moderation UI, geographic discovery, or automated deployment.

## Collaboration

Use feature branches and pull requests when working as a team. Before merging, run the TypeScript checks, build, and tests.

**BookLoop — ESILV Software Engineering**