# Apnar Doctor Server

Backend API service for the Apnar Doctor application. This repository contains a NestJS server, Prisma data access layer, PostgreSQL database integration, Docker development setup, validation, and the first Admin/User module.

## Project Overview

The purpose of this service is to provide the backend foundation for Apnar Doctor. It exposes versioned REST APIs under the `/api` prefix, validates incoming requests globally, connects to PostgreSQL through Prisma, and keeps database schema changes in Prisma migrations.

Current versioned API base:

```text
http://localhost:5000/api/v1
```

## Technology Stack

- Node.js 22
- NestJS 11
- TypeScript
- Prisma 7
- PostgreSQL 15
- Docker and Docker Compose
- Jest and Supertest for testing
- ESLint and Prettier for code quality and formatting
- class-validator and class-transformer for DTO and environment validation

## Main Dependencies

- `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`
- `@nestjs/config`
- `@prisma/client`, `prisma`, `@prisma/adapter-pg`
- `pg`
- `class-validator`, `class-transformer`
- `jest`, `ts-jest`, `supertest`
- `eslint`, `prettier`, `typescript-eslint`

## Local Setup

### Prerequisites

- Node.js 22 or compatible current LTS version
- npm
- Docker and Docker Compose
- PostgreSQL if running without Docker

### Environment Variables

Create a `.env` file in the project root:

```env
cp .env.example .env
```

Replace every `REPLACE_*` value with local-only values. Startup rejects missing/placeholder JWT secrets and invalid token lifetimes. Do not commit `.env` files; they are ignored by Git and excluded from Docker build contexts.

`APP_ENV` controls deployment policy independently of Node runtime mode: use `development` locally, `staging` for pre-production, and `production` for live service. Staging/production require `NODE_ENV=production`, an explicit comma-separated `CORS_ORIGINS`, and a JWT secret of at least 32 characters. Use `.env.staging.example` and `.env.production.example` only as key inventories; inject real values from the deployment secret store at runtime.

`SWAGGER_ENABLED` defaults to `true` only in development and `false` in staging/production. If staging Swagger is explicitly enabled, restrict it at the ingress/network layer; production Swagger must remain disabled unless separately approved.

### Install Dependencies

```bash
npm install
```

### Generate Prisma Client

```bash
npm run prisma:generate
```

### Run Database Migrations

```bash
npm run prisma:migrate
```

## Run Locally

### Option 1: Run With Docker Compose

This starts PostgreSQL and the NestJS app together for **development only**. It preserves hot reload and local volumes; it is not a staging/production deployment recipe.

```bash
npm run docker:dev
```

Useful Docker commands:

```bash
npm run docker:logs
npm run docker:down
```

### Option 2: Run App Locally With External Database

Start PostgreSQL locally or with Docker, then run:

```bash
npm run start:dev
```

The API will be available at:

```text
http://localhost:5000/api/v1
```

## Tests

This repository includes Jest configuration, but `package.json` does not currently define test scripts. Until scripts are added, run tests directly with `npx`.

Run unit tests from `src`:

```bash
npx jest
```

Run e2e tests:

```bash
npx jest --config test/jest-e2e.json
```

Recommended scripts to add later:

```json
{
  "test": "jest",
  "test:e2e": "jest --config test/jest-e2e.json",
  "test:cov": "jest --coverage"
}
```

## Build

Build the backend service:

```bash
npm run build
```

Run the production build:

```bash
npm run start:prod
```

Build the production Docker image:

```bash
docker build --target production -t apnar-doctor-server .
```

Run the production Docker image:

```bash
docker run --env-file .env -p 5000:5000 apnar-doctor-server
```

## Project Structure

```text
.
├── prisma/
│   ├── migrations/          # Database migration history
│   └── schema.prisma        # Prisma schema models and datasource
├── src/
│   ├── admin/               # Admin/User API module, controller, service, DTOs
│   ├── common/
│   │   └── filters/         # Shared exception filters
│   ├── config/              # Environment validation
│   ├── prisma/              # Prisma module and database service
│   ├── app.module.ts        # Root NestJS module
│   └── main.ts              # Application bootstrap
├── test/                    # End-to-end test setup
├── Dockerfile               # Development, build, and production Docker stages
├── docker-compose.yml       # Local app and PostgreSQL services
├── prisma.config.ts         # Prisma 7 config and datasource URL loading
└── package.json             # Scripts and dependencies
```

## Code Organization

- Controllers handle HTTP routes and delegate business logic to services.
- Services contain application logic and database access.
- DTOs define request shapes and validation rules.
- Prisma schema defines database models and migrations track schema changes.
- Shared cross-cutting behavior belongs in `src/common`.
- Environment validation belongs in `src/config`.

## Module Documentation

### Admin Profile Module

Authenticated Admin accounts use the existing shared authentication endpoints.
Profile operations are Admin-only, while account creation is Super-Admin-only:

```text
GET   /api/v1/admin/profile
PATCH /api/v1/admin/profile
PATCH /api/v1/admin/change-password
POST  /api/v1/admin/accounts
POST  /api/v1/admin/accounts/:accountId/permissions
DELETE /api/v1/admin/accounts/:accountId/permissions
```

`PATCH /api/v1/admin/profile` updates only the authenticated Admin. It accepts
safe name, email, Bangladesh mobile number, and preferred-language fields; it
does not accept an account ID, role, status, permissions, password hash, or
deletion/security fields.

Password changes require the current password and a strong, different new
password. The password update and session revocation are transactional. The
current session remains active, while every other active session for the Admin
is revoked. Admin profile responses never include password or session hashes.

The Admin profile uses the existing one-to-one `Account` and `Admin` records;
there is no separate `AdminProfile` model. Apply migrations before using these
endpoints so the Account password-lifecycle fields are available.

Bootstrap the first Super Admin once, before any Admin account exists:

```bash
npm run admin:bootstrap -- \
  --email="superadmin@example.com" \
  --password="StrongPassword123!" \
  --name="Super Admin"
```

The command creates the initial active Admin, hashes its password with bcrypt,
seeds the permission catalog, and assigns every built-in permission in the same
transaction. It refuses to run after any Admin account exists, so it cannot
bypass the normal authorization flow later.

Log in through `POST /api/v1/auth/login`, copy the returned access token, and
pass it as `Authorization: Bearer <token>`. An Admin with
`system_user.create` can then create another Admin with:

```http
POST /api/v1/admin/accounts
Content-Type: application/json
Authorization: Bearer <access-token>
```

```json
{
  "email": "newadmin@example.com",
  "mobileNumber": "+8801712345678",
  "fullNameEn": "New Admin",
  "fullNameBn": "নতুন অ্যাডমিন",
  "password": "TemporaryPassword123!"
}
```

The new account is active, receives `mustChangePassword: true`, and receives no
permissions implicitly. An Admin with `system_user.permission.manage` can grant
only permissions they already possess. See
[`docs/authorization/permissions.md`](docs/authorization/permissions.md) for
the complete model and examples.

### App Module

`src/app.module.ts` is the root module. It loads environment configuration, validates required variables, and imports feature modules.

### Prisma Module

`src/prisma/prisma.module.ts` provides the Prisma service to the rest of the application.

`src/prisma/prisma.service.ts` creates the Prisma client using `DATABASE_URL` and the PostgreSQL Prisma adapter.

### Admin Module

`src/admin` contains the first feature module. It currently creates and updates records in the Prisma `User` model through `AdminService`.

### Common Filters

`src/common/filters/global-exception.filter.ts` contains global exception handling used by the app bootstrap.

## Coding Standards

- Use TypeScript for all application code.
- Follow NestJS module/controller/service structure.
- Keep controllers thin and move logic into services.
- Use DTO classes for request input.
- Use `class-validator` decorators for validation.
- Use Prisma for database access. Do not write raw SQL unless necessary.
- Keep complex logic commented with short, useful comments.
- Avoid comments that repeat obvious code.
- Format code with Prettier.
- Lint code with ESLint.

Run formatting:

```bash
npm run format
```

Run linting:

```bash
npm run lint
```

## Inline Comments Guide

Add inline comments only when they explain non-obvious decisions, complex transformations, business rules, or error handling. Avoid comments like "create user" above a `createUser()` call.

Good comment example:

```ts
// Prisma 7 loads the database URL from prisma.config.ts, so schema.prisma does not contain url = env(...).
```

## Development Workflow

### Branching Strategy

Use a simple feature-branch workflow:

- `main`: stable branch for deployable code
- `develop`: optional integration branch for active development
- `feature/<short-name>`: new features
- `fix/<short-name>`: bug fixes
- `chore/<short-name>`: maintenance work

Example:

```bash
git checkout -b feature/admin-auth
```

### Commit Message Convention

Use Conventional Commits:

```text
feat: add admin creation endpoint
fix: validate database url on startup
docs: update backend setup guide
chore: update dependencies
refactor: simplify prisma service
test: add admin service tests
```

### Code Review Process

Before requesting review:

- Make sure the app builds.
- Run linting and tests.
- Confirm Prisma migrations are included when schema changes.
- Keep pull requests focused on one feature or fix.
- Explain database, API, or environment changes in the PR description.

### Pull Request Checklist

- [ ] Code builds successfully.
- [ ] Tests pass or missing tests are explained.
- [ ] Linting passes.
- [ ] New environment variables are documented.
- [ ] Prisma migrations are committed for schema changes.
- [ ] API behavior changes are documented.
- [ ] No secrets or `.env` files are committed.

## Build and Release

### Backend Service Build

```bash
npm run build
```

The compiled output is written to `dist/`.

### Backend Docker Build

```bash
docker build --target production -t apnar-doctor-server:<version> .
```

### Mobile App Builds

This repository is the backend service only. APK and IPA generation are not handled here. Mobile build documentation should live in the mobile app repository.

If a mobile app is added later, document:

- Android debug and release APK commands
- Android signing configuration
- iOS simulator and device builds
- IPA export process
- Required mobile environment files

### Deployment Environments

Recommended environments:

- `development`: local developer machines
- `staging`: production-like QA environment
- `production`: live environment

For each environment, configure:

- `NODE_ENV`
- `APP_ENV`
- `PORT`
- `DATABASE_URL`
- `JWT_ACCESS_SECRET`, `OTP_HMAC_SECRET`, `JWT_ACCESS_EXPIRES_IN_SECONDS`, `JWT_REFRESH_EXPIRES_IN_DAYS`
- `CORS_ORIGINS`, `SWAGGER_ENABLED`, `HEALTH_READY_TIMEOUT_MS`
- Cloudinary/Firebase/provider credentials injected from an environment-specific secret store

`OTP_HMAC_SECRET` is a distinct private secret of at least 32 characters. It
must be injected outside source control and is used only for domain-separated
HMAC protection of OTP challenges and opaque verification grants; never log or
return its value.

Health contracts:

- `GET /api/v1/health` is a public liveness check.
- `GET /api/v1/health/ready` is a public, bounded database-readiness check; it returns `200` only when Prisma can execute a non-destructive `SELECT 1`, otherwise `503` without exposing internals.

General deployment flow:

1. Build the backend.
2. Generate the Prisma client.
3. Apply migrations with `npx prisma migrate deploy`.
4. Start the app with `node dist/main`.

Docker deployment command example:

```bash
docker run --env-file .env -p 5000:5000 apnar-doctor-server:<version>
```

### Version Numbering and Tags

Use semantic versioning:

```text
MAJOR.MINOR.PATCH
```

Examples:

- `1.0.0`: first stable release
- `1.1.0`: backward-compatible feature
- `1.1.1`: bug fix
- `2.0.0`: breaking change

Tag releases:

```bash
git tag v1.0.0
git push origin v1.0.0
```

## Database

### Prisma Schema

Edit only:

```text
prisma/schema.prisma
```

Do not edit generated Prisma files under `node_modules/.prisma`.

### Create a Migration

```bash
npm run prisma:migrate
```

### Apply Migrations in Production

```bash
npx prisma migrate deploy
```

### Open Prisma Studio

```bash
npm run prisma:studio
```

Open the URL printed in the terminal manually. This project command starts
Studio with automatic browser launching disabled to avoid a harmless
`ERR_STREAM_PREMATURE_CLOSE` emitted by some Linux browser launchers. Use
`npm run prisma:studio:raw` only when diagnosing Prisma Studio itself.

## Debugging Guide

### Backend Debugger

Start the app in debug mode:

```bash
npm run start:debug
```

Attach your editor debugger to the Node.js process. The default NestJS debug port is usually `9229`.

### Debug Docker Services

View running containers:

```bash
docker compose ps
```

View logs:

```bash
npm run docker:logs
```

Restart services:

```bash
npm run docker:down
npm run docker:dev
```

### Inspect Database State

Use Prisma Studio:

```bash
npm run prisma:studio
```

Or connect to PostgreSQL from Docker:

```bash
docker compose exec postgres psql -U postgres -d nest_db
```

Useful SQL commands:

```sql
\dt
SELECT * FROM "User";
```

### Common Debugging Scenarios

#### App cannot connect to database

- Check that PostgreSQL is running.
- Confirm `DATABASE_URL` is correct.
- In Docker, use the service name `postgres` as the database host.
- Locally, use `localhost` as the database host.

#### Prisma client is out of date

Run:

```bash
npm run prisma:generate
```

#### Migration fails

- Check the latest files in `prisma/migrations`.
- Confirm the database is reachable.
- For local development only, inspect current state with Prisma Studio or `psql`.

#### Validation error on startup

Check that `.env` contains all required variables:

- `NODE_ENV`
- `PORT`
- `DATABASE_URL`

#### VS Code shows errors inside `node_modules/.prisma`

Ignore generated files under `node_modules`. Work only in `prisma/schema.prisma`, then run:

```bash
npm run prisma:generate
```

### Mobile Debugging

This backend repository does not contain a mobile app. Device and emulator debugging should be documented in the mobile repository.

## Security Notes

- Never commit `.env` files or secrets.
- Validate all incoming request data with DTOs.
- Keep CORS configuration restrictive in production.
- Review database migrations before applying them to staging or production.
- Rotate credentials if they are accidentally exposed.
