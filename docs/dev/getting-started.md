# Getting started

How to set up a development machine for the MediBooker v2 monorepo and how the repository checks work. On Windows, read [windows.md](windows.md) as well.

## Run everything in Docker

You need Docker Desktop and Node.js 26, nothing else: no `pnpm install`, no `.env` by hand.

- Windows: double-click `medibooker.cmd`, or run it in a terminal.
- Linux and macOS: `./medibooker.sh`.

It first asks for the mode, then shows the list: build, start, stop, restart, links, status, health, logs, a shell, the database (migrate, demo data, psql, reset), tests, clean-up and the practice (its first manager, a new practice, the demo accounts). Entries that delete data ask first. One entry also runs directly, for example `medibooker.cmd prod up` or `medibooker.cmd dev logs api`; `--dry-run` only prints the commands.

| | `1` dev | `2` prod |
|---|---|---|
| Stack | `compose.dev.yaml`, project `medibooker-dev` | `compose.prod.yaml`, project `medibooker-prod` |
| Runs | The sources with live reload, Swagger | The built images, read-only, behind the proxy |
| Environment file | `.env`, copied from `.env.example` when missing | `.env.prod`, written with random secrets on the first start |
| Practice page (after "Demo-Daten einspielen" the demo practice al-noor is the installation's practice, at the root: [ADR 0016](../adr/0016-one-installation-per-practice.md)) | <http://localhost:3000/ar>, <http://localhost:3000/en> | <http://localhost:8080/ar>, <http://localhost:8080/en> |
| Backend | <http://localhost:3001/api/v1/public/practices/al-noor> | <http://localhost:8080/api/v1/public/practices/al-noor> |
| Swagger | <http://localhost:3001/api/docs> | Off; on with `OPENAPI_UI_ENABLED=true` in `.env.prod`: <http://localhost:8081/api/docs> |
| Health | <http://localhost:3001/health/live>, <http://localhost:3001/health/ready>, <http://localhost:3000/healthz> | <http://localhost:8081/health/live>, <http://localhost:8081/health/ready>, <http://localhost:8082/healthz> |
| E-mails (Mailpit: nothing leaves this machine until a mail server is entered) | <http://localhost:8025> | <http://localhost:8083> |
| Files | Azurite: <http://localhost:10000/devstoreaccount1>, answers only signed requests | An Azure account once "Azure-Speicher eintragen" has run; none before |
| Database | `localhost:5432` | Only inside its Docker network |

The two stacks share nothing and publish different ports, so both can run at once. Prod is the production build on this machine, not a deployment: the installations will run on a Hostinger VPS, deployed only once every feature is done (the user's decision of 2026-12-01; [ADR 0010](../adr/0010-container-images-and-delivery.md), OPS01).

- **Live reload in dev:** "Starten mit Live-Reload" stays in the foreground and syncs every change into the containers; the web page updates at once, the API restarts in about five seconds. Strg+C ends only the watching: the containers keep running. A change of `pnpm-lock.yaml` or of a shared package rebuilds the image.
- **An installation starts empty** (the user's wish of 2026-12-01): neither stack fills anything on its own, so the practice page and the backend link answer 404 until a practice exists. "Demo-Daten einspielen" adds the synthetic practices `al-noor` and `lindenhof` with services, opening and working hours, doctors, pictures (al-noor also a logo and two photos of doctors, one of which still waits for its doctor; drawings and generated portraits, no real room or person), their demo accounts (in each practice one with practice management, the doctors and (al-noor) one of the practice team, every address `…@<practice>.example.test`, confirmed) and 20 invented patients each with their appointments. This one entry is enough: it builds, fills the databases, starts the stack and makes the doctors' free times. In dev it builds everything from the current sources; in prod only the demo data, and the stack starts with the images it has, so after a change of the code run "Images bauen" first. What is there already stays as it is, so it can run again and also completes an older demo practice. It ends with who can sign in, where, and with which password; "Zugangsdaten aller Demo-Konten anzeigen", the entry behind it, shows that list again. The passwords derive from `DEV_SECRET_SEED`: none is in git, a pipeline leaves the list out, and the same `.env` always gives the same. With the default seed of `.env.example` anyone with the repository can compute them, like the dev stack's other keys: never make the dev stack reachable from outside this machine (no tunnel, no other port binding), for example to show it to a client. Each account of the team sets up its authenticator app at its first sign-in; a patient's account needs none.
- **The demo patients:** 14 of the 20 have an account for the patient portal, 6 are kept by the team without one. Together they have about 115 appointments in each practice: the last 40 working days (completed, missed, cancelled, moved, each with its rows in the audit log), today's, and the next 18 working days; one patient has just joined and booked nothing yet. Where the practice is closed on the day of the fill, the next working day has the full list (al-noor closes on Friday and Saturday). The days are counted from the day of the fill and do not move on: for fresh ones use "Datenbank zurücksetzen" and fill again.
- **Which practice:** the dashboard and the patient portal show the installation's practice (`PRACTICE_SLUG`, without one `al-noor`), so the accounts of `lindenhof` need `PRACTICE_SLUG=lindenhof`. "Datenbank zurücksetzen" starts empty again.
- **Real e-mails:** "Mailserver eintragen" asks for the mailbox, who may receive real e-mails and the password, which it does not show. It writes `SMTP_URL`, `MAIL_FROM` and `MAIL_ALLOWED_RECIPIENTS` into the stack's gitignored environment file and creates the API anew; `.env` also drives `pnpm dev`. Only the listed addresses get anything: only the team's own until the processor contract exists (RT-91). "Test-E-Mail senden" then proves it at once, and "Mailserver austragen" goes back to Mailpit. With a real server the smoke test leaves out its test sign-ups. Links in the e-mails still lead to this machine until a deployment sets `PUBLIC_WEB_URL`. Enter the password in PowerShell or cmd: Git Bash's own terminal would show it, so the menu refuses there.
- **New practice:** "Praxis anlegen" asks for the practice's address name (`PRACTICE_SLUG`, for example `praxis-mueller`), its market (`SA`, `DE`, …), the languages it offers out of the product's (`ar`, `de`, `en`; for `DE` it suggests `de,en`, for `SA` `ar,en`), its name in each of them, its time zone (suggested by the market) and its default language, and runs `medibooker-db practice create --locales … --name <locale>=<name> …`: the practice of a new installation, empty and unpublished. It then offers to write `PRACTICE_SLUG` into the stack's environment file; "Starten" brings it to the API and the web. Next: the first person with practice management (below), who fills services, opening hours and working hours in the dashboard.
- **Practice team:** "Konto für die Praxisverwaltung freischalten (bestätigte E-Mail-Adresse)" asks for the e-mail address of an account that exists and whose address is confirmed, and gives it the practice team's role with practice management in the installation's practice (`PRACTICE_SLUG`, D17). That person then opens `/<language>/dashboard`, signs in, sets up an authenticator app with the QR code, and manages everyone else on the team page (`/<language>/dashboard/team`): base role, practice management, the linked doctor, deactivating, and resetting a lost authenticator app. By hand in the API container: `node dist/cli/staff-role.js <address> [STAFF|DOCTOR|NONE] [MANAGE] [<doctor id>]`; only the address means `STAFF MANAGE`, `NONE` ends the membership.
- **Files:** dev keeps them in Azurite on this machine, with the account Microsoft publishes for the emulator. "Datei-Speicher prüfen" stores, signs, reads and removes a test file through the running API. Prod has no emulator: "Azure-Speicher eintragen" asks for the connection string of an Azure storage account, which it does not show, writes it into `.env.prod` and creates the API anew; until then the API runs without file storage ([ADR 0015](../adr/0015-object-storage.md)), the dashboard says that nothing can be uploaded, and the demo data come without pictures.
- **Clean-up:** "Cache des Projekts leeren" deletes `.turbo`, `.next`, `dist`, `coverage` and `reports`. The menu can also delete `node_modules`: Docker does not need it, but the git hooks, the editor and every `pnpm` command do, so `pnpm install` brings it back.

The rest of this page sets up the toolchain on the host, which commits and `pnpm verify` need.

## Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node.js | 26.13.0 | The only supported runtime for development, CI and Docker (`.node-version`, `engines.node` `^26.13.0`). fnm picks it up from `.node-version`. |
| pnpm | 12.16.1 | Install it directly with `npm install -g pnpm@12.16.1`, not through corepack. `packageManager` in `package.json` pins it. |
| Git | recent (tested with 2.55) | On Windows: Git for Windows, which includes Git Bash. |
| gitleaks | the version of the [install lines](#install-gitleaks), which CI pins too | **Required.** The pre-commit hook and `pnpm verify` fail without it. See [Install gitleaks](#install-gitleaks). |
| Docker Desktop | current | **Required for database work** (since F04): the local database (`pnpm db:up`, [Databases](#databases)) and the integration tests (`pnpm test:integration`, Testcontainers). Also to lint the workflows locally ([Continuous integration](#continuous-integration)). `pnpm test` and `pnpm verify` need no Docker. On Windows see [windows.md](windows.md#docker-desktop). |

### Install gitleaks

Install the release binary and check its SHA-256 checksum, or use a package manager. The version in the two install lines below is the one that CI pins in `.github/actions/gitleaks/action.yml`; Renovate moves all three together, and `scripts/ci-config.test.ts` fails when they differ. Afterwards, open a new terminal and run `gitleaks version`; it must print that version (or a later one) in every shell you commit from, including Git Bash. If you ran `pnpm test` before, run `pnpm test --force` once: a test run without gitleaks is cached with the rule cases skipped.

**Windows** (PowerShell, as a normal user). Either `scoop install gitleaks` or `choco install gitleaks`, or the release zip. Paste the whole block at once: it stops at the first error, so a file with a wrong checksum is never installed.

```powershell
& {
  $ErrorActionPreference = 'Stop'
  $version = '8.30.1'
  $base = "https://github.com/gitleaks/gitleaks/releases/download/v$version"
  $zip = "gitleaks_${version}_windows_x64.zip"
  Invoke-WebRequest "$base/$zip" -OutFile "$env:TEMP\$zip" -UseBasicParsing
  Invoke-WebRequest "$base/gitleaks_${version}_checksums.txt" -OutFile "$env:TEMP\gitleaks_checksums.txt" -UseBasicParsing
  $expected = ((Select-String -Path "$env:TEMP\gitleaks_checksums.txt" -SimpleMatch $zip).Line -split '\s+')[0]
  $actual = (Get-FileHash "$env:TEMP\$zip" -Algorithm SHA256).Hash.ToLower()
  if ($actual -ne $expected) { throw 'Checksum mismatch: do not use this file.' }
  Expand-Archive "$env:TEMP\$zip" -DestinationPath "$env:TEMP\gitleaks-$version" -Force
  New-Item -ItemType Directory -Force "$env:USERPROFILE\.local\bin" | Out-Null
  Copy-Item "$env:TEMP\gitleaks-$version\gitleaks.exe" "$env:USERPROFILE\.local\bin\"
}
```

Then add `%USERPROFILE%\.local\bin` to your user `Path` (Settings, System, About, Advanced system settings, Environment Variables).

**macOS:** `brew install gitleaks`

**Linux** (x64; use the `linux_arm64` archive on ARM). The last three steps are chained with `&&`, so a failed checksum check stops the install:

```sh
version=8.30.1
base="https://github.com/gitleaks/gitleaks/releases/download/v$version"
curl -sSfLO "$base/gitleaks_${version}_linux_x64.tar.gz"
curl -sSfLO "$base/gitleaks_${version}_checksums.txt"
grep " gitleaks_${version}_linux_x64.tar.gz$" "gitleaks_${version}_checksums.txt" | sha256sum -c - &&
  tar -xzf "gitleaks_${version}_linux_x64.tar.gz" gitleaks &&
  install -D -m 0755 gitleaks ~/.local/bin/gitleaks
```

## Install

From the repository root:

```sh
pnpm install
```

This installs all workspace packages and, through lefthook's install script, the git hooks in `.git/hooks`. If the hooks are missing or out of date (`pnpm verify` tells you), run `pnpm exec lefthook install`.

## Local environment

The workspace has one environment file for local development: `.env` in the repository root. Create it once from the committed template:

```sh
cp .env.example .env
```

- `.env` is gitignored; never commit it. `.env.example` holds placeholders and defaults only, with one comment per variable, and is the list of every variable (rules in [02-api.md §7](../architecture/02-api.md#7-configuration)).
- Outside production the API loads the root `.env` itself (`apps/api/src/config/load-env.ts`). There is no `.env` in `apps/api`.
- With `pnpm dev`, set every value in `.env`. `pnpm dev` runs the API through Turborepo, whose strict environment mode passes only `CI` and `NODE_ENV` from your shell, so `PORT=3002 pnpm dev` or `HOST=127.0.0.1 pnpm dev` changes nothing. A value set in the shell reaches the API, and wins over `.env`, only when you start the API directly: `PORT=3002 pnpm --filter @medibooker/api dev` or `pnpm --filter @medibooker/api start`.
- The API refuses to start with an invalid environment. It prints one line per invalid variable, with the variable name and the reason, never the value, and exits with code 1. `APP_ENV` has no default: without `.env`, the API started by `pnpm dev` exits at once with `APP_ENV (invalid_value)`, and the watcher waits for a change.
- `.env.example` sets `HOST=127.0.0.1`, so the development API is not reachable from the local network.
- **The database part** (since F04) serves the compose database and the database tools as well:
  - The four passwords of the compose cluster (`POSTGRES_PASSWORD`, `PLATFORM_OWNER_PASSWORD`, `PLATFORM_APP_PASSWORD`, `PROVISIONER_PASSWORD`) are `changeme-…` placeholders, and each is repeated in the URLs that use it: `PLATFORM_DATABASE_URL` (the API, as `platform_app`), `PLATFORM_MIGRATION_URL` (`platform_owner`), `PROVISIONER_DATABASE_URL` (`medibooker_provisioner`), and `DATABASE_ADMIN_URL`, `PRACTICE_MIGRATION_URL` and `SHADOW_DATABASE_URL` (the cluster superuser `postgres`). The database listens on `127.0.0.1` only. If you change a password, change it in its URLs too, before the first `pnpm db:up`: the cluster keeps the passwords of its first start until `docker compose down -v` removes its volume.
  - `SECRET_STORE=dev` with `DEV_SECRET_SEED`: every practice's database passwords derive from the seed (local and CI only). After a change of the seed the existing practice roles keep their old passwords; start over with `pnpm db:reset && pnpm db:seed`.
  - `medibooker-db`, both Prisma configs and the seed read this root `.env` themselves. A variable set in your shell wins over `.env`; `pnpm db:migrate`, `pnpm db:seed` and `pnpm db:reset` pass the database variables through Turborepo (`passThroughEnv`).
  - The keys at the end of `.env.example`, below the comment that names docker compose, `medibooker-db` and the Prisma CLI, are never read by the API.

## Run the API

```sh
pnpm dev
```

`pnpm dev` runs the Turborepo `dev` task, today only `nest start --watch` in `apps/api`: it compiles with SWC, serves on <http://localhost:3001> and restarts after every change. Check it with `curl -s localhost:3001/health/live`, which prints `{"status":"ok"}`. In Windows PowerShell, `curl` is an alias of `Invoke-WebRequest`; call the real curl there: `curl.exe -s http://localhost:3001/health/live`. Versioned routes live under `/api/v1`; every route without `@Public()` answers 401 until authentication exists. Stop it with Ctrl+C; for a server started in the background on Windows, see [windows.md](windows.md#stop-a-dev-server-started-in-the-background).

- Since F04 the API checks the platform database right after it starts listening: run `pnpm db:up && pnpm db:migrate` first ([Databases](#databases)). Without a reachable platform database it writes one fatal log line and exits with code 1. `curl -s localhost:3001/health/ready` prints `{"status":"ok"}` once the platform database answers and is migrated.
- Logs are JSON lines. For readable logs set `LOG_PRETTY=true` in `.env` (never in production).
- `pnpm build` compiles every app (`nest build` writes `apps/api/dist`); `pnpm --filter @medibooker/api start` runs the built API.
- `pnpm --filter @medibooker/api test` runs the API's unit and HTTP tests with coverage; it fails below the coverage thresholds ([06 §8](../architecture/06-testing.md#8-coverage-gates)). The HTTP tests need no Docker and no network service. A direct run like this one does not go through Turborepo: after a fresh clone or a schema change, run `pnpm --filter @medibooker/api db:generate` first, which needs no database. `pnpm dev`, `pnpm test` and the other Turborepo commands generate the Prisma clients themselves.

## Databases

Since F04 the API needs PostgreSQL: one platform database and one database per practice ([ADR 0005](../adr/0005-multi-tenancy.md)). Locally they all run in the compose service `db`, so Docker Desktop must be running. There is no other way: no `prisma dev` fallback and no `prisma db push`.

```sh
pnpm db:up && pnpm db:migrate && pnpm db:seed
```

- `pnpm db:up` starts `db` (PostgreSQL 18.6 on `127.0.0.1:5432`) and waits until it is healthy. On its first start, `infra/local/postgres/init/01-cluster.sh` creates the cluster roles `platform_owner`, `platform_app` and `medibooker_provisioner` and the platform database `medibooker_platform`, with the passwords from `.env`.
- `pnpm db:migrate` runs `medibooker-db migrate all`: the platform migrations as `platform_owner`, then the migration runner for every practice database. It prints JSON lines only, one per practice and a summary, and exits with 1 when anything failed.
- `pnpm db:seed` provisions the seed practices `al-noor` and `lindenhof` as their own databases through the real provisioning code, as `medibooker_provisioner`, adds their demo accounts and 20 patients with appointments each, registers their slugs and keeps a migrated `practice_template` for test fixtures. A second run changes nothing. Their pictures come only with the two `STORAGE_*` lines of `.env.example` and a running Azurite; without them the summary says `"pictures":null`, and a later run with them adds the pictures. `pnpm --filter @medibooker/api db:demo-accounts` lists the demo accounts with their passwords (never in a pipeline).
- Check the result:

  ```sh
  docker compose -f compose.dev.yaml exec -T db psql -U postgres -lqt
  ```

  It lists `medibooker_platform`, the two `practice_…` databases and `practice_template` (`-T`: no terminal, which Git Bash needs).
- `pnpm db:reset` starts over (local and CI only): it drops every practice database, `practice_template` and the practice roles, recreates the platform database and migrates it. Run `pnpm db:seed` afterwards. `docker compose down -v` removes the container and its volume as well.
- `node apps/db-migrate/src/cli.ts verify` compares every practice database with the practice schema and checks its access list; exit code 2 means drift or a wrong ACL.
- `pnpm test:integration` runs the API's integration tests against a PostgreSQL container of their own (Testcontainers, the image that `compose.dev.yaml` pins), not against the compose database. Run it before a commit that changes database code; CI runs it in the job `integration`.

### Author a migration

Schema changes are reviewed SQL migrations ([02 §9](../architecture/02-api.md#authoring-migrations), ADR 0005 §6).

1. Once, create the authoring and the shadow database of `prisma migrate dev`. Prisma 7.10.1 does not create a shadow database that `SHADOW_DATABASE_URL` names; it fails with P1003.

   ```sh
   docker compose -f compose.dev.yaml exec -T db psql -U postgres -c 'CREATE DATABASE practice_authoring' -c 'CREATE DATABASE practice_shadow'
   ```

2. Change `apps/api/prisma/practice/schema.prisma` or `apps/api/prisma/platform/schema.prisma`, then create the migration without applying it. Pass the arguments without a `--` in front: pnpm 12 would hand it to the script.

   ```sh
   pnpm --filter @medibooker/api db:migrate:dev:practice --name <name>
   pnpm --filter @medibooker/api db:migrate:dev:platform --name <name>
   ```

   The practice command works on `practice_authoring` as the cluster superuser, the platform command on the local `medibooker_platform` as `platform_owner`; both use `practice_shadow`.
3. Edit the new `migration.sql` by hand:
   - It starts with the transaction header and ends with `COMMIT;`:

     ```sql
     BEGIN;
     SET LOCAL lock_timeout = '3s';
     SET LOCAL statement_timeout = '60s';

     -- the statements

     COMMIT;
     ```

   - Every `DROP`, `RENAME` and type change carries a `-- contract` comment and ships one release after the code stopped using the object (expand, then contract).
   - `CONCURRENTLY` and a longer timeout need an `-- exception: <reason>` comment.
   - A practice migration grants to its database's own app role only through `EXECUTE format('…', app_role())`, never to a role by name.
   - Add by hand what Prisma cannot express: CHECK and EXCLUDE constraints, grants and default privileges, extensions.
4. `pnpm check:migrations` checks these rules; `pnpm verify` and CI's `quality` job run it too. Then `pnpm db:migrate` applies the migration locally, and `pnpm db:seed` refreshes `practice_template`; `pnpm --filter @medibooker/api db:generate` regenerates the Prisma clients (Turborepo also runs it before the API's build, lint, typecheck and tests in `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm verify`).
5. A migration that was applied anywhere is never edited; write a new one.

## Commands

Run every command from the repository root.

| Task | Command |
|---|---|
| Install dependencies and the git hooks | `pnpm install` |
| Install exactly from the lockfile (CI) | `pnpm install --frozen-lockfile` |
| Create the local environment file (once) | `cp .env.example .env` |
| Dev server: the API on <http://localhost:3001>, restarts on change | `pnpm dev` |
| Build | `pnpm build` |
| Lint all packages and the repo scripts | `pnpm lint` |
| Typecheck | `pnpm typecheck` |
| Unit tests (Vitest) | `pnpm test` |
| API tests with coverage | `pnpm --filter @medibooker/api test` |
| Generate the Prisma clients (no database needed) | `pnpm --filter @medibooker/api db:generate` |
| Start the local database (Docker Desktop must run) | `pnpm db:up` |
| Migrate the platform database and every local practice database | `pnpm db:migrate` |
| Provision the seed practices with their team and patients, and `practice_template` (after `pnpm db:migrate`) | `pnpm db:seed` |
| Start the local databases over (local and CI only; then `pnpm db:seed`) | `pnpm db:reset` |
| Integration tests against PostgreSQL in Testcontainers (Docker) | `pnpm test:integration` |
| Check the migration rules (also run by `pnpm verify` and CI `quality`) | `pnpm check:migrations` |
| Check schema drift and database ACLs of every practice | `node apps/db-migrate/src/cli.ts verify` |
| Format all files | `pnpm format` |
| Check formatting only | `pnpm format:check` |
| Everything before a commit, after `git add`: hook check, secret scan of the staged changes, formatting, the lockfile dedupe check, the migration check, lint, typecheck, tests, build | `pnpm verify` |
| One package only | `pnpm --filter @medibooker/eslint-config test` |
| Ignore the Turborepo cache | `pnpm lint --force` |
| Check the `.gitleaksignore` pin | `node scripts/scan-secrets.ts pin` |
| Scan the full git history for secrets, as CI does | `node scripts/scan-secrets.ts history` |

The e2e commands arrive with the web item. The database commands need Docker Desktop ([Databases](#databases)), and so do linting the workflows and validating `renovate.json` ([Continuous integration](#continuous-integration)).

## Repository layout

| Path | Content |
|---|---|
| `apps/` | The applications: `api` (NestJS 12, `@medibooker/api`, with the Prisma schemas of the platform and practice databases in `prisma/`) and `db-migrate` (`@medibooker/db-migrate`, the database lifecycle CLI `medibooker-db` and the test helpers `./testing`); web and mobile follow. |
| `packages/` | Shared packages: `@medibooker/tsconfig`, `@medibooker/eslint-config`. |
| `infra/local/` | Local infrastructure: `postgres/init/01-cluster.sh`, which creates the cluster roles and the platform database on the compose database's first start. |
| `compose.dev.yaml`, `compose.prod.yaml` | The two Docker stacks ([07 §2](../architecture/07-docker-ci-cd.md#2-compose-for-local-development)). Without a profile the first starts only the database. |
| `medibooker.cmd`, `medibooker.sh` | The control menu of both stacks ([above](#run-everything-in-docker)). |
| `scripts/` | Repo scripts behind the git hooks, the CI secret scans (`scan-secrets.ts`) and the migration check (`check-migrations.ts`), with their tests. Run by Node directly (TypeScript type stripping). |
| `.github/` | CI: the workflows, the composite actions `setup` and `gitleaks`, the actionlint configuration and the pull request template. `renovate.json` at the root configures Renovate. |
| `docs/` | Product docs (`docs/product`), architecture (`docs/architecture`), decision records (`docs/adr`) and these developer docs (`docs/dev`). |

v1, the university project that v2 replaces, was removed on 2026-11-02 and is only in the git history. v2 shares no code with it.

## Commit messages

Every commit message starts with a header in the [Conventional Commits](https://www.conventionalcommits.org/) format:

```text
<type>(<scope>)!: <summary>
```

- `type` is one of `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `build`, `ci`, `chore`, `revert`.
- `scope` is optional, lowercase kebab-case, for example `api`, `web`, `repo` or `eslint-config`.
- `!` is optional and marks a breaking change.
- The header has at most 72 characters and does not end with a period.
- When a body follows, the second line is empty. Trailers such as `Co-Authored-By:` go at the end.

Examples:

```text
chore(repo): add tooling
feat(api)!: drop the v0 routes
fix(web): keep the practice time zone when rescheduling
docs(adr): record the toolchain and version policy
```

Headers that git writes itself are accepted as they are: `Merge ...`, `Revert "..."`, `fixup! ...`, `squash! ...` and `amend! ...`.

## Git hooks

lefthook installs these hooks (configuration in `lefthook.yml`):

| Hook | Check | What to do when it fails |
|---|---|---|
| pre-commit | Prettier checks the staged files. It never rewrites or re-stages anything. | Run `pnpm format`, review the changes and stage them. |
| pre-commit | gitleaks scans the staged changes for secrets (`scripts/run-gitleaks.ts`), after checking that `.gitleaksignore` matches its pinned list. It fails closed: without gitleaks, or with a changed `.gitleaksignore`, the commit is blocked. | See [Secret scanning](#secret-scanning). |
| commit-msg | The message follows the [commit convention](#commit-messages) (`scripts/check-commit-msg.ts`). | Fix the message; git keeps it in `.git/COMMIT_EDITMSG`. |

Never bypass the hooks: no `git commit --no-verify` and no `LEFTHOOK=0` on a development machine. Only CI sets `LEFTHOOK=0`, because it runs the same checks itself; `pnpm verify` fails while `LEFTHOOK=0` or `false` is set outside CI. The hooks call `node` directly (no pnpm), so they also work in Git's `sh` on Windows.

The hooks fail closed as well:

- When an installed hook cannot find lefthook, for example after `node_modules` was deleted, the commit stops with "Can't find lefthook in PATH" and "Operation is aborted due to lefthook settings". Run `pnpm install`, then commit again. Ignore the hint about `--no-verify` in that message.
- A lefthook older than 2.2.2 that comes first on `PATH` fails instead of running the hooks.
- `pnpm verify` first checks that the hooks are installed and match `lefthook.yml` (`scripts/check-hooks.ts`). If not, run `pnpm exec lefthook install`.
- Local overrides (`lefthook-local.yml`) are gitignored. Never use one to turn off a hook.

## Secret scanning

`.gitleaks.toml` extends the default gitleaks rules with one rule, `medibooker-password-assignment`, because the defaults miss plain password assignments. It looks at keys that end in `password`, `passwd`, `passphrase`, `pwd` or `secret` (any case, so also `DB_PASSWORD`, `JWT_SECRET` or `client_secret`), and at `pass` on its own or after `_`, `.` or `-` (`SMTP_PASS`, `auth.pass`, but not `bypass`). After `=`, `:`, `:=` or `=>`, it reports a value of at least 8 characters:

- quoted, also as the fallback in `process.env.X ?? '...'` or `config.x || '...'`;
- unquoted, running to the end of the line (env, YAML and ini files); the value may contain `,` and `;`, but not end with them;
- as the password of a connection URL, such as `scheme://user:<password>@host`, also with an empty user name (`redis://:<password>@host`).

These placeholders are allowed: `changeme`, any value that contains `example`, `<...>`, `${VAR}` (also `${VAR:-}` and `${VAR:?message}`), `$VAR`, `process.env.*` and empty values. A shell default with a literal value, such as `${VAR:-...}`, is reported. Code such as `password: dto.password,` is not reported.

Known limit: a quoted value that contains spaces, such as a passphrase in quotes, is not reported. That is on purpose, because the translation catalogs hold labels such as `"password": "Enter your password"`. Never put a secret in a file; load it from the environment.

Rules for the team:

- Configuration comes from the environment. Commit only `.env.example` files, with placeholders.
- Test data is synthetic. A synthetic password in a test or fixture contains `example` (for example `example-Passw0rd`), so the scan accepts it.
- When the scan reports a real secret, remove it from the staged changes. A secret that was ever committed or pushed must be rotated; deleting it from the history is not enough.
- Inline `gitleaks:allow` comments are ignored: every scan runs with `--ignore-gitleaks-allow`. A false positive is fixed in `.gitleaks.toml`, together with a new case in `scripts/gitleaks-config.test.ts`, in a reviewed change.

`pnpm verify` runs the same staged scan, so stage your changes first; with nothing staged it says that it checked nothing. The scan ignores the repository's `.gitattributes`, so a file marked `-diff` is scanned as text too; that needs git 2.40 or later (older versions ignore the setting, and only CI then catches such a secret, after the push). `pnpm test` proves the rule on synthetic fixtures; without gitleaks those cases are skipped locally, and in CI they fail. After installing gitleaks, run `pnpm test --force` once, because Turborepo cached the run with the skipped cases.

**The one exception: `.gitleaksignore`.** The git history holds the v1 database credential in two findings of commit `0011060`. The user declined to rotate it and accepted the risk (U1 in [09](../architecture/09-risks-and-decisions.md)), so `.gitleaksignore` holds exactly the commit-qualified fingerprints (`commit:file:rule:line`) of these two findings, and nothing else:

- The file is pinned to `ACCEPTED_FINGERPRINTS` in `scripts/lib/gitleaks.ts`. The pre-commit hook, `pnpm verify` and every CI scan fail when its entries differ: a third entry, a commit-less entry (`file:rule:line`, which would silence a finding in every commit) or a changed fingerprint. `node scripts/scan-secrets.ts pin` runs the check on its own.
- Never add a live secret. Any other finding is rotated first; only if it already reached the pushed history is its commit-qualified fingerprint added, with a dated comment that names the rotation and the same change to `ACCEPTED_FINGERPRINTS`, in a commit the security-reviewer approves. A new finding in the v1 history, for example after a gitleaks upgrade, goes to the user as a follow-up of U1 ([07 §4](../architecture/07-docker-ci-cd.md#4-secret-scanning)).

To scan the full history as CI does, run `node scripts/scan-secrets.ts history`: it checks the pin, then runs gitleaks with the repository policy over every branch and tag, merge commits and files marked `-diff` included, prints each finding redacted, and exits 1 on a finding or a scan error. It refuses a shallow clone, which would hide the commits it does not hold. `node scripts/scan-secrets.ts self-test` checks that gitleaks reports and redacts two secrets generated at run time. Both need gitleaks on `PATH`.

## Turborepo

`pnpm lint`, `pnpm typecheck` and `pnpm test` run through Turborepo, which caches each task's result in `.turbo/` (gitignored). A second run without changes prints `FULL TURBO`. To run everything again, add `--force` (for example `pnpm test --force`).

Turborepo sends anonymous usage data to Vercel unless you opt out. Set `TURBO_TELEMETRY_DISABLED=1` in your user environment; CI sets it too.

## Continuous integration

GitHub Actions runs `.github/workflows/ci.yml` on every push to `v2-planning` and `main`, on tags `v*`, on every pull request and on a manual run ([07 §3](../architecture/07-docker-ci-cd.md#3-github-actions), [ADR 0009](../adr/0009-ci-branch-model-and-supply-chain.md)):

| Job | Checks |
|---|---|
| `config-lint` | actionlint and the Renovate validator, each in a pinned container; the only job that can hold the optional Docker Hub token, so it runs no repository or package code |
| `quality` | `pnpm install --frozen-lockfile`, `pnpm format:check`, `pnpm dedupe --check`, and lint, typecheck, tests with coverage and the build, as in `pnpm verify` without the hooks; the tests include `scripts/ci-config.test.ts`, which checks the rules of the workflows. Then `db:generate` without any database variable and `pnpm check:migrations` |
| `integration` | `pnpm test:integration`: the API's integration tests against PostgreSQL in Testcontainers, whose image it pulls anonymously; it holds no secret |
| `security` | the `.gitleaksignore` pin, a secret scan of the pushed commits, the scanner self-test and `pnpm audit --prod --audit-level=high` |
| `secrets-history` | a secret scan of the full history |
| `sbom` | the SPDX snapshot of the lockfile for GitHub's dependency graph, and the dependency review, which fails on a new high or critical advisory |
| `ci-ok` | the gate: it fails unless every job above succeeded |

- `ci-ok` is the only required check. The main agent starts the next roadmap item only when the pushed commit's `ci-ok` is green and every open CodeQL alert is triaged ([08](../architecture/08-roadmap.md#rules-for-every-item)).
- `codeql.yml` runs CodeQL on pushes, on pull requests and every Monday; `scheduled.yml` repeats the history scan and the audit every Monday and on a manual run.
- **Reports:** every Vitest config writes a JUnit report to `reports/junit.xml` in its package, also locally (gitignored), and enforces its coverage gate. CI uploads the reports with the coverage of the root and every package as the artifact `test-reports-<attempt>`, kept for 7 days.
- **Lint the workflows and validate `renovate.json` locally** (Docker Desktop must run), before every commit that changes `.github/` or `renovate.json`: CI runs both, and a pushed commit cannot be amended. Use the images that `ci.yml` pins in `ACTIONLINT_IMAGE` and `RENOVATE_IMAGE`; Renovate moves them, so read them from there:

  ```sh
  actionlint_image="$(sed -n 's/^ *ACTIONLINT_IMAGE: //p' .github/workflows/ci.yml)"
  renovate_image="$(sed -n 's/^ *RENOVATE_IMAGE: //p' .github/workflows/ci.yml)"
  docker run --rm -v "$PWD:/repo:ro" -w /repo "$actionlint_image"
  docker run --rm -v "$PWD:/usr/src/app:ro" -w /usr/src/app "$renovate_image" \
    renovate-config-validator --strict --no-global renovate.json
  ```

  actionlint prints nothing when the workflows are fine; the validator prints `Config validated successfully`. In Git Bash on Windows, put `MSYS_NO_PATHCONV=1` in front of each `docker run`; `"$(pwd -W)"`, the Windows form of the path, works as the mount as well as `"$PWD"` ([windows.md](windows.md#docker-desktop)).
