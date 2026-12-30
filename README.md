# Recova HR — Local Development Guide (GitHub + Antigravity IDE)

Recova HR is a multi-recruiter ATS, HR operations, commercial margin, and RBAC platform built with **React + Vite**, **Express (`server.ts`)**, **PostgreSQL (Drizzle ORM)**, and **Firebase Auth (Google Sign-In)**.

---

## 1. Prerequisites

- **Node.js** 20+ (22 LTS recommended)
- **Docker Desktop** (for the local PostgreSQL 16 database)
- **Git** and **Antigravity IDE**

---

## 2. Sync from GitHub & Open Locally

1. In AI Studio, use the **GitHub** sync button to push/connect this project to your repository.
2. Clone the repository into Antigravity IDE:
   ```bash
   git clone <YOUR_GITHUB_REPO_URL>
   cd <YOUR_REPO_FOLDER>
   ```
3. Install dependencies:
   ```bash
   npm install
   ```

---

## 3. Configure Local Environment (`.env`)

Copy `.env.example` to `.env` (`.env` is gitignored — never commit it):

```bash
cp .env.example .env
```

Set these values inside your local `.env` to use Docker PostgreSQL and the local-only 4-role dev switcher:

```env
APP_URL=http://localhost:3000

SQL_HOST=127.0.0.1
SQL_PORT=5432
SQL_USER=recova
SQL_PASSWORD=recova_local_dev
SQL_DB_NAME=recova_hr

SQL_ADMIN_USER=recova
SQL_ADMIN_PASSWORD=recova_local_dev

# Local-only dev login switcher (OFF by default everywhere else)
ENABLE_DEV_AUTH=true
VITE_ENABLE_DEV_AUTH=true

# Optional: add your Gemini API key if testing AI resume parsing locally
GEMINI_API_KEY=
```

---

## 4. One-Command Local Database Setup & Seed

With Docker Desktop running, execute:

```bash
npm run local:setup
```

This single command:
1. Starts a local **PostgreSQL 16** container bound strictly to `127.0.0.1:5432` and waits until it is healthy (`npm run db:up`).
2. Pushes the Drizzle database schema to your local database (`npm run db:push`).
3. Runs the **idempotent** multi-role demo seed (`npm run db:seed`).

Start the app:

```bash
npm run dev
```

Open **`http://localhost:3000`** in your browser.

---

## 5. Testing Multiple Logins Locally (4-Role Dev Switcher)

When `ENABLE_DEV_AUTH=true` and `VITE_ENABLE_DEV_AUTH=true` in local dev mode, the sign-in screen shows a **Local Dev Test Accounts** panel (and a compact **DEV** dropdown in the top header bar once signed in):

| Role Button | Email | What to Test |
| --- | --- | --- |
| **Admin** | `admin@local.recova.test` | Sees **all** recruiters' data (24 apps), Admin Panel, RBAC edits, Commercial Data, Bulk Import Hub |
| **Recruiter** | `recruiter@local.recova.test` | Strict `own` scope (sees only their 20 seeded entries across all 9 stages), personal analytics dashboard, no Admin or Commercial access |
| **Commercial** | `commercial@local.recova.test` | Rate Cards MDB, IT Deployments, margin rollups, read-only Joined Employees, no Admin Panel |
| **Viewer** | `viewer@local.recova.test` | Read-only inspection across permitted views — edit, delete, and bulk upload buttons hidden |

### Cross-Recruiter Duplicate Check Test
A separate **Peer Recruiter (Rohan)** owns 4 seeded candidates that are **hidden** from the primary Recruiter's list and dashboard. Sign in as **Recruiter** and search phone **`9300000201`** inside **Duplicate Check** to verify cross-recruiter ownership protection!

### Admin RBAC Live Test
Switch to **Admin** → open **Admin Panel** → change any dev persona's role or module override → switch back using the top-bar **DEV** dropdown. Changes persist in your local PostgreSQL database and take effect immediately.

---

## 6. Useful Database Commands

```bash
npm run db:up        # Start local PostgreSQL container
npm run db:down      # Stop local PostgreSQL container
npm run db:push      # Push schema changes after editing src/db/schema.ts
npm run db:seed      # Re-run idempotent multi-role demo seed
```

To wipe local test data completely and start fresh:

```bash
docker compose down -v
npm run local:setup
```

---

## 7. Optional: Testing Real Google Sign-In on `localhost`

To test real Firebase Google Sign-In instead of the dev switcher:
1. Set `ENABLE_DEV_AUTH=false` and `VITE_ENABLE_DEV_AUTH=false` in `.env`.
2. Ensure `localhost` is listed under **Firebase Console → Authentication → Settings → Authorized domains**.
3. Restart `npm run dev`.

---

## 8. CI & Production Safety Notes

- **GitHub Actions CI** (`.github/workflows/ci.yml`) automatically runs `npm run lint` (`tsc --noEmit`) and `npm run build` on every push and pull request — no secrets required.
- **Fail-closed dev auth isolation:** The server rejects `dev:` tokens whenever `NODE_ENV === 'production'`, `ENABLE_DEV_AUTH !== 'true'`, Cloud Run env vars (`K_SERVICE` / `K_REVISION`) are present, or the request does not come from a loopback host/IP. The client dev login UI is statically excluded from production Vite builds.
- The local seed script (`src/db/seed-local.ts`) refuses to run in production or Cloud Run environments.
