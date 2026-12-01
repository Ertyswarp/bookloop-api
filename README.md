# BookLoop API 

REST API for **BookLoop**, a book-sharing application built for the **Software Engineering course at ESILV**. Users can register, list books, discover available books, request loans, and manage lending and returns.

**Repository:** https://github.com/Ertyswarp/bookloop-api  
**Frontend:** https://github.com/Ertyswarp/bookloop-app

## Features

- Registration, login, and profile with JWT authentication; roles `USER` and `ADMIN` (RBAC).
- Personal catalog: add, edit (`PUT`/`PATCH`), hide, and delete books.
- Search by title, author, genre and city (proximity), showing each owner's reliability rating.
- Loan lifecycle: request (with message), accept/reject, cancel, handover with due date, two-party return confirmation.
- Email notifications on every loan status change and automatic reminders before the due date (hourly job).
- Mutual reviews after return; average reliability rating and public user profile.
- Reports (user, book, disputed loan) and an admin API: moderate reports, suspend/reactivate accounts, audit log.
- GDPR: data export and account deletion (soft delete with anonymisation, refused while a loan is active).
- Audit log of sensitive actions (account creation/deletion/suspension, reports).
- Transaction-based handling of competing loan acceptances; health checks; integration tests.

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

**Authentication:** Private endpoints require `Authorization: Bearer <JWT>`. A ready-to-import Postman collection is in [`postman/BookLoop.postman_collection.json`](postman/BookLoop.postman_collection.json).

| Method | Endpoint | Purpose | Auth |
|---|---|---|---|
| GET | `/api/health` | API health | No |
| GET | `/api/health/db` | Database health | No |
| POST | `/api/auth/register` | Register | No |
| POST | `/api/auth/login` | Obtain JWT | No |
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

`NotificationService` (`src/modules/notifications/`) emails the other party at each loan status change. A background job started by `server.ts` sends one reminder per ongoing loan `REMINDER_DAYS_BEFORE` days before the due date (and alerts the lender when overdue). Without `SENDGRID_API_KEY`/`MAIL_FROM`, emails are written to stdout as structured JSON logs.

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

The Prisma schema (`prisma/schema.prisma`) defines `User`, `Book`, `Loan`, `Review`, `Report`, and `AuditLog`, all used by the API.

Migrations live in `prisma/migrations/` and must be applied to new databases. Prisma Studio can be launched with:

```powershell
npx.cmd prisma studio
```

## Testing

Automated tests run with Vitest and Supertest against a real PostgreSQL test database (77 tests):

| File | Area |
|---|---|
| `health.test.ts` | Health checks |
| `auth.test.ts`, `rbac.test.ts` | Authentication, roles |
| `books-search.integration.test.ts` | Catalog search and filters |
| `loans.integration.test.ts`, `loans.concurrency.test.ts` | Loan lifecycle, concurrent acceptance |
| `reviews.integration.test.ts` | Reviews and average rating |
| `profile-contact.integration.test.ts` | Profile and contact sharing |
| `admin-reports.integration.test.ts` | Reports, moderation, suspension, audit log, public profile |
| `notifications-gdpr.integration.test.ts` | Notifications, reminders, GDPR export and deletion |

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
    reviews/
    profile/          (profile + GDPR export/delete)
    users/            (public profile)
    reports/
    admin/            (moderation, audit log, reminders)
    notifications/    (emails + reminder job)
  utils/transaction.ts
  utils/audit.ts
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
- Proximity search is by city (approximate location, as accepted in the BRD), not by distance.
- Encryption at rest is expected from the database host (disk encryption); it is not implemented in the application.

## Collaboration

Use feature branches and pull requests when working as a team. Before merging, run the TypeScript checks, build, and tests.

**BookLoop — ESILV Software Engineering**
