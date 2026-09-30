# MarchéPro API

FastAPI + SQLAlchemy + PostgreSQL. OpenAPI documentation: `/docs`.

## Structure

- `app/database.py` — engine, SQLAlchemy base and request-scoped sessions
- `app/models.py` — products, units, customers, suppliers, sales, purchases and cash sessions
- `app/schemas.py` — request validation models
- `app/controllers/` — REST routes grouped by business resource
- `app/services.py` — transaction rules, unit conversion, stock/debt updates and dashboard aggregates
- `app/migrations.py` — additive compatibility migration for the earlier database schema
- `app/security.py` — Argon2 password verification, expiring sessions and role checks
- `app/create_admin.py` — interactive first-superadmin provisioning command

## Main endpoints

- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET|POST|PATCH /api/users` — superadmin employee management
- `GET /api/dashboard`
- `GET|POST|PATCH|DELETE /api/products`
- `GET|POST /api/customers`
- `GET|POST /api/suppliers`
- `GET|POST /api/sales`
- `GET|POST /api/purchases`
- `GET|POST /api/cash-sessions`
- `POST /api/cash-sessions/{id}/close`
- `POST /api/cash-sessions/{id}/movements`

The database starts without sample business data or a default administrator. After starting Docker Compose, create the first administrator with `docker compose exec api python -m app.create_admin --email admin@example.com --name "Administrateur"`. The password is prompted interactively.

Passwords are hashed with Argon2id. Opaque random session tokens are stored as SHA-256 digests and sent only in an `HttpOnly`, `SameSite=Lax` cookie with a 12-hour lifetime. Employees created by an administrator must change their temporary password before accessing business routes. Set `COOKIE_SECURE=true` when serving the app over HTTPS. The API restricts business routes by role and scopes employee sales and cash sessions to their account.
