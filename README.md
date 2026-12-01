# FairShare

FairShare helps roommates organize shared expenses and household information.
This repository contains a Vue frontend, a Java API, database migrations, and
static HTML prototypes for CSCI-4440 Software Design and Documentation.

## Where to find things

If running locally, start with the [frontend setup](#frontend-setup). Otherwise, just view the website here: https://fair-share-flame.vercel.app/

For a quick walkthrough, open **Log in → View demo household** to reach the sample dashboard. Use the sidebar to explore the household pages.

| Area | Where  | What |
| --- | --- | --- |
| Landing page and build | [App.vue](fairshare/src/App.vue), [Vite config](fairshare/vite.config.js) | Introduces FairShare and brings the site’s pages together.. Vue renders the landing page. Vite serves the HTML pages in `fairshare_site/` alongside it and includes them in the production build. |
| Account screens | [Login](fairshare_site/login.html), [signup](fairshare_site/signup.html), [auth script](fairshare_site/auth.mjs), [auth client](fairshare_site/auth-client.mjs) | The forms call the Java API. Auth client handles the requests and stores the sign-in session in the browser. |
| Dashboard and household pages | [Dashboard](fairshare_site/dashboard.html), [shared styles](fairshare_site/styles.css) | Dashboard, balances, bills, and activity use the selected household after sign-in. Bills shows outstanding shares for the current user, and activity shows recorded expenses and reimbursements. |
| Inventory | [Inventory page](fairshare_site/inventory.html), [inventory script](fairshare_site/inventory.mjs), [guest storage](fairshare_site/inventory-store.mjs) | Lists items, adds items, and adjusts quantities. Signed-in users use the household inventory API. Guest inventory is saved in the browser. |
| Shopping list | [Shopping list page](fairshare_site/shopping-list.html), [shopping API](fairshare-backend/src/main/java/fairshare_backend/shopping) | Household members can add items, see who added them, and save or undo check-offs. Inventory can add items to the same list. Guests have a separate browser-local list. |
| Java API | [auth](fairshare-backend/src/main/java/fairshare_backend/auth), [households](fairshare-backend/src/main/java/fairshare_backend/households), [inventory](fairshare-backend/src/main/java/fairshare_backend/inventory), [expenses](fairshare-backend/src/main/java/fairshare_backend/expenses) | Handles account access, household management, inventory, and shared expenses. |
| Database | [Supabase migrations](supabase/migrations) | SQL defines the PostgreSQL tables for households, memberships, invitations, inventory, and expenses. |
| Tests and team docs | [Frontend tests](fairshare/tests), [backend tests](fairshare-backend/src/test), [team agreement](docs/TEAM%20AGREEMENT.md) | Checks key behaviors and documents how the team works together. |

## Project structure

- `fairshare/`: Vue 3 frontend built with Vite.
- `fairshare-backend/`: Java 21 / Spring Boot 4.1.1 backend built with Maven.
- `supabase/migrations/`: versioned SQL for the database.
- `fairshare_site/`: standalone HTML/CSS prototypes, including dashboard,
  inventory, and expense pages.
- `docs/`: project documentation and team agreement.

The Vue frontend contains the landing page. Its login and signup buttons open the
shared HTML authentication pages, which call the Java API and support Supabase
email confirmation. The backend supports signup, login, token refresh, logout, household management,
household-scoped inventory, and shared expenses.

## Prerequisites

- Node.js matching `^22.18.0 || >=24.12.0`, as specified in
  `fairshare/package.json`, and npm.
- Java 21 for the backend. The included Maven wrapper supplies Maven.
- A configured Supabase project for database access and authentication.
- Docker running locally only if you want to build and run the container yourself.

## Frontend setup

From the repository root:

```sh
cd fairshare
npm ci
npm run dev
```

Open the URL printed by Vite, usually http://localhost:5173. Edits reload
automatically. Stop the server with Ctrl+C.

Other commands, run from `fairshare/`:

```sh
npm run build
npm run preview
```

The production build is written to `fairshare/dist/`. Preview serves that build
locally; it is not the production hosting service.

Frontend files:

- `fairshare/src/App.vue`: main landing page.
- `fairshare/src/main.js`: Vue application entry point.
- `fairshare/src/assets/`: styles and assets.
- `fairshare/public/`: static files served by Vite.

## Backend setup

Supply these environment variables through your terminal or IDE before starting
the backend:

| Variable | Purpose |
| --- | --- |
| `DB_URL` | Supabase PostgreSQL JDBC URL, including SSL settings |
| `DB_USERNAME` | Database username |
| `DB_PASSWORD` | Database password |
| `SUPABASE_URL` | Supabase project URL for Auth |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key for Auth |
| `PORT` | HTTP port; defaults to `8080` locally |
| `APP_ALLOWED_ORIGINS` | Comma-separated frontend origins allowed to call the API |

Local CORS defaults allow http://localhost:3000 and http://localhost:5173.
Configure `APP_ALLOWED_ORIGINS` with the actual frontend origin in production.

From the repository root:

```sh
cd fairshare-backend
./mvnw spring-boot:run
```

On Windows, use `mvnw.cmd` instead of `./mvnw`.

Spring Boot does not automatically load a local `.env` file. Export the variables
or configure them in your IDE. The `--env-file` option below is for Docker.

### Database setup

Apply `supabase/migrations/20260929211542_create_households_and_members.sql`
to the intended Supabase project before using the household endpoints. It creates
the household and membership tables and links users to Supabase Auth accounts.
Also apply `supabase/migrations/20261102221100_create_inventory_items.sql` to
create the household inventory table. Apply
`supabase/migrations/20261121023244_create_expenses.sql` to enable expenses.
The backend does not automatically apply
migrations or create tables.
Hibernate is configured to validate mapped schema.

Household, inventory, and expense table access goes through the authenticated Java API.
The migrations enable RLS and revoke direct browser Data API access to those
tables.

### Current API

Household endpoints require `Authorization: Bearer <Supabase access token>`.

| Method | Endpoint | Behavior |
| --- | --- | --- |
| `GET` | `/api/households` | Lists households the current user belongs to |
| `GET` | `/api/households/{id}` | Returns details for a household the current user belongs to |
| `GET` | `/api/households/{id}/members` | Returns display names for members of a household the caller belongs to |
| `POST` | `/api/households/{id}/invites` | Owner creates an email-addressed roommate invitation |
| `POST` | `/api/households/invites/accept` | Accepts a valid invitation for the caller’s confirmed email |
| `GET` | `/api/households/{id}/balances` | Returns amounts owed, owed to, and net for each member |
| `GET` | `/api/households/{id}/bills` | Lists the current user's unpaid expense shares, including remaining amounts after reimbursements |
| `GET` | `/api/households/{id}/activity` | Lists household expense creations and recorded reimbursements, newest first |
| `POST` | `/api/households` | Creates a household and adds its creator as a member |
| `GET` | `/api/households/{id}/inventory` | Lists household inventory items |
| `POST` | `/api/households/{id}/inventory` | Adds an item with its starting quantity |
| `PATCH` | `/api/households/{id}/inventory/{itemId}/quantity` | Adds or removes one item from stock (`delta` is `1` or `-1`) |
| `GET` | `/api/households/{id}/shopping` | Lists shopping items for the selected household |
| `POST` | `/api/households/{id}/shopping` | Adds an item and attributes it to the authenticated member |
| `PATCH` | `/api/households/{id}/shopping/{itemId}` | Sets the item's checked state |

Household details include `id`, `name`, `ownerUserId`, `memberUserIds`, and `createdAt`.
The details endpoint returns `401` without a valid Supabase token and `404` for both
missing households and households the caller does not belong to. Invalid UUIDs return `400`.

Example create request body:

```json
{ "name": "Our apartment" }
```

### Shopping list

Apply [the shopping list migration](supabase/migrations/20261201002326_create_shopping_items.sql)
before enabling the shared list. Adding an item takes a client-generated UUID in
`id`, a `name`, and an optional `category`. Reuse the same ID and fields when
retrying. Checking an item on or off sends `{"checked":true}` or `{"checked":false}`.

### Household expenses

On the [Expenses page](fairshare_site/expenses.html), select **+** to record an
expense. All members of the active household are included in an equal split by
default. Uncheck anyone who did not share the expense, including yourself if
applicable. Choose **By weight** to give each included roommate a whole-number
weight from 1 to 1000. A weight of 2 counts twice as much as a weight of 1.
Open **View split** to see what was repaid and what remains owed. The original
payer records a reimbursement after receiving it outside FairShare. Guest
expenses are stored in the current browser.

All routes require a Supabase bearer token and current household membership.
Paths below are relative to `/api/households/{householdId}/expenses`.

| Method | Path | Behavior |
| --- | --- | --- |
| `POST` | Collection | Creates an expense and its shares together. Returns `201` and a `Location` header. |
| `GET` | Collection | Lists expenses newest first by purchase date. Accepts `limit` (default 20, maximum 100) and `offset` (default 0). |
| `GET` | `/{expenseId}` | Returns the expense, original amount, shares, and outstanding amounts. |
| `POST` | `/{expenseId}/shares/{memberId}/payments` | The original payer records a reimbursement and receives the updated expense. |

To create an expense split equally among current members, send:

```json
{"description":"Groceries","amount":42.50,"spentOn":"2026-11-20"}
```

Amounts are USD with up to two decimal places. The authenticated caller is the
payer. The date defaults to the current UTC date. Equal splits distribute leftover
cents one at a time in household join order, with member IDs breaking ties.
For a custom split, include a nonempty `shares` array of objects with `userId`
and positive `amount` fields. Each user must belong to the household and may appear
once. Shares must add up to the expense amount.

To specify who is included, send a `participants` array in place of `shares`.
Each entry contains a household member's `userId` and an optional `weight`, which
defaults to 1. Leftover cents go to the largest fractional shares, with ties
resolved in household join order and then by member ID.

Each share includes its original `amount` and its `outstandingAmount`. The payer's
own share is covered automatically. The expense's `outstandingAmount` sums the
remaining reimbursements across shares. Send a positive amount and a client-generated
UUID to record a full or partial reimbursement:

```json
{"paymentId":"5bf42ac8-4d23-4a2b-8f8f-2f6773df7408","amount":12.50}
```

Reuse the same payment ID when retrying against the same share. The server returns
the current expense without recording the payment again. A payment above the
outstanding amount or reuse of a payment ID on that share with a different amount
returns `409`. Other household members get `403` when attempting to record a payment.
Missing or inaccessible households, expenses, and shares return `404`.

Bills and activity use the same expense and reimbursement tables. Both list routes
accept `limit` (default 20, maximum 100) and `offset` (default 0). Bills disappear
when fully repaid. Activity uses the time an expense or reimbursement was recorded,
so a backdated purchase still appears when it was added to FairShare.

### Build and tests

From `fairshare-backend/`:

```sh
./mvnw clean verify
```

This runs the existing tests and packages an executable JAR in `target/`.
Tests use an isolated H2 database and mocked Auth responses; they do not require
production database credentials or call Supabase.

## Deployment on Vercel

Use separate Vercel projects connected to this repository.

### Frontend project

- Root Directory: `fairshare`.
- Framework preset: Vite.
- Build command: `npm run build`.
- Output directory: `dist`.

Set `VITE_API_BASE_URL` to the Java backend origin before building the frontend.
Never include database credentials in browser code.

### Backend project

1. Set Root Directory to `fairshare-backend` so Vercel detects
   `Dockerfile.vercel` and uses the correct build context.
2. Configure the backend environment variables listed above.
3. Set `PORT=8080` so Vercel routes traffic to Spring Boot's listening port.
4. Set `APP_ALLOWED_ORIGINS` to the deployed frontend origin.
5. Apply the required database migrations, deploy, and use the backend project's
   stable production URL for frontend API calls.

`Dockerfile.vercel` runs the Maven build and tests, then copies the executable
JAR into a Java 21 runtime image. The application runs without root privileges.
Database credentials are supplied at runtime, never baked into the image.
Use separate test database/Auth settings for preview deployments.

See [Vercel's container deployment guide](https://vercel.com/blog/dockerfile-on-vercel).

### Updates

Edit code, run the relevant build or tests, and commit and push to the connected
repository. Branch pushes create preview deployments; pushes or merges to the
configured production branch update the live application.

Vercel rebuilds the backend image using the same Dockerfile. Edit that file when
build or runtime requirements change, such as a Java upgrade or a new system
dependency. Apply database migrations separately before deploying code that
requires a new schema.

### Testing the backend container locally

From `fairshare-backend/`, with Docker running:

```sh
docker build -f Dockerfile.vercel -t fairshare-backend .
docker run --rm -p 8080:8080 --env-file .env fairshare-backend
```

Create an uncommitted `.env` file with the backend variables listed above and
`PORT=8080`. Docker ignore rules exclude it from the build context.


## Supabase authentication endpoints

The backend delegates account creation, password verification, and token lifecycle
management to Supabase Auth. It does not store passwords or create local sessions.
The existing `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` settings configure Auth;
no additional database migrations are needed. Never use a service-role or secret key.

| Method | Endpoint | Request | Success |
| --- | --- | --- | --- |
| POST | `/api/auth/signup` | `{ "email": "person@example.com", "password": "a strong password" }` | `201`, user and optional tokens |
| POST | `/api/auth/login` | Same as signup | `200`, user and tokens |
| POST | `/api/auth/refresh` | `{ "refresh_token": "..." }` | `200`, rotated tokens |
| GET | `/api/auth/me` | `Authorization: Bearer <access_token>` | `200`, user UUID and email |
| POST | `/api/auth/logout` | `Authorization: Bearer <access_token>` | `204`, revokes current session's refresh tokens |

Login and refresh return `user`, `access_token`, `refresh_token`, `token_type`,
`expires_in`, and `expires_at`. The user's `id` is their Supabase UUID. Signup returns
null token fields when email confirmation is required: show a check-your-email
message and let the user log in after confirming. FairShare currently requires email
confirmation. Configure Site URL and redirects in Supabase for confirmation emails.
Supabase controls password policy and duplicate-registration behavior.

Clients send access tokens in Authorization headers. They must manage token storage,
refresh before expiry, and replace both tokens after refresh. Serialize refresh
requests because refresh tokens rotate. Clear local tokens after logout. Existing
access tokens may remain valid until expiry after logout. No CSRF endpoint or
session cookie is used. `GET /api/auth/me` validates tokens using Supabase's `/user`
endpoint; existing household endpoints retain their own Supabase identity checks.

Invalid input returns `400`, authentication failure `401`, forbidden requests `403`,
rate limits `429`, and upstream service failures `503` (malformed responses `502`).
Responses exclude passwords and editable user metadata. The existing CORS
configuration also applies to these endpoints. The shared HTML forms call these endpoints.

Auth tests mock Supabase REST responses; they do not create real accounts.
See [Supabase password authentication](https://supabase.com/docs/guides/auth/passwords).


## Roommate invitations

Apply `supabase/migrations/20261021230445_create_household_invites.sql` to the intended
Supabase database before calling the invitation endpoint. This migration adds only
an invitation table, enables RLS, and denies browser Data API access, matching the
existing household architecture. The backend does not apply it automatically.

`POST /api/households/{id}/invites` requires a Supabase bearer token and JSON:

```json
{ "email": "roommate@example.com" }
```

Only an owner who is still a member can create an invitation. A successful `201`
response includes `id`, `householdId`, normalized `email`, `code`, `createdAt`, and
`expiresAt`. Codes contain 256 bits of secure randomness, expire after seven days,
and are returned only at creation. The database stores only a SHA-256 hash of the
code. Treat the returned code as a secret when sharing it with the intended roommate.

An active invitation for the same household/email returns `409`. Reissuing an
expired invitation rotates its code and resets its expiry. Ordinary members get
`403`; nonmembers and missing households get `404`; missing/invalid authentication
gets `401`. Malformed IDs or missing/invalid email bodies return `400`.

In the app, open **Manage households** and create an invitation for your roommate's
email. Copy the link and share it directly. After opening the link, the roommate
can sign in or create an account, confirm their email, and sign in on the same
browser to resume the invitation. They can also reopen the original link.

`POST /api/households/invites/accept` takes `{"code":"..."}`. The API verifies the
recipient's confirmed email and accepts the invitation in the same transaction as
adding the membership. After acceptance, the app switches to the shared household.
Any previous household remains available in **Manage households**.


## Connected login and signup pages

Run the Java backend on port 8080 and `npm run dev` in `fairshare/`. The Vue landing
page opens `/login.html` and `/signup.html`. Vite serves the canonical pages from
`fairshare_site/` and includes them in the production build. For signed-in users,
Dashboard, Inventory, Expenses, and Balances use the active household. If the
account has no households, the app opens the create or join screen. Guest inventory
is saved locally in the browser.

Forms call `POST /api/auth/login` and `POST /api/auth/signup` as JSON. Signup checks
matching passwords and forwards first/last names as Supabase display metadata.
It shows a confirmation-email message when Supabase returns no session, and opens
the dashboard when signup or login returns a session, unless an invitation is pending.

For separate frontend/backend deployments, set `VITE_API_BASE_URL` to the HTTPS
Java backend origin **before building**, and include the frontend origin in the
backend's `APP_ALLOWED_ORIGINS`. See `fairshare/.env.example`. When blank, API
requests use the frontend origin; Vite's dev server proxies `/api` to localhost:8080.
For standalone `fairshare_site/` hosting, fill the `fairshare-api-base` meta tag in
each page that uses the API with your backend origin, or reverse-proxy `/api` to
the backend.

Sessions use `sessionStorage` by default and `localStorage` when Remember me is
checked. Only the user, tokens, and expiry are saved; passwords are never stored or
placed in a URL. Household pages use the refresh endpoint before loading if the
session is about to expire. The API validates the bearer token and household
membership on every household request.

Run `npm test` and `npm run build` in `fairshare/`, and `./mvnw test` in
`fairshare-backend/`. UI verification uses an isolated mock Supabase service and
never creates a real account or sends email.
