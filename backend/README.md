# Backend

Fastify + TypeScript API backed by PostgreSQL (Prisma).

## Subfolders

- `src/config` — environment loading, constants, database connection
- `src/modules` — feature slices: auth, users, events, content, approvals
- `src/middleware` — authentication, role checks, validation, rate limiting
- `src/services` — business logic, kept independent of HTTP handlers
- `src/utils` — shared helpers and error types
- `prisma` — database schema and migrations
- `tests` — unit and integration tests

## Roles

- **Owner** — grants/revokes admin access, sees all operations, approves or rejects admin posts
- **Admin** — manages content; posts enter the approval queue
- **Normal User** — read access to the public site
