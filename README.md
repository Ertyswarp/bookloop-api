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
- Atomic, conditional MongoDB updates for competing loan acceptances (HTTP 409 for the loser).
- MVC structure (Mongoose models, controllers, minimal routes); unit and integration tests.

## Technology stack

- Node.js 24, Express 5, TypeScript
- MongoDB (Atlas in production, Docker locally) and Mongoose 9
- Zod for request validation
- JWT and bcrypt for authentication
- Docker / Docker Compose
- Vitest and Supertest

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
MONGO_URI=mongodb+srv://<user>:<db_password>@<cluster>.mongodb.net/bookloop?retryWrites=true&w=majority
JWT_SECRET=<64 hex characters: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))">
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

With `MONGO_URI=mongodb://localhost:27017/bookloop` in `.env`. To run the API in Docker too: `docker compose up -d --build` (it uses `MONGO_URI` from `.env` when set, otherwise the `mongo` container).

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

Loan status transitions and book modifications are checked on the server, not only in the React interface. Each transition is a conditional, atomic MongoDB update (for example: set the book to `LOANED` only if it is still `AVAILABLE`), so two concurrent acceptances cannot both succeed; the second receives HTTP 409. A partial unique index (`bookId` + `borrowerId` where `isActive: true`) prevents duplicate active requests.

## Mongoose models

| Collection | Model | Main fields |
|---|---|---|
| `users` | `User` | name, email (unique), passwordHash (never returned), role, location, phoneNumber, ratingAvg, isSuspended, deletedAt |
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

Vitest runs two projects:

| Project | Folder | What it tests | Needs MongoDB |
|---|---|---|---|
| `unit` | `tests/unit/` | pure functions (loan rules, text helpers), Zod validators, Mongoose models (validation, middleware, query helpers) | No |
| `integration` | `tests/integration/` | HTTP requests through Express → controllers → Mongoose → MongoDB (Supertest) | Yes (`bookloop_test`) |

```powershell
npm.cmd run test:unit          # 48 tests, ~2 s, no database
npm.cmd run test:integration   # 83 tests against MongoDB
npm.cmd test                   # both
```

**Safety:** integration tests empty the collections before each file. `tests/integration/setup.ts` loads `.env.test` only and refuses any database whose name does not end with `_test`. Create `.env.test` (never committed):

```dotenv
MONGO_URI=mongodb://localhost:27017/bookloop_test
JWT_SECRET=<a test secret of at least 32 characters>
```

The CI pipeline (GitHub Actions) starts a disposable `mongo:8` service and runs typecheck, build, unit tests, then integration tests.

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
  middlewares/           JWT auth, RBAC, error translation
  services/              cross-cutting: notifications (emails, reminders), audit log
  validators/            Zod schemas for request bodies and queries
  utils/                 pure helpers (loan rules, ids, text, errors)
tests/
  unit/
  integration/
```

- **Models** define the data and all database rules (indexes, hooks, helpers).
- **Controllers** validate input, apply business rules and throw `HttpError`s; Express 5 forwards async errors to `error.middleware.ts`.
- **Routes** only map endpoints to middleware and controllers.

## Security and limitations

- Never commit `.env`, `.env.test`, the Atlas URI, JWTs, passwords, or production secrets.
- On Atlas, restrict **Network Access** to known IP addresses outside of class demos.
- Passwords are hashed with bcrypt and protected routes validate JWTs.
- Ownership and loan transitions are enforced by the API.
- CORS, rate limiting, dependency review, deployment hardening, monitoring, and comprehensive concurrency testing require further work before production.
- Proximity search is by city (approximate location, as accepted in the BRD), not by distance.
- Encryption at rest is expected from the database host (disk encryption); it is not implemented in the application.

## Collaboration

Use feature branches and pull requests when working as a team. Before merging, run the TypeScript checks, build, and tests.

**BookLoop — ESILV Software Engineering**