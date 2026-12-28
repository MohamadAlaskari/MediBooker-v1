# Roadmap

The roadmap first commits the removal of the v1 apps (L00), then builds the foundation (docs, repository tooling, API, CI, the platform and practice databases, images, web, app), then the cross-cutting systems (errors, contract, client, i18n, tokens, UI kits), then the product in vertical slices: public practice page, accounts, booking, practice management, notifications, records, family, realtime, privacy, release and operations. The API skeleton (F03) comes before CI (F02): the user's decision of 2026-11-04. The IDs are stable; new items get new IDs (L00 is new with the removal of v1; OPS02 is new with the database-per-practice decision and runs before OPS01). F08 was merged into F02 when the user declined U1 on 2026-11-04. `U` and `D` references point to user actions and client decisions in [09](09-risks-and-decisions.md).

## Rules for every item

- **One item, one commit** with the given header (Conventional Commits, at most 72 characters, no final period; the `commit-msg` hook enforces it). The body follows [01 §4](01-repo-and-tooling.md#commits). The main agent commits and pushes to `v2-planning` and starts the next item only when the commit's `ci-ok` is green and no open CodeQL alert of `v2-planning` is untriaged (from F02; `gh api "repos/MohamadAlaskari/MediBooker-v1/code-scanning/alerts?state=open&tool_name=CodeQL&ref=refs/heads/v2-planning"`, [ADR 0009](../adr/0009-ci-branch-model-and-supply-chain.md) decision 6).
- **Order is dependency:** an item may use everything built by the items above it. The "Depends on" column lists only decisions and user actions that must exist first.
- **Before the commit:** `pnpm verify` is green (on this Windows machine `npx --yes pnpm@12.16.1 verify`; since F02 it includes `pnpm dedupe --check` and the CI-configuration test); when `.github/` or `renovate.json` changed, actionlint and `renovate-config-validator --strict --no-global` with the images that `ci.yml` pins pass too ([getting-started.md](../dev/getting-started.md#continuous-integration), Docker Desktop); from F04 also `pnpm test:integration` when database code changed; from X02 on, `pnpm generate` has run when DTOs, tokens or messages changed. A pushed commit cannot be amended (ruleset `non_fast_forward`), so a check that only CI runs would cost a second commit.
- **Definition of Done** from the `feature-delivery` skill: tests, the 401/403/404/200 matrix for every new endpoint (from A01), the cross-practice 404 for every practice-scoped endpoint (from P02), the security review where the skill requires it, docs and ADRs updated.
- **Skills and agent files** that describe the touched area are updated in the same commit, so the next agent does not build what this plan rejected. Items name the check where a convention changes.
- **Scope discipline:** an item does not repeat work of an earlier item; F01 is the committed scaffold (`13044c5`) and the base for everything else.

## Order since 2026-11-05 (lean mode)

The user's decision of 2026-11-05. It replaces the order of the overview, whose numbers stay; "order is dependency" applies to this order.

- Functional features first; a foundation item only when the next feature needs it. Related items may share one commit (`+` below). About one hour per item.
- New order: P01+P02 (`b20f32c`), X01+X02 (`6bba58e`), F06 (`c80aa43`), X05+X03 (`099be7b`), the Docker part of F05 (`027e10f`, the user's request of 2026-11-06), X04+X06+X07+P03 (`8c1da1a`), the sitemap (`54c9140`), P04+P05+P06 (`c0dbca6`), the accounts and sessions of A01 with the account e-mails of A02 and A03 (`22c0cd5`), the pages of A05 for patients (`8d12915`), the account profile of D16 (`b0e2f11`), a real mail server for the stacks (`dc6bd58`), the patient profiles of B01 (`ddf90dd`), booking through the API with B02 (`b9b2795`), the patient half of B03 (`447475e`), booking on the web with B04 (`628fd8e`), the file storage of F09 (`95e5b8e`), the user's request of 2026-11-07, one installation per practice with I01 (`f1af019`) and I02 (`7f2c8ac`), the user's decision of 2026-11-10 ([ADR 0016](../adr/0016-one-installation-per-practice.md)), the staff part of A04 that the dashboard needs (`d1aeeee`), the team's day of M05 with the staff half of B03 (`aadecdd`), the team's lists of M05 (`0ab8005`), booking for a patient of M05 (`09fc376`), the calendar of M05 (`e13b020`), the services, opening hours and special days of M02 (`07d766e`, W13's referral and buffer `deb541c`), the working hours of M04 (`594cf26`, `33f1616`), booking by duration and buffer (`438dcdc`), the team's override of BR-02 and RT-97's correction and copy (`6652af8`), the portal home of B06 (`3f7fbe4`, `cdcbacd`), `practice create` of A04 (`70b7b21`), its session control and security e-mails (`74c0602`), free times only after signing in with B07 (`4139ecf`, the user's decision D19 of 2026-11-12), then, by the user's order of 2026-11-12, every item but the mobile app first and the mobile app (F07, X08 to X10, A06, B05, N02, REL01) last. The rest of F05 moves to just before OPS01; F07, X08, X09 and X10 move to just before A06.
- Scope moves, each with its acceptance checks: X02's app-config endpoint → X08; `@PublicCache` → P05; ADR 0012 → X03; X03's mobile typecheck acceptance → F07; F06's web Dockerfile, compose `web` and `proxy` services and `images` job changes → F05; P03's checks that need F05 → F05.

## Overview

| # | ID | Title | Commit header | Depends on | Status |
|---|---|---|---|---|---|
| 1 | L00 | Remove the v1 apps | `chore(repo): remove the v1 apps` | - | committed (`6c733c1`) |
| 2 | R00 | Architecture docs and decision records | `docs: add architecture docs and record tenancy and UI decisions` | - | committed (`f89a019`) |
| 3 | F01 | Monorepo workspace and shared tooling | `chore(repo): scaffold pnpm workspace, Turborepo and shared tooling` | - | committed (`13044c5`) |
| 4 | F03 | NestJS API skeleton | `feat(api): add NestJS 12 skeleton with config, logging and context` | - | committed (`f2b699e`) |
| 5 | F02 | CI quality and security baseline | `ci: add GitHub Actions gates, secret scans and logging lint rules` | U2, U3 | committed (`11a2113`) |
| – | F08 | Full-history secret scan as a required check | – | – | merged into F02 (U1 declined, 2026-11-04) |
| 6 | F04 | Platform and practice data layer | `feat(api): add per-practice databases with provisioning and runner` | - | committed (`284776c`) |
| 7 | F05 | API images and delivery pipeline | `feat(docker): add dev and prod stacks with a control menu` (images and stacks); the delivery pipeline follows | U5 | images and stacks committed (`027e10f`), delivery planned |
| 8 | F06 | Next.js web skeleton | `feat(web): add Next.js 16 skeleton with CSP nonce and locale routes` | - | committed (`c80aa43`) |
| 9 | F07 | Expo app skeleton | `feat(mobile): add Expo SDK 58 skeleton with router and test setup` | - | planned |
| 10 | X01 | Server error system | `feat(api): add problem+json errors, validation and OpenAPI contract` | - | committed (`6bba58e`) |
| 11 | X02 | OpenAPI contract and app config | `feat(api): add problem+json errors, validation and OpenAPI contract` | - | committed (`6bba58e`) |
| 12 | X03 | Generated API client | `feat(shared): add design tokens and generated API client` | - | committed (`099be7b`) |
| 13 | X04 | Shared ICU catalogues | `feat(web): render the public practice page with i18n, theme and SEO` | D1 | done (`8c1da1a`) |
| 14 | X05 | Design and motion tokens | `feat(shared): add design tokens and generated API client` | - | committed (`099be7b`) |
| 15 | X06 | Web shell | `feat(web): render the public practice page with i18n, theme and SEO` | D1 | done (`8c1da1a`), rest with its first consumer |
| 16 | X07 | Web UI kit (shadcn/ui) | `feat(web): render the public practice page with i18n, theme and SEO` | - | first components done (`8c1da1a`), rest with their first consumer |
| 17 | X08 | Mobile shell | `feat(mobile): add i18n, RTL, theming, fonts and version gate` | D1 | planned |
| 18 | X09 | Mobile UI kit | `feat(mobile): add design-system UI kit v1` | - | planned |
| 19 | X10 | Android emulator smoke test | `ci(mobile): add Android emulator smoke test for Hermes and RTL` | - | planned |
| 20 | P01 | Practice aggregate data model | `feat(practice): add practice model and public practice endpoint` | - | committed (`b20f32c`) |
| 21 | P02 | Public practice endpoints | `feat(practice): add practice model and public practice endpoint` | - | committed (`b20f32c`) |
| 22 | P03 | Public practice page | `feat(web): render the public practice page with i18n, theme and SEO` | D2 | done (`8c1da1a`), sitemap in `54c9140` |
| 23 | P04 | Availability and slot generation | `feat(scheduling): generate slots and show free times on the page` | - | done (`c0dbca6`), rest with its first consumer |
| 24 | P05 | Public free times | `feat(scheduling): generate slots and show free times on the page` | - | done (`c0dbca6`) |
| 25 | P06 | Free times on the page | `feat(scheduling): generate slots and show free times on the page` | - | done (`c0dbca6`) |
| 26 | A01 | Accounts, sessions, memberships, audit | `feat(auth): add accounts, sessions, sign-up and account e-mails` | - | accounts and sessions done (`22c0cd5`), the index for patients with B01, rest with A04 |
| 27 | A02 | Notification outboxes and account e-mails | `feat(auth): add accounts, sessions, sign-up and account e-mails` | - | account e-mails done (`22c0cd5`), practice messages with E09 and N01 |
| 28 | A03 | Patient sign-up, verification, reset | `feat(auth): add accounts, sessions, sign-up and account e-mails` | - | done (`22c0cd5`) |
| 29 | A04 | Staff invitations, MFA, sessions, practice creation | `feat(auth): add staff invitations, TOTP MFA and session control` | - | staff roles, the second factor and the operator's role command done (`d1aeeee`), `practice create` (`70b7b21`), session control and the security e-mails (`74c0602`); invitations and support access with M03 |
| 30 | A05 | Web authentication flows | `feat(web): add sign-in, sign-up, confirmation and reset pages` | D16 (decided: B) | pages for patients done (`8d12915`), account profile done (`b0e2f11`), the staff sign-in with its code and the dashboard's start with A04 (`d1aeeee`) |
| 31 | A06 | Mobile authentication flows | `feat(mobile): add sign-in, sign-up and secure session storage` | D16 | planned |
| 32 | B01 | Patient profiles and insurance | `feat(api): add patient profiles with insurance validation` | - | done (`ddf90dd`) |
| 33 | B02 | Book an appointment | `feat(appointments): book with row locks and idempotency keys` | - | done (`b9b2795`) |
| 34 | B03 | Cancel, reschedule, status changes, my appointments | `feat(appointments): add cancel, reschedule and my appointments` | - | patient half done (`447475e`), the staff half with M05 (`aadecdd`) |
| 35 | B04 | Portal booking | `feat(web): add portal booking flow and my appointments` | D16 | done (`628fd8e`) |
| 35a | B06 | Portal home and what B04 left | `feat(web): add the portal home` | - | done (`3f7fbe4`, `cdcbacd`) |
| 35b | F09 | File storage: port, Azure and Azurite | `feat(storage): add object storage port with Azure and Azurite` | - | done (`95e5b8e`) |
| 35c | I01 | The installation's practice at the root of its domain | `feat(web): serve the installation's practice at the domain root` | - | done (`f1af019`) |
| 35d | I02 | The practice's brand with "powered by MediBooker" | `feat(web): show the practice's brand on its pages and e-mails` | - | done (`7f2c8ac`) |
| 35f | I03 | German as a third language | `feat(i18n): add German as a third language` | the user's decision of 2026-12-01 | done (`917eece`) |
| 35g | I04 | The language switch: globe, code and a menu with flags | `feat(web): choose the language in a menu with flags` | the user's wish of 2026-12-01; Figma first | done (`e4b56c8`) |
| 35e | B07 | Free times only after signing in | `feat(web): show free times only after signing in` | D19 | done (`4139ecf`) |
| 36 | B05 | Mobile booking | `feat(mobile): add booking flow, my appointments and offline cache` | D16 | planned |
| 37 | M01 | Practice settings, theme and practice page | `feat(practice): add practice page and theme settings for admins` | D3 (settled by ADR 0016) | part 1 done (this commit): the settings W17, W19, W20 and W22, and only the practice's own languages; part 2, the reworked practice page, next |
| 38 | M02 | Services, opening hours, special days | `feat(practice): manage services, opening hours and special days` | - | done (`07d766e`, `deb541c`) |
| 39 | M03 | Team, roles and public-profile consent | `feat(staff): manage team members and public-profile consent` | D17, D18 | in three parts: the roles of D17 with the team page W15 (`2f7dee0`); part 2a, invitations (E09, W16) with the rest of the review of part 1 (`46a2c2f`); part 2b, doctors and the public-profile consent with the revocation journal (`2f71043`); part 3a, the audit log's API for W18 (D18, this commit); then W18's page after its Figma frame, and support access |
| 40 | M04 | Working hours and slots | `feat(scheduling): manage working hours, exceptions and slots` | - | part 1 done (`594cf26`, `33f1616`): working hours, absences, free times, blocking; part 2 done (`438dcdc`): booking by duration and buffer; part 3 done (`6652af8`): the team's override of BR-02, RT-97's correction and copy |
| 41 | M05 | Dashboard and appointment handling | `feat(web): add dashboard today, calendar and appointment handling` | - | the team's day (W1), an appointment's details (W6) and the changes of the team done (`aadecdd`), the appointment list (W5) and the patients (W8) done (`0ab8005`), booking for a patient (W7) done (`09fc376`), the calendar (W2) done (`e13b020`): M05 complete |
| 42 | N01 | Appointment e-mails and reminders | `feat(notifications): add appointment e-mails and reminders` | - | planned |
| 43 | N02 | Push notifications | `feat(notifications): add push notifications for the patient app` | D10, U8, U9 | planned |
| 44 | N03 | SMS channel | `feat(notifications): add SMS channel and phone verification` | D10 | planned |
| 45 | R01 | Clinical notes | `feat(records): add versioned clinical notes` | D13 | planned |
| 46 | R02 | Attachments, logo, staff photos | `feat(records): add attachments with pre-signed upload and scanning` | D9, D15 | planned |
| 47 | R03 | Patient record views | `feat(records): add patient record read model and views` | - | planned |
| 48 | FA01 | Family accounts | `feat(family): add family links, guardian declarations and invites` | D12 | planned |
| 49 | RT01 | Realtime dashboard | `feat(realtime): add Socket.IO gateway and live dashboard updates` | - | planned |
| 50 | PR01 | Data export and deletion | `feat(privacy): add data export and account deletion` | D8, D11 | planned |
| 51 | REL01 | Mobile build and release | `ci(mobile): add EAS build profiles, Maestro flows and releases` | D6, U9, U10 | planned |
| 52 | OPS02 | Practice backups, restore and offboarding | `feat(db-migrate): add per-practice backup, restore and offboarding` | - | planned |
| 53 | OPS01 | Deployment to the chosen hosting | `ci(deploy): deploy API and web to the selected region` | D4, D8, D9 | planned |

## Foundation

### L00 — Remove the v1 apps

**Commit:** `chore(repo): remove the v1 apps` · **Depends on:** - · **Owner:** main agent (the texts of the three `.claude` files by the architect)

On 2026-11-02 the user deleted the v1 folders `MediBooker/` (Angular 17 client) and `MediBooker-ApI/` (Express API) from the working tree: v2 is built with other technology and features and shares no code with v1. From this commit on, v1 exists only in the git history. The removal is committed first, before R00.

Scope:

- The deletions of the 217 tracked files under `MediBooker/` and `MediBooker-ApI/`, staged with `git add -u -- MediBooker MediBooker-ApI`.
- `CLAUDE.md`: only the intro and the repository layout without the two v1 rows (main agent). The decision rows and the `docs/` row without `docs/dev/` follow in R00; the Commands section, the rows `packages/`, `scripts/` and `apps/`, and `docs/dev/` in the `docs/` row follow in F01.
- `README.md`: a short v2 README (main agent); the full one follows in F01.
- `.claude/agents/architect.md`, `.claude/agents/backend-engineer.md` and `.claude/skills/health-data-security/SKILL.md`: the instructions that pointed at the v1 folders now say that v1 was removed and v2 shares no code with it. Every v1 lesson of `health-data-security` §12 stays with its v2 rule; §10 records the accepted v1 credential (U1) and keeps every rule.
- Stage explicit paths only, never `git add -A`; nothing else is staged.
- L00 and R00 are pushed together: the L00 texts name U1, F02 and `docs/architecture/09-risks-and-decisions.md`, and the short README describes the tenancy decision, all of which arrive with R00. No pushed state has a reference that does not resolve.

Acceptance:

- `git ls-files MediBooker MediBooker-ApI` prints nothing, and neither folder exists in the working tree.
- The commit holds the 217 deletions and five modified files; the first command prints `217`, the second prints exactly `.claude/agents/architect.md`, `.claude/agents/backend-engineer.md`, `.claude/skills/health-data-security/SKILL.md`, `CLAUDE.md` and `README.md`, one per line:

  ```sh
  git show --name-status --format= HEAD | grep -cE '^D[[:space:]]+MediBooker(-ApI)?/'
  git show --name-status --format= HEAD | grep -vE '^D[[:space:]]+MediBooker(-ApI)?/' | cut -f2 | LC_ALL=C sort
  ```

- No committed file points at the removed folders; this prints nothing:

  ```sh
  git grep -nE 'MediBooker-ApI|MediBooker/' HEAD
  ```

- Every v1 lesson stays; this prints 13, the rows of the lesson table in `health-data-security` §12:

  ```sh
  git show HEAD:.claude/skills/health-data-security/SKILL.md | sed -n '/^## 12\./,/^## 13\./p' | grep -c '^| [A-Z]'
  ```

### R00 — Architecture docs and decision records

**Commit:** `docs: add architecture docs and record tenancy and UI decisions` · **Depends on:** - · **Owner:** main agent (content by the architect)

Scope:

- Done in the working tree, as inputs of the commit:
  - `docs/product/feature-catalog.md`: open decision 15 reads `15. ~~Clinics with "SMS only"~~ — **decided 2026-11-01 (ADR 0004): every account needs an e-mail address in v1, also in SMS-only clinics.** Sign-in with phone number and SMS code follows once an SMS provider is chosen.`
  - `.claude/skills/medibooker-domain/SKILL.md`: the storage note of ADR 0005; in "Realtime events" the server-assigned rooms `practice:{practiceId}:staff` (staff, doctors and admins of that practice, after the membership check), `practice:{practiceId}:doctors` (note events) and `user:{userId}` instead of one `staff` room, and `practiceId` in every payload, so clients can call the practice-scoped paths (ADR 0005 §10); the note that v1 was removed.
  - `docs/adr/0001-notification-channels-and-content.md`: the status line `Status: Accepted (channels, incl. optional SMS) — 2026-11-01; providers Open (decision D10)`, matching `CLAUDE.md`.
  - `.claude/skills/design-system/SKILL.md`, `.claude/skills/react-web-feature/SKILL.md` and `.claude/skills/react-native-screen/SKILL.md`: the ADR 0007 and 0008 edits.
  - `docs/architecture/` (README and 01 to 09), including the user's decisions of 2026-11-04 ([09](09-risks-and-decisions.md)).
  - `CLAUDE.md` (main agent): the decision rows Web styling, Web UI components, Animation, Auth and Tenancy, and the `docs/` row of the layout without `docs/dev/`. The rows Monorepo, Database / ORM, Mobile toolchain and Data fetching stay Proposed; U11 is resolved, and no step waits for it.
- Stage explicit paths only, never `git add -A`:
  - `docs/adr/0001-notification-channels-and-content.md`, `docs/adr/0004-authentication.md`, `docs/adr/0005-multi-tenancy.md` (one database per practice), `docs/adr/0007-web-ui-shadcn.md`, `docs/adr/0008-animation-gsap.md`;
  - `docs/architecture/` (README and 01 to 09);
  - `CLAUDE.md`, only the hunks of the decision rows and the `docs/` row without `docs/dev/`;
  - `.claude/skills/design-system/SKILL.md`, `.claude/skills/react-web-feature/SKILL.md`, `.claude/skills/react-native-screen/SKILL.md`, `.claude/skills/medibooker-domain/SKILL.md`;
  - `docs/product/feature-catalog.md`.
- Not staged: the F01 files (the root tooling files, `packages/`, `scripts/`, `docs/adr/0006-toolchain-and-version-policy.md`, `docs/dev/`, `.gitignore`, `.claude/agents/security-reviewer.md`) and the F01 hunks of `CLAUDE.md` (the Commands section, the rows `packages/`, `scripts/` and `apps/`, and `docs/dev/` in the `docs/` row).

Acceptance:

- `git show --name-only --format= HEAD` lists exactly the paths above, and `git show --name-only --format= HEAD | grep -v '\.md$'` is empty.
- `git show HEAD:docs/product/feature-catalog.md | grep -c 'decide before building auth'` prints 0.
- The realtime section of the domain skill names the practice rooms, and no global `staff` room survives; the first command finds a line, the second finds nothing:

  ```sh
  grep -n 'practice:{practiceId}:staff' .claude/skills/medibooker-domain/SKILL.md
  grep -n 'rooms `staff`' .claude/skills/medibooker-domain/SKILL.md
  ```

- ADR 0001's status matches `CLAUDE.md`; this prints 1:

  ```sh
  git show HEAD:docs/adr/0001-notification-channels-and-content.md | grep -cx 'Status: Accepted (channels, incl. optional SMS) — 2026-11-01; providers Open (decision D10)'
  ```

- The committed `CLAUDE.md` keeps the four toolchain rows Proposed (U11); this prints 4:

  ```sh
  git show HEAD:CLAUDE.md | grep -cE '^\| (Monorepo|Database / ORM|Mobile toolchain|Data fetching) \|.*\| Proposed \|$'
  ```

- Every ADR that the committed `CLAUDE.md` names exists in the commit (ADR 0006 arrives with F01); this prints nothing:

  ```sh
  git show HEAD:CLAUDE.md | grep -o 'docs/adr/[0-9a-z-]*\.md' | sort -u | grep -v '/0006-' |
    while read -r p; do git cat-file -e "HEAD:$p" 2>/dev/null || echo "missing in HEAD: $p"; done
  ```

- `grep -rnE 'app\.practice[_]id|ENABLE ROW LEVE[L]' docs/adr docs/architecture` finds nothing: no Row-Level Security setting or policy of the shared-database draft survives.
- Every relative Markdown link of the architecture docs and the ADRs resolves; this prints nothing (links into `docs/dev/` and to ADR 0006 resolve in the working tree, and F01 commits them):

  ```sh
  for f in docs/architecture/*.md docs/adr/*.md; do
    grep -oE '\]\([^)#]+\.md' "$f" | sed 's/^](//' | while read -r l; do
      [ -e "$(dirname "$f")/$l" ] || echo "$f -> $l"
    done
  done
  ```

- No commit header in this file is longer than 72 characters; this prints nothing:

  ```sh
  grep -oE '`(feat|fix|refactor|perf|test|docs|build|ci|chore|revert)(\([a-z0-9-]+\))?: [^`]+`' docs/architecture/08-roadmap.md | tr -d '`' | awk 'length > 72'
  ```

### F01 — Monorepo workspace and shared tooling

**Commit:** `chore(repo): scaffold pnpm workspace, Turborepo and shared tooling` (66 characters) · **Depends on:** - · **Owner:** devops-engineer; architect and security-reviewer review

Scope, as committed in `13044c5` ([01 §2](01-repo-and-tooling.md#2-root-tooling-f01), ADR 0006):

- Root `@medibooker/root`: `engines.node` `^26.13.0`, `.node-version` 26.13.0; scripts `lint`, `lint:root`, `typecheck`, `typecheck:root`, `test`, `test:root`, `format`, `format:check`, `verify` (`scripts/check-hooks.ts`, the staged gitleaks scan, the Prettier check, then Turbo); every lint script with `--max-warnings=0`; root `eslint.config.js`, `tsconfig.json` and `vitest.config.ts` for the repo scripts.
- `pnpm-workspace.yaml` with the catalog, `catalogMode: prefer`, `savePrefix: ''`, `minimumReleaseAge: 1440`, `trustPolicy: no-downgrade` with the dated `trustPolicyExclude: [lefthook@2.2.2]`, `allowBuilds: { lefthook: true }`; `pnpm-lock.yaml`; `turbo.json` with `build`, `lint`, `typecheck`, `test` (no outputs until coverage is turned on) and the root tasks `lint:root`, `typecheck:root`, `test:root` (`env: ["GITLEAKS_VERSION"]`).
- `prettier.config.js`, `.prettierignore` (`.claude/`, `*.md`, `pnpm-lock.yaml`), `.editorconfig`, `.gitattributes` (LF; CRLF for `*.cmd`, `*.bat`, `*.ps1`), `.gitignore` (additions: dependencies, caches and build output; environment files except `.env.example`; lefthook's local overrides; logs, OS and editor files; keys, certificates and signing material).
- `packages/tsconfig` (strict, node, library, nest, nextjs, each with a fixture) and `packages/eslint-config` (base with `reportUnusedDisableDirectives: 'error'`, nest, react, vitest; the plugin rules `no-hex-colors`, `no-physical-direction-classes` and `no-system-clock`) with rule and preset tests; `passWithNoTests: false` and `allowOnly: false` in every Vitest config.
- `lefthook.yml` (`assert_lefthook_installed: true`, `min_version: 2.2.2`; `commit-msg` through `scripts/check-commit-msg.ts`; `pre-commit` with the Prettier check and `scripts/run-gitleaks.ts`, which fails closed), `scripts/check-hooks.ts` at the start of `verify`, `.gitleaks.toml` with the password-assignment rule, every scan with `--redact` and `--ignore-gitleaks-allow`, proven by `scripts/gitleaks-config.test.ts` on fixtures generated in a temporary directory.
- `docs/adr/0006-toolchain-and-version-policy.md` (it claims no client confirmation for the Proposed toolchain rows, U11), `docs/dev/getting-started.md`, `docs/dev/windows.md` (`npx --yes pnpm@12.16.1` fallback).
- `.claude/agents/security-reviewer.md`: step 3 runs gitleaks with the repository policy (`gitleaks git` over the history and `gitleaks dir` per changed path, each with `--redact`, `--ignore-gitleaks-allow` and `--config .gitleaks.toml`, never without `--redact`) and names the two findings of commit `0011060` as the risk the user accepted (U1); any other finding is Critical.
- `CLAUDE.md`: the Commands section, the layout rows `packages/`, `scripts/` and `apps/`, and `docs/dev/` in the `docs/` row; `README.md`: the full v2 README (both written by the main agent).
- Stage explicit paths only, never `git add -A`: the root tooling files `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `turbo.json`, `tsconfig.json`, `eslint.config.js`, `prettier.config.js`, `vitest.config.ts`, `lefthook.yml`, `.gitleaks.toml`, `.editorconfig`, `.gitattributes`, `.prettierignore`, `.node-version` and `.gitignore`; `packages/`; `scripts/`; `docs/adr/0006-toolchain-and-version-policy.md`; `docs/dev/`; `.claude/agents/security-reviewer.md`; the remaining hunks of `CLAUDE.md`; `README.md`.

Acceptance:

- `npx --yes pnpm@12.16.1 install --frozen-lockfile` succeeds on Node 26.13.0 from the repository path; no build script runs outside `allowBuilds`.
- `pnpm verify` is green, and a second `pnpm turbo run lint lint:root typecheck typecheck:root test test:root` reports `FULL TURBO`.
- `pnpm --filter @medibooker/eslint-config test` passes and contains a failing fixture for each of the three guardrail rules. The plugin registers exactly these three; this prints `no-hex-colors no-physical-direction-classes no-system-clock`:

  ```sh
  node --input-type=module -e "import { plugin } from '@medibooker/eslint-config'; console.log(Object.keys(plugin.rules).sort().join(' '))"
  ```

- `CI=true pnpm test:root` passes with gitleaks 8.30.1 on `PATH` (the rule cases run against the real binary) and fails without it.
- `scripts/lib/commit-message.test.ts` passes its tests "a header of exactly 72 characters" (accepted) and "a header of 73 characters" (rejected); `scripts/check-commit-msg.test.ts` proves the hook's exit codes; `scripts/hooks.test.ts` proves the lefthook wiring and both outcomes of `scripts/check-hooks.ts`; `scripts/lib/gitleaks.test.ts` proves that a missing gitleaks binary blocks the commit and that every scan passes `--ignore-gitleaks-allow`.
- `grep -n 'ps1' .editorconfig` finds the CRLF section that matches `.gitattributes` (ADR 0006 follow-up, RT-44).
- `git ls-files --eol` shows `i/lf` for every new text file.
- `pnpm -r ls --depth -1` lists only `@medibooker/root` and the `packages/*` workspaces.
- ADR 0006 claims no client confirmation for the Proposed toolchain rows (U11): `git show HEAD:docs/adr/0006-toolchain-and-version-policy.md | grep -c 'confirmed by the client'` prints 0.
- The commit holds exactly the paths above. Outside `packages/`, `scripts/` and `docs/dev/`, this prints the 15 root tooling files, `.claude/agents/security-reviewer.md`, `CLAUDE.md`, `README.md` and `docs/adr/0006-toolchain-and-version-policy.md`, and nothing else:

  ```sh
  git show --name-only --format= HEAD | grep -vE '^(packages|scripts|docs/dev)/' | LC_ALL=C sort
  ```

### F03 — NestJS API skeleton

**Commit:** `feat(api): add NestJS 12 skeleton with config, logging and context` · **Depends on:** - · **Owner:** backend-engineer

Built before CI (F02), as the user decided on 2026-11-04; until F02 exists, `pnpm verify` on the developer machine is the only gate.

Scope ([02](02-api.md)):

- `apps/api` as an ESM package with `"files": ["dist"]`: `nest-cli.json` (SWC builder), `.swcrc`, tsconfig (`nest.json`, `lib: ["es2025", "esnext.temporal"]`, `useDefineForClassFields: false`), `vitest.config.ts` (SWC from `.swcrc`, `TZ=Pacific/Chatham`, coverage configuration with `@vitest/coverage-v8`), `eslint.config.js`; the API variables in the root `.env.example` (no `.env.example` in `apps/api`, [07 §2](07-docker-ci-cd.md#2-compose-for-local-development)).
- Coverage turned on: `@vitest/coverage-v8` in the catalog at Vitest's version (5.1.0 today), the thresholds in the API's `vitest.config.ts`, and `coverage/**` back as the output of the `test` task in `turbo.json` ([01 §2](01-repo-and-tooling.md#turbojson), ADR 0006 decision 4); CI enforces the thresholds from F02.
- `src/main.ts`, `config/load-env.ts` (the root `.env`, found through `pnpm-workspace.yaml`), `config/env.schema.ts` with `parseEnv`, `app.setup.ts` (`APP_OPTIONS`, `configureApp`), `app.module.ts` (`AppModule.forRoot(env)`, `EnvModule`).
- `common/logging` (the field allowlist, allowlist serializers with the route pattern, the error serializer, redaction, the `keepMessageConstant` hook and the `UnknownExceptionFilter`, so pino copies no error message and no interpolation value into `msg`, and the process handlers; [02 §8](02-api.md#8-logging-and-redaction)), `common/context` (`RequestContext` with the empty slots `practice` and `actor`; the request id is the CLS id), `common/security` (`@Public()` per handler, kept in a module-private set instead of metadata, deny-by-default `AuthenticationGuard`, and the route inventory test `public-routes.spec.ts`), named throttlers.
- `health/` with `GET /health/live` (version-neutral, outside `/api`, excluded from OpenAPI).
- `test/support/create-test-app.ts`, the AppModule smoke spec; root scripts `build` and `dev`, Turbo task `dev`.
- `nestjs-feature` skill: the layout of [02 §2](02-api.md#2-structure) (no repository files), rule 1 (`AuthenticationGuard` denies by default; `@Public()` only where 02 §4 allows it) and rule 9 (`parseEnv` once in `main.ts`, `AppModule.forRoot(env)`, no `@nestjs/config`). Rule 4 (`DomainException`) changes with X01.

Acceptance:

- `pnpm --filter @medibooker/api dev` serves on port 3001; `curl -s localhost:3001/health/live` returns `{"status":"ok"}`; `/v1/health/live` and `/api/v1/health/live` return 404; the boot log contains no "Unsupported route path".
- HTTP tests without Docker: a UUID `X-Request-Id` is echoed and an invalid one replaced; an unknown route returns 404; a test-only route without `@Public()` returns 401; helmet headers are present and `X-Powered-By` is absent; there is no `Access-Control-Allow-Origin` unless `CORS_ORIGINS` is set; with a limit of 3 the fourth request returns 429 with `Retry-After`.
- `parseEnv` tests: an invalid environment exits non-zero and names keys only; production rejects `OPENAPI_UI_ENABLED=true`, `LOG_PRETTY=true` and a missing `TRUST_PROXY_HOPS`; staging and production reject `LOG_LEVEL` `fatal` and `silent` and `RATE_LIMIT_PER_MINUTE` above 1000.
- Captured logs of `GET /nope?email=sara@example.test` with `Authorization` and `Cookie` headers contain the request id and no header value, path or query.
- The probe routes that log by hand (an interpolation value, an object three levels down, an error under another key than `err`, fields outside the allowlist, a Nest `Logger` without a context) leave no synthetic value in the captured logs; a reviewed field keeps only the form of its value; the error serializer logs no message, cause or detail and no line of a stack header in either of Node's forms, also for getters that throw; each unknown exception gives exactly one `unknown exception` line.
- An uncaught exception or an unhandled rejection writes one fatal pino line, nothing to stderr, and exits 1 (child-process tests of the handlers); `src/main.ts` itself on a taken port writes Nest's listen error line with the bind address, then one fatal line, nothing to stderr, and exits 1 (a child-process test of the entry point, which fails when the handlers are registered after `listen`).
- The route inventory test lists exactly `GET /health/live` as public; a handler with all metadata of a public one stays closed, and `@Public()` on a class throws.
- The smoke spec compiles `AppModule.forRoot(parseEnv(TEST_ENV))` and resolves `AuthenticationGuard` ([02 §12](02-api.md#12-testing-specifics)).
- `pnpm --filter @medibooker/api test` passes with coverage thresholds active; no authentication or database code exists yet.
- `grep -nE 'JwtAuthGuard|typed config service|repository\.ts' .claude/skills/nestjs-feature/SKILL.md` finds nothing.

### F02 — CI quality and security baseline

**Commit:** `ci: add GitHub Actions gates, secret scans and logging lint rules` (committed as `11a2113`; the plan's header was `ci: add quality and security workflows, CodeQL and Renovate`) · **Depends on:** U2, U3 · **Owner:** devops-engineer; security-reviewer reviews

Built after F03, as the user decided on 2026-11-04. F02 also takes over the former F08: with U1 declined, the full-history scan is a required check from the start.

U3 was done on 2026-11-04 (non-provider patterns stay off, a user setting). F02 was planned to be built without waiting for U2, with `schedule`, `workflow_dispatch`, Renovate's configuration and the dependency-graph item following U2; the user approved U2 on 2026-11-05 and the main agent applied it before the push, so they work from the first push, and Renovate runs after U4. After the first green `ci-ok`, the main agent adds the ruleset that requires `ci-ok` ([ADR 0009](../adr/0009-ci-branch-model-and-supply-chain.md)).

Scope:

- `.github/actions/setup/action.yml` (pnpm from `packageManager`, Node from `.node-version`, gitleaks 8.30.1 with a checksum check, Turbo cache restore, frozen install); `.github/workflows/ci.yml` with `config-lint` (the only job that references a secret, the optional Docker Hub token, so it runs no repository or package code), `quality`, `security`, `secrets-history`, `sbom` and `ci-ok`; `codeql.yml`; `scheduled.yml`; `.github/pull_request_template.md` with the Definition of Done, the CI permission rules, the security-reviewer's approval for changes to the scan scripts, `.gitleaks.toml`, `.gitleaksignore` and `ACCEPTED_FINGERPRINTS`, and "a bug fix names the test that failed before the fix" ([07 §3](07-docker-ci-cd.md#3-github-actions)).
- gitleaks in CI with the options of `policyArguments()` (`--redact`, `--ignore-gitleaks-allow`): the pushed-range scan and the runtime-generated self-test in `security`, the full-history scan in `secrets-history`, both needed by `ci-ok` ([07 §4](07-docker-ci-cd.md#4-secret-scanning)). Both repository scans see merge commits and `-diff` files (`--diff-merges=first-parent --text`) and refuse a shallow clone; every gitleaks run reads no `.gitattributes` of the repository (`GIT_ATTR_SOURCE`). Redacted SARIF only.
- `scripts/ci-config.test.ts`, which checks the rules of 07 §3 on every workflow and action (`ci-ok` needing every job included) and that Renovate's custom managers still match their lines, with `yaml` 2.9.1 as a root devDependency; coverage gates for the repo scripts' `scripts/lib` and for `@medibooker/eslint-config` ([06 §8](06-testing.md#8-coverage-gates)).
- `.gitleaksignore` with exactly the commit-qualified fingerprints of the two v1 findings in the git history, under a comment dated 2026-11-04 that records them as the risk the user accepted by declining U1 ([09](09-risks-and-decisions.md)). On 2026-11-04 they were:

  ```text
  001106047c044bbb4a21394a90a66023ce013c1a:MediBooker-ApI/config/dbConfig.js:medibooker-password-assignment:8
  001106047c044bbb4a21394a90a66023ce013c1a:MediBooker-ApI/dev.env:medibooker-password-assignment:5
  ```

- The pin ([07 §4](07-docker-ci-cd.md#4-secret-scanning)): gitleaks reads `.gitleaksignore` from the scan root whatever `--gitleaks-ignore-path` says, and a commit-less entry (`file:rule:line`) silences that finding in every commit and in the staged scan. The two fingerprints therefore become the constant `ACCEPTED_FINGERPRINTS` in `scripts/lib/gitleaks.ts`; `scripts/run-gitleaks.ts` (pre-commit hook and `pnpm verify`) and the `security` job fail closed when the non-comment lines of `.gitleaksignore` differ from it, proven by tests in `scripts/lib/gitleaks.test.ts`.
- The rule for later entries, written into the comment of `.gitleaksignore` and into ADR 0009 (the `health-data-security` skill has it since L00): a live secret is never added to `.gitleaksignore`; the U1 credential is the only accepted exception. Any other finding is rotated first; if it already reached the pushed history, its commit-qualified fingerprint is then added with a dated comment that names the rotation, in a commit the security-reviewer approves, which also updates the pinned list. A new finding in the v1 history (commits before L00), for example after a gitleaks upgrade or a rule change, goes to the user as a follow-up of U1 and needs a new dated user decision; so does re-recording the two U1 findings after a rule rename.
- The header of `.gitleaks.toml` ("Never allowlist a real secret") and the secret-scanning rules of `docs/dev/getting-started.md` name this one exception and point to the rule.
- `renovate.json` ([07 §5](07-docker-ci-cd.md#5-supply-chain)), including the custom manager for the gitleaks version and checksum, checked by a pinned `renovate-config-validator` in `quality`.
- `pnpm dedupe --check` in `quality` and in `pnpm verify` (`trustPolicy` is already part of F01).
- Three logging rules in the `nest` preset of `@medibooker/eslint-config`, from the F03 security review ([02 §8](02-api.md#8-logging-and-redaction)), so they hold before F04 writes the first catch blocks: the message argument of a logger call (`log`, `info`, `warn`, `error`, `debug`, `verbose`, `fatal`, `trace`) is a string literal or a template literal without expressions, never an identifier, a member expression such as `err.message`, a concatenation or a call, and no argument of a logger call reads `.message` or `.stack`; `new Logger(…)` takes `<Class>.name`, never no argument; and `.child(`, `.setBindings(`, a logger's `.assign(` (nestjs-pino's `PinoLogger.assign`; `Object.assign` stays allowed), `runInContext(` and the `msgPrefix` option appear only in `apps/api/src/common/logging`. Test-only probes that make the forbidden calls on purpose (`test/support/probe.module.ts`) carry a disable comment with the reason; F03's own logging code already passes the rules (the process handlers log with a literal at each call). Nest's `Logger` logs constant messages only; an error or reviewed fields go through nestjs-pino's `PinoLogger` or `req.log` (02 §8, the `nestjs-feature` skill). `apps/api/test/lint/logging-rules.canary.ts` makes one forbidden call per rule against the installed declarations, each under a disable comment, so the API's lint fails when an upgrade blinds a rule.
- `docs/adr/0009-ci-branch-model-and-supply-chain.md`: default branch `v2-planning` and why (RT-27), triggers (push to `v2-planning` and `main`, pull requests, tags, dispatch), `ci-ok` as the only required check, the secret-scanning layers, the accepted v1 fingerprints (U1, declined 2026-11-04), the `.gitleaksignore` pin and the rule for later entries, Renovate rules, the SPDX dependency submission, repository visibility (D4: public for now, option A, decided 2026-11-04) and GitHub, Renovate and their data as processors without patient data.

Acceptance:

- The pushed commit has a green `ci-ok` on `v2-planning`, and `ci-ok` lists `secrets-history` among its needs.
- The full-history scan with the CI options passes, and `.gitleaksignore` holds the two fingerprints and nothing else besides comments; the first command exits 0, the second prints 2, and the third prints 0, because every entry names commit `0011060`:

  ```sh
  gitleaks git --redact --ignore-gitleaks-allow --config .gitleaks.toml .
  grep -cvE '^(#|$)' .gitleaksignore
  grep -vE '^(#|$)' .gitleaksignore | grep -cv '^001106047c044bbb4a21394a90a66023ce013c1a:'
  ```

- A `.gitleaksignore` with a third entry, a commit-less entry or a changed fingerprint makes `pnpm verify` and the `security` job fail; `scripts/lib/gitleaks.test.ts` covers the three cases.
- In a throw-away local clone without `pnpm install` (so no hook runs), re-create `MediBooker-ApI/config/dbConfig.js` with seven filler lines and a runtime-generated `password: '…'` on line 8 (the file, rule and line of one accepted fingerprint; `*.js` is not ignored) and commit it: the full-history scan exits 1 despite `.gitleaksignore`, because a fingerprint names its commit. With a commit-less entry for that file, rule and line the scan would exit 0, so the check also proves that the entries name their commit. Nothing is pushed, and the clone is deleted afterwards. `scripts/scan-secrets.test.ts` repeats this check on every push, together with the range, SARIF, merge-commit, `-diff`, shallow-clone and empty-repository cases of 07 §4.
- `docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:1.7.12` reports nothing.
- `grep -rhoE 'uses: [^ ]+' .github | grep -vE '@[0-9a-f]{40}$|^uses: \./|^uses: docker://.+@sha256:'` is empty: every action is SHA-pinned. `scripts/ci-config.test.ts` checks the pins and the other rules of 07 §3 on every push, and fails when a job is left out of `ci-ok`'s needs.
- The CI self-test step fails as intended for both runtime-generated secrets; in a throw-away local clone, a commit with a runtime-generated `password = "…"` line makes the pushed-range scan command of `security` exit 1 (nothing is pushed).
- `renovate.json` passes the pinned `renovate-config-validator`.
- The `quality` job runs `pnpm dedupe --check` and the gitleaks rule test without skips (JUnit report shows the gitleaks cases as passed).
- RuleTester cases of the three logging rules reject the probe calls of the F03 security review (`` req.log.info(`booked for ${email}`) ``, `new Logger('Probe').warn(err.message)`, `new Logger().error(err.message, err.stack)`, `new Logger(Probe.name).error('Failed to book', err.stack)`, `new Logger()`, `req.log.child({ … })` outside `common/logging`) and accept constant messages; `pnpm lint` passes on the API.
- The `sbom` job's snapshot appears under Insights → Dependency graph with the npm packages of `pnpm-lock.yaml`.

After the push, only the main agent (post-push steps of [ADR 0009](../adr/0009-ci-branch-model-and-supply-chain.md)), all done on 2026-11-05:

- **`ci-ok` green** on `11a2113`: CI run 42025771881, all six jobs green, `ci-ok` at 12:19:40Z.
- **The ruleset that requires `ci-ok`** (decision 1): `v2-planning: ci-ok required` (id 26612252), created at about 12:21Z. Rule `required_status_checks` with `ci-ok` from the GitHub Actions integration (15368) and `strict_required_status_checks_policy: false`; bypass actor `RepositoryRole` 5 (the admin role) with `bypass_mode: always`, and `current_user_can_bypass` reads `always`. The effective rules on `v2-planning` are `required_status_checks`, `deletion` and `non_fast_forward`.
- **The first CodeQL triage** (decision 6): CodeQL on `11a2113` gave 0 results and 0 open alerts, so nothing was dismissed. Code scanning holds the analyses `CodeQL`, `gitleaks-range` and `gitleaks-history`, each with 0 results.
- **`scheduled.yml` dispatched by hand** (run 42026574852): `secrets` and `audit` green at 12:22Z, before the first scheduled run on Monday at 03:41 UTC.
- **The dependency graph:** the `sbom` job's SPDX snapshot was submitted (step "Submit the SBOM to the dependency graph"), and the dependency graph's SBOM lists 1220 packages.

### F08 — Full-history secret scan as a required check (merged into F02)

Merged into F02 on 2026-11-04. F08 was to record the two `.gitleaksignore` fingerprints and make `secrets-history` required once the user had rotated the v1 credential (U1). The user declined U1 and accepted the risk, so F02 records the fingerprints with a dated comment and requires the scan at once. The ID stays reserved; nothing is committed under it.

### F04 — Platform and practice data layer

**Commit:** `feat(api): add per-practice databases with provisioning and runner` · **Depends on:** - · **Owner:** backend-engineer; devops-engineer for compose; security-reviewer reviews credentials and isolation

Scope ([ADR 0005](../adr/0005-multi-tenancy.md), [02 §5–§6](02-api.md#5-data-layer-and-tenancy), [02 §9](02-api.md#9-prisma-schemas-and-conventions)):

- Compose `db` (PostgreSQL 18.6, `postgres:18.6-trixie` pinned by its index digest, still the newest 18.x on 2026-11-05; `max_connections=200`, the server log settings, a TCP health check) with `infra/local/postgres/init/01-cluster.sh`: roles `platform_owner`, `platform_app`, `medibooker_provisioner` (`CREATEDB`, `CREATEROLE`, `createrole_self_grant = 'set'`), no group role for practices; database `medibooker_platform` with the builtin `C.UTF-8` locale and `CONNECT` revoked from `PUBLIC` ([07 §2](07-docker-ci-cd.md#2-compose-for-local-development)). The database variables in the root `.env.example`, among them `DATABASE_ADMIN_URL`, the cluster superuser for the local tools only; root scripts `db:up`, `db:migrate`, `db:seed`, `db:reset`, `test:integration`, `check:migrations`; Turbo tasks `db:generate`, `db:*`, `test:integration`.
- `apps/api/prisma/platform` and `apps/api/prisma/practice` with `prisma.platform.config.ts` and `prisma.practice.config.ts` (optional `process.env` URLs, the root `.env` outside production), generators `prisma-client` (ESM, `partialIndexes`) into `src/generated/platform` and `src/generated/practice`, `scripts/write-schema-versions.ts`.
- Platform models: `Practice` (`practices`: id, status with the seven values of ADR 0005 §5, market, `cluster_id`, `database_name`, `app_secret_ref`, `owner_secret_ref`, `route_version`, `schema_version`, `migrated_at`, `migration_error_code`, `purged_at`, timestamps), `PracticeSlug` (`practice_slugs`: `slug` primary key with `CHECK (slug ~ '^[a-z0-9-]{3,40}$')`, `practice_id`, `created_at`, `retired_at`; partial unique index: one current slug per practice), `DatabaseCluster` (`database_clusters`: id, region, host, port, `tls_mode`, `ca_secret_ref`, `provisioner_secret_ref`, `database_limit`, status), append-only `platform_audit_events`. First platform migration with `ALTER DEFAULT PRIVILEGES … TO platform_app`, then `REVOKE INSERT, UPDATE, DELETE ON practices, database_clusters FROM platform_app` and the revokes on `platform_audit_events` ([02 §9](02-api.md#9-prisma-schemas-and-conventions)).
- Practice model: `PracticeIdentity` (`practice_identity`, singleton with the practice id); the first practice migration grants to the role named in `medibooker.app_role` through `app_role()` and makes `practice_identity` read-only for it.
- `scripts/check-migrations.ts` with unit tests (`scripts/check-migrations.test.ts`) and the root script `check:migrations`, run by `verify` and by `quality`: the atomic header with both `SET LOCAL` timeouts, `-- contract`, reviewed exceptions, no literal role names in practice grants.
- `apps/db-migrate` (`@medibooker/db-migrate`, Node type stripping, `pg`, `@types/pg`): `medibooker-db migrate platform|practices|all` (with P3009 recovery, lock retries and timeout termination), `provision`, `verify`, `roles reconcile`, `reset-local`; `createPracticeDatabase()` as the only creator of practice databases; SCRAM verifiers, connection limits and role settings; the operator audit of every command; the JSON-only output; `DATABASE_CLUSTER_ENDPOINTS`; the `SecretStore` port with the development store (`dev:` and `env:` references, local and CI only); exports `.` and `./testing` (`provisionPractice` with the template fast path, `dropPractice`, `seedPracticeFixture`, `loadWorkspaceEnv`) for the seed, the test harness and later the web e2e fixtures.
- API: `common/time` with the `Clock` port, `SystemClock` and `FixedClock` (a correction of 2026-11-05: the acceptance below steps the `FixedClock`; `convert.ts` and `CLOCK_FIXED_AT` stay with P02); `PlatformPrismaService`, `PracticeConnectionManager` (purposes and budgets, `evictIdle()`, the secret cache, TLS options, the identity and ACL check), `PracticeContext`, `PracticeTransactionalAdapter` next to the platform `TransactionalAdapterPrisma` (two `ClsPluginTransactional` connections), `PracticeContextInterceptor` and `@PracticeScoped('id')` (the mechanism with the status table, the market check and the schema guard, and a test-only route; slugs in P02, the index and membership checks in A01), `PracticeRunner` with `runInPractice()` and `forEachPractice()`, `PracticeCache`, `PracticeUnavailableError` (as a 503 `ServiceUnavailableException` with `Retry-After: 30` until X01 catalogues it), the schema guard, `GET /health/ready` (platform database, platform schema version, `MARKETS` set, draining), `MARKETS`, `DATABASE_TX_*`, the pool, client and budget limits; `parseEnv` rejects a `PLATFORM_DATABASE_URL` without `sslmode=verify-full` outside `local` and `ci`; `SECRET_STORE` accepts only `dev`, in `local` and `ci`, and stays unset elsewhere until OPS01, so every practice answers 503 there.
- Seed: `al-noor` (Asia/Riyadh) and `lindenhof` (Europe/Berlin) with fixed UUIDs, provisioned through `provisionPractice()` as `medibooker_provisioner`, plus the migrated `practice_template` with its migration recorded as the database comment.
- Integration harness: Testcontainers global setup with the production log settings, `log_statement=all` and durability off, its cluster prepared by `01-cluster.sh` itself (run by the image's entrypoint), ryuk off in CI (`TESTCONTAINERS_RYUK_DISABLED`), templates that accept no connections after the drift copies, per-file databases through `createPracticeDatabase()`, `test/support/practices.ts`; the drift spec `migrations.int-spec.ts` for both schemas and the specs `platform-schema`, `seed`, `db-migrate-testing`, `health-ready` and `logging`; the tenancy specs `provisioning`, `credentials`, `tls` (with the staging case, because staging requires TLS), `connection-manager`, `connection-memory`, `status`, `context` and `migration-runner` ([06 §4](06-testing.md#4-authorization-and-tenant-isolation)); CI `integration` job, which pulls the digest-pinned image anonymously ([ADR 0009](../adr/0009-ci-branch-model-and-supply-chain.md) decision 9); the `quality` steps `db:generate` without database variables and `check:migrations`. The API's tsconfig, one for sources and tests (`noEmit`), sets `allowImportingTsExtensions`; `@peculiar/x509` generates the TLS spec's certificates at run time.
- Logging of the data layer ([02 §8](02-api.md#8-logging-and-redaction)): `bindLogFields(logger, fields)` in `common/logging`, which passes bindings through the field allowlist before nestjs-pino's `assign`, with the first binding (`practiceId`); the reviewed fields `practiceId`, `clusterId` and `reasonCode`. No provider does I/O while the app is built or initialised: the pools connect on their first query, and `src/main.ts` checks the platform database (`SELECT 1`) after `listen`, once `registerProcessHandlers` logs through pino, so a failed connect becomes one fatal pino line and never a line of Nest's console logger ([02 §3](02-api.md#3-bootstrap); the plan's `onModuleInit` would have broken F03's Docker-free taken-port test).
- `nestjs-feature` skill: rule 5 and the booking example (`@InjectTransactionHost('practice')` and `@Transactional('practice')` instead of `PrismaService` and `this.prisma.$transaction`, the two schemas, row locks without a `userId` filter on a shared table); `.claude/agents/architect.md`: the schema paths `apps/api/prisma/platform/schema.prisma` and `apps/api/prisma/practice/schema.prisma`.
- `docs/dev/getting-started.md`: Docker Desktop as the prerequisite for database work, the one root `.env`, the database commands, how to author a migration; no `prisma dev` fallback.

Acceptance (integration tests in CI unless stated):

- Both migration sets apply to an empty PostgreSQL 18.6, and both drift specs exit 0.
- `provision` runs as `medibooker_provisioner`, never as the superuser, on a cluster prepared only by `01-cluster.sh` (or the identical Testcontainers setup). It creates `practice_<id32>` with the builtin `C.UTF-8` locale, its app and owner roles with their connection limits and settings, and an `ACTIVE` registry entry with the current `schema_version`; a second run changes nothing; a run stopped after the role step completes on the next run; both runs leave `platform_audit_events` rows.
- A's app role gets `permission denied for database` on B's database, on a template copy of B and on `medibooker_platform`. With B's `CONNECT` opened to `PUBLIC` by the test, A's role connects but reads no table of B, and the connection manager refuses B's client with `PRACTICE_ACL_OPEN`. In its own database A's role has DML on a new table, cannot `CREATE` or `DROP`, and cannot change `practice_identity`.
- `platform_app` gets `permission denied` when it updates `cluster_id`, `database_name`, a secret reference, `route_version` or `status` of a practice, or any `database_clusters` row.
- `tls.int-spec.ts`: a practice client with the right CA connects with `verify-full`; with a wrong CA it answers 503 and the server log shows no authentication attempt; the runner's Prisma URL with a wrong CA fails; a unit test covers the TLS options built for each `tls_mode`.
- 200 interleaved concurrent requests over A and B through a test-only `@PracticeScoped` route each return only their own `practice_identity`; concurrent first use of one practice creates one client.
- A registry entry pointing at B's database for A's id is refused with 503 and the log code `PRACTICE_IDENTITY_MISMATCH`.
- Every status of ADR 0005 §5 gives its answer on the test-only route and in `runInPractice`, also through a client cached before the change; after the test revokes `CONNECT` from B's app role and terminates its sessions, a cached client answers 503; nothing returns B's data. Under `APP_ENV=staging`, a practice with market `XX` answers 503 while `/health/ready` stays 200 (in `tls.int-spec.ts`, because staging requires TLS).
- With `PRACTICE_CLIENTS_MAX=2`, a third practice evicts the least recently used idle client; a client with a request in flight is never closed; after stepping the `FixedClock` by `PRACTICE_CLIENT_IDLE_MS`, `evictIdle()` closes an idle client. With two clients in use by signed-in requests, `forEachPractice` over five practices and a burst of public acquisitions evict neither, and at most `JOB_PRACTICE_CLIENTS_MAX` job clients are open at once.
- Practice data access without a resolved practice throws `PracticeContextMissingError`; `runInPractice` and `forEachPractice` isolate a failing practice and run the others; concurrent `PracticeCache` reads for A and B return their own values.
- Migration runner: with a fixture migration both practices end at the same `schema_version`. A fixture that fails in B leaves A migrated and B on its previous version with `migration_error_code`, and the runner exits 1; after the fixture is fixed, the next `medibooker-db migrate practices` resolves B's failed entry and completes B without a manual step. A fixture that waits on a lock held by the test fails with `lock_not_available` and succeeds on a retry once the lock is released.
- `pnpm check:migrations` fails for a fixture without the transaction header, for a `DROP` without `-- contract` and for a grant naming a role literally.
- A practice whose `schema_version` is older than `PRACTICE_SCHEMA_REQUIRED` answers 503 with `Retry-After`; `medibooker-db verify` exits 2 after the test alters a practice table by hand.
- `/health/ready` returns 200 with the platform database and 503 without it.
- A child-process test of `src/main.ts` (as `src/main.spec.ts` runs it) whose platform database refuses the connection at boot writes one fatal pino line without host, user or password, nothing to stderr, and exits 1; `bindLogFields` drops a binding outside the allowlist.
- The slug `Al Noor` is rejected by the CHECK and `al-noor` accepted; a second current slug for one practice is rejected; a retired slug of A cannot be inserted for B.
- Running the seed twice leaves all row counts unchanged.
- `pnpm --filter @medibooker/api db:generate` succeeds without any database variable; `pnpm test` still needs no Docker; `pnpm --filter @medibooker/api typecheck` covers `prisma/seed.ts` and `test/**`, which import `@medibooker/db-migrate/testing`.
- A forced `PrismaClientValidationError`, a CHECK violation and a unique violation carrying `secret-value` or `sara@example.test` leave no trace of the value in the captured logs or in the Testcontainers server log (which runs with `log_statement=all`); the server log contains no generated password after the provisioning tests; log capture during provisioning, migration and a refused connection finds no password, host or connection string.
- The heap per open practice client is measured in an integration test that opens 20 clients (`connection-memory.int-spec.ts`, which writes `apps/api/reports/practice-client-memory.json`); the result and the derived `PRACTICE_CLIENTS_MAX` default are in the commit body.
- `grep -nwE 'PrismaService|prisma\.\$transaction' .claude/skills/nestjs-feature/SKILL.md` (whole words, so `PlatformPrismaService` does not count) and `grep -n 'apps/api/prisma/schema.prisma' .claude/agents/architect.md` find nothing.
- Recorded: `pnpm db:up && pnpm db:migrate && pnpm db:seed` works locally with Docker Desktop from one root `.env`, and `docker compose exec -T db psql -U postgres -lqt` lists `medibooker_platform`, both practice databases and `practice_template`.

### F05 — API images, compose app stack and delivery pipeline

**Commit:** `build(docker): add API images, compose stack and GHCR publishing` · **Depends on:** U5 · **Owner:** devops-engineer; security-reviewer reviews

Scope ([07 §1–§6](07-docker-ci-cd.md)):

- From B04: one journey in the `images` job through the real API, sign-up to a cancel, because no test in CI books against it today (a stub stands in for the browser tests, and the journey was run by hand on the development stack).
- `apps/api/Dockerfile` (`base`, `deps`, `build`, `runtime`, `migrate`), `docker-bake.hcl`, `.dockerignore`, `.trivyignore`; `packageExtensions` for the Prisma peer; `apps/db-migrate/package.json` with `"files": ["src"]`.
- The migrate image: `medibooker-db` as entrypoint, both schemas, migration folders and configs under `/app/schema`, `PRISMA_ROOT=/app/schema`.
- Compose profile `app` with `migrate` (`migrate all`) and `api`, both with `DATABASE_CLUSTER_ENDPOINTS` set to `db:5432`, and the hardening baseline; the `migrate` service's memory limit from the measurement below.
- `ci.yml` jobs `images` (seeding the compose database from the runner before the stack starts) and `publish`; `deploy.yml` placeholder with the plan (platform migration, the practice runner, API, web, `verify`, smoke).
- The CodeQL job in `ci.yml` (ADR 0009 follow-up, deferred from F04, whose scope did not list it): a job that `ci-ok` needs, with an `output:` directory on `analyze` and a step that fails when the SARIF holds any result; reviewed exceptions only as dated `query-filters`; the weekly schedule of `codeql.yml` stays. Until then the main agent triages the CodeQL alerts after every push.
- `docs/adr/0010-container-images-and-delivery.md`: the image set, the `pnpm fetch` pattern, the migrate image as the home of every database task, secrets only as BuildKit secrets or run-time identity, tags, attestations, rollback by digest and expand/contract migrations across practices.

Acceptance:

- CI builds `api` and `api-migrate` on every push; on `v2-planning`, `publish` pushes `sha-<7>` and branch tags only after every other job is green, and `gh attestation verify oci://ghcr.io/mohamadalaskari/medibooker-api@<digest> --repo MohamadAlaskari/MediBooker-v1` exits 0.
- Runtime image: `docker run --rm --entrypoint id <api image>` prints `uid=1000`; `docker run --rm --entrypoint sh <api image> -c 'command -v npm; ls node_modules/.pnpm | grep -E "^(prisma|vitest|typescript)@"; ls node_modules/@medibooker 2>/dev/null | grep -x db-migrate'` prints nothing; the image contains no `.env`.
- The build fails when the OpenSSL 3 schema engine is missing from `/out/migrate`; `docker run --rm <migrate image> --help` lists `migrate` and `provision`.
- After `pnpm db:seed` from the host, the compose `migrate` service (`read_only: true`) exits 0 against the seeded practices through `DATABASE_CLUSTER_ENDPOINTS`, and `docker compose run --rm migrate migrate all` exits 0 a second time. From P02 the `images` job also gets `/api/v1/public/practices/al-noor` through the proxy.
- In the CI run of this commit, `docker compose down -v && docker compose up -d --wait db && pnpm db:migrate` passes ten times in a row (the TCP health check); afterwards the step runs once.
- The peak memory of `migrate practices` with `MIGRATION_CONCURRENCY=4` is measured with `docker stats`; the `migrate` service's `mem_limit` derives from it, and both numbers are in the commit body for OPS01's task size.
- Trivy (vulnerabilities and secrets, HIGH and CRITICAL, unfixed ignored) reports nothing for both images.
- Smoke test: `docker compose --profile app up -d --wait --no-build` brings `/health/ready` to 200.
- `docker save <api image> | gzip | wc -c` is at most 157286400 (150 MB); the migrate image at most 209715200 (200 MB); the measured sizes are in the commit body.
- `deploy.yml` dispatched for `staging` prints three digests, verifies their attestations, prints the plan with both migration steps and ends with the no-target notice; for `production` it waits for the reviewer.

As built, first part (the user's request of 2026-11-06, ADR 0010): the API and web images, two stacks (`compose.dev.yaml`, `compose.prod.yaml`) and the control menu `medibooker.cmd` / `medibooker.sh` with `scripts/medibooker.ts`, which needs only Node and Docker. A smoke test in the menu checks a running stack, and the CI job `images` starts both stacks through the menu and runs it. Still open, just before OPS01: `docker-bake.hcl`, `.trivyignore` and Trivy, publishing to GHCR with attestations, `deploy.yml`, the CodeQL job in `ci.yml`, the memory measurement of `migrate` (a 1 GB limit until then) and the size budgets. The Dockerfile of 07 §1 needed no change except health-check timings; `pnpm install --trust-lockfile` is left out. Open minors of the security review: `apps/web/src/proxy.ts` matches too little (`/apifoo`, `/en/foo.bar` get a 404 without CSP), to fix with P03, which adds `robots.txt` and the sitemap there; ports 8081 and 8082 go in OPS01; during a run of the integration tests Testcontainers publishes its PostgreSQL on all interfaces, with random passwords and synthetic data (accepted).

### F06 — Next.js web skeleton

**Commit:** `feat(web): add Next.js 16 skeleton with CSP nonce and locale routes` · **Depends on:** - · **Owner:** web-engineer; devops-engineer for the image

Scope ([03](03-web.md)):

- `packages/i18n` (minimal): committed `locales.json` (`["ar","en"]`, exported as `./locales.json`), `locales.ts`, `direction.ts`, `negotiate.ts`, tests, `tsc` build with `library.json`.
- `apps/web`: `next.config.ts` with the static headers, `src/proxy.ts` with `buildCsp`, the nonce and a locale-prefix redirect, `instrumentation.ts`, `[locale]/layout.tsx` (`lang`, `dir`), placeholder page, `not-found`, `global-error.tsx`, `healthz`; `typecheck` = `next typegen && tsc --noEmit`; ESLint 10-compatible Next.js and accessibility rules, recorded in ADR 0006.
- `vitest.config.ts` (React Compiler through `@rolldown/plugin-babel`, `server-only` alias, `TZ`); `playwright.config.ts` (projects, retries with `failOnFlakyTests`, `updateSnapshots`, reporters, the axe fixture).
- `apps/web/Dockerfile`, bake target `web`, compose `web` and `proxy` (Caddyfile without access log); CI job `e2e-web`; the `images` job gains the web image and the Playwright `@smoke` project against port 8080.
- `react-web-feature` skill: `src/proxy.ts` instead of `middleware.ts`, `src/app`, the `no-store` public fetch, the JSON-LD exception.

Acceptance:

- `curl -sI localhost:3000/` answers 307 to `/ar`, with `Accept-Language: en` to `/en`; `/de` answers 404.
- `/ar` has `lang="ar" dir="rtl"`, `/en` has `dir="ltr"`.
- Every HTML response carries a CSP with a fresh nonce, no `'unsafe-inline'` in `script-src`, HSTS and COOP, and no `Set-Cookie`; Playwright records no CSP violation; `/healthz` returns 200; axe reports no serious or critical violation.
- Unit tests: `buildCsp`; `negotiateLocale('en-US,en;q=0.9,ar;q=0.8')` is `en` and an unknown language gives `ar`; `headers()` output is identical for `APP_ENV=local` and `APP_ENV=production`.
- `git clean -xfd apps/web && pnpm --filter @medibooker/web typecheck` passes after `pnpm install --frozen-lockfile`.
- The web image runs as `node`, becomes healthy, and is at most 150 MB compressed; `docker compose --profile app up` serves port 8080 with `/api/*` proxied, and the `@smoke` project passes there.
- The proxy chooses the request id: a request to port 8080 with a client `X-Request-Id` (a valid UUID) is answered with a different id ([02 §4](02-api.md#4-request-pipeline-and-core-abstractions)).
- `grep -rn "middleware.ts" .claude/skills/react-web-feature/SKILL.md` finds nothing.

As built (lean mode): `output: 'standalone'`, the web Dockerfile, the compose `web` and `proxy` services and the `images` job move to F05, so the e2e tests run `next start`; the React Compiler in Vitest and the `server-only` alias wait for the first component test (X06). The reserved-slug list moves to M01, the first code that writes a slug. A 404 for a language we lack renders `global-not-found.tsx` (`experimental.globalNotFound`), because the root layouts live under `[locale]`. `eslint-plugin-jsx-a11y` runs on ESLint 10 although it does not declare it.

### F07 — Expo SDK 58 mobile skeleton

**Commit:** `feat(mobile): add Expo SDK 58 skeleton with router and test setup` · **Depends on:** - · **Owner:** mobile-engineer

Scope ([04](04-mobile.md)):

- `apps/mobile` from the SDK 58 default template, trimmed to `app/_layout.tsx`, `app/index.tsx` and `+not-found.tsx`; native packages through `npx expo install`; committed `expo-env.d.ts`; tsconfig order `strict.json`, then `expo/tsconfig.base`.
- `app.config.ts` (placeholder identifiers, `supportedLocales` from `@medibooker/i18n/locales.json`, `android.allowBackup: false`, `expo-build-properties` with `usesCleartextTraffic: false`, React Compiler, no `expo-updates`); `eas.json` (https origins for preview and production); `lib/env.ts` with the https rule.
- `jest.config.js` (ios and android projects, `passWithNoTests: false`, reporters, `transformIgnorePatterns`, `TZ` global setup) with a smoke test; a `jest` preset in `@medibooker/eslint-config` with `eslint-plugin-jest`; ESLint 10-compatible Expo rules, recorded in ADR 0006.
- pnpm `overrides` for React; a CI check for one `react` resolution; `expo export`, `expo install --check` and `expo-doctor` (directory check off) in `quality`.
- The home screen imports `getDirection` from `@medibooker/i18n`, proving workspace resolution through Metro.
- `react-native-screen` skill: tsconfig order, `reloadAppAsync()`, no `expo-updates`, https rule.

Acceptance:

- `pnpm --filter @medibooker/mobile test` runs at least one test in each project; with a `testMatch` that matches nothing it fails.
- `expo export --platform android --platform ios` passes in CI with the isolated linker; `npx expo install --check` and `expo-doctor` are clean.
- The lockfile resolves exactly one version of `react` (CI check).
- `git clean -xfd apps/mobile && pnpm --filter @medibooker/mobile typecheck` passes after `pnpm install --frozen-lockfile`.
- CI fails when `eas.json` gives `preview` or `production` an `EXPO_PUBLIC_API_ORIGIN` that does not start with `https://`; a unit test proves `env.ts` rejects `http://` outside `__DEV__`.
- `npx expo config --type public` shows `android.allowBackup: false` and no `updates` key.
- After the push (and U4), Renovate's dependency dashboard shows the Expo-managed packages of `apps/mobile/package.json` as awaiting approval.
- Recorded: the app opens in Expo Go (SDK 58) on an Android emulator from the Windows machine and shows RTL for an Arabic device.

### F09 — File storage: port, Azure and Azurite

**Commit:** `feat(storage): add object storage port with Azure and Azurite` · **Depends on:** - · **Owner:** backend-engineer and devops-engineer; security-reviewer reviews

The user's request of 2026-11-07: images and PDFs in Azure Blob Storage in production, in Azurite on the developer's machine, behind an abstraction so that another provider can be connected later ([ADR 0015](../adr/0015-object-storage.md)). The foundation of R02, M01 and M03; nothing but the check command uses it yet.

Scope: the port `ObjectStorage` with `ObjectKey`, an adapter for Azure and Azurite, an in-memory adapter for tests, the unconfigured variant, the env rules, the check command `dist/cli/check-storage.js`, the `azurite` service in `compose.dev.yaml` and the menu entries "Datei-Speicher prüfen" (both stacks), "Azure-Speicher eintragen" and "Azure-Speicher austragen" (production stack).

Acceptance: the contract suite `test/support/object-storage-contract.ts` passes on the in-memory adapter and on a real Azurite; a signed upload creates and cannot replace, an expired or edited signed URL is refused, a signed download cannot write, one practice's URL does not reach another's object; no key, signature or provider message reaches an error or the check command's output; the API starts without a provider; "Datei-Speicher prüfen" passes in the development stack.

As built (`95e5b8e`): all of the scope. The adapter bounds every call with abort signals, because `tryTimeoutInMs` does not end a silent server, and uploads a stream block by block, because the SDK's `uploadStream` passes no signal to its blocks (ADR 0015). `AZURE_LOG_LEVEL` joins the debug switches that staging and production refuse. The development image installs `--prefer-offline` instead of `--offline`, because pnpm's trust policy needs the metadata of a new package. Measured on Azurite 3.37.0 and on local fake servers, not on Azure: that needs the user's account (RT-95).

From the security review, which approved it: a signed upload with `c` also allows Copy Blob into its key, on Azurite even from another practice, so `ObjectInfo.copied` shows such an object for R02 to refuse; a signed download now also sets `Cache-Control: private, no-store`, because the uploader chooses the object's own headers. What the review left to R02 is in its section.

### I01 — The installation's practice at the root of its domain

**Commit:** `feat(web): serve the installation's practice at the domain root` · **Depends on:** - · **Owner:** web-engineer

The user's decision of 2026-11-10: one installation per practice, under the practice's own domain, and a patient learns nothing of other practices ([ADR 0016](../adr/0016-one-installation-per-practice.md)).

Scope: `PRACTICE_SLUG` in the web server's environment, required in staging and production; the practice's page at `/{locale}`; its own path and a retired slug lead there with 308; canonical address, `hreflang`, structured data and the sitemap name the root and nothing else; both stacks and the browser tests run as an installation of the demo practice; the menu's links and checks point at the root.

Acceptance: `/en` and `/ar` show the practice with its search data; `/en/al-noor` and `/en/old-name` answer 308 to `/en`; the sitemap names `/ar` and `/en` and no other practice; staging and production refuse to start without `PRACTICE_SLUG`.

As built (`f1af019`): all of the scope. The walk over all published practices left the web server: the sitemap of an installation has one practice. `GET /public/practices` stays in the API, unused by the web, until a cleanup removes it.

### I02 — The practice's brand

**Commit:** `feat(web): show the practice's brand on its pages and e-mails` · **Depends on:** - · **Owner:** web-engineer and backend-engineer

Scope: the practice's name (its logo with M01 and R02) instead of the MediBooker logo in the header of every page, also the sign-in, account and portal pages; a small "powered by MediBooker" in the footer; page titles with the practice's name; account e-mails in the practice's name, from `MAIL_FROM` of the installation; ADR 0002's fixed MediBooker logo becomes the footer note.

As built (`7f2c8ac`): the sign-in, account and portal pages carry the practice's name and a footer "Powered by MediBooker"; the practice's own page keeps its footer "Booking with MediBooker". Its colours stand in the head of every document, set once by the root layout: a layout that a client navigation renders anew would bring a style with another request's nonce, which the CSP refuses. Titles end with the practice's name through the root layout's title template, and the practice's page names it once. The API reads `PRACTICE_SLUG` too, required in staging and production, and an account e-mail says "your account at <practice>" with the name from the registry in the account's language. No catalogue text names MediBooker any more; the product's name comes as `{product}`. The logo of a practice follows with M01 and R02; until then its name stands in the frame.

## Cross-cutting systems


### I03 — German as a third language

**Commit:** `feat(i18n): add German as a third language` · **Depends on:** the user's decision of 2026-12-01 · **Owner:** main agent

The user may sell in Germany too ("ich möchte noch Deutsch hinzufügen"). As built (`917eece`):

- **Catalogue.** `packages/i18n/src/messages/de.json`, every message of English in German (formal "Sie", the practice software's usual terms; 1,007 messages, the same keys, placeholders and cases, checked by the catalogue's tests, which format every message in every language). `LOCALES` is `["ar","de","en"]`; Arabic stays the default.
- **A practice's languages.** `medibooker-db practice create` takes `--locales de,en` and a name per language (`--name de=Praxis Müller`; `--name-ar` and `--name-en` as before); provisioning writes `supported_locales` exactly. The menu's "Praxis anlegen" asks for the market first and suggests its languages (`DE`: German and English) and its time zone, then a name per language and the default.
- **Demo data.** `lindenhof` in Berlin offers German and English, German first, with German texts; its demo accounts write German e-mails.
- **Web.** Every page exists in German at `/de/…`, negotiated from `Accept-Language`; the language switch names the other languages each in its own. The smoke test signs in in German, with axe at both widths.
- **Since M01** the pages of an installation offer only the languages its practice chose (W17). The texts of a practice in German come from its management, in the dashboard (M02) or the page's settings (M01).
- **Security review** (2026-12-01, one review together with the empty start `2a139ce`, the CI step `1deb2cc` and `53c2b2f`): passed, no blocker or major. The menu passes its answers as an argv array without a shell, and `safeReturnPath` keeps every path same-origin and locale-prefixed with `de`. Open (info): `practice create` checks a language code only by its form; the menu limits it to the product's. The German consent and privacy texts went in under the existing text versions, so counsel confirms their wording before the first German practice (D8). The demo data's findings are with OPS01 and in getting-started.


### I04 — The language switch

**Commit:** `feat(web): choose the language in a menu with flags` · **Depends on:** I03, the user's wish of 2026-12-01 · **Owner:** ui-designer (Figma first), main agent

The user's words: a click on a globe that shows the current code (AR, EN or DE) opens a menu with each language's flag and code. Since the same day every UI change is made in Figma first. As built (`e4b56c8`):

- **Figma.** The components Language Switch, Language Menu Item and Language Menu with `Flag/sa` (Arabic), `Flag/de` (German) and `Flag/gb` (English) replace every switch of the portal, the public page (PW13, PW14), the sign-in (W3, W4) and the tablet frames. Each screen's prototype opens the menu. The design-system skill names the components.
- **Web.** `components/ui/dropdown-menu.tsx` (the registry's React Aria menu, reduced and adapted to the Figma menu: `bg/surface-raised`, Elevation/2, items of 44 px, the selected one on `bg/brand-subtle` with the check at its end, the motion tokens with opacity only under reduced motion) and `components/ui/flag.tsx` with the artwork exported from Figma in `public/flag-<country>.svg`. `LanguageSwitch` is a button with the globe, the code and a chevron; its menu is single selection (`menuitemradio`). The page loads anew in the chosen language with its fragment, which can hold a token. Since M01 every page offers the languages the practice chose (W17), and a practice with one language has no switch.
- **Accessibility.** The button's name holds the code it shows ("EN – English, change language"; WCAG 2.5.3); an item is named by the language in itself, with its `lang`, and the code ("العربية AR"). The code is Latin with `dir="ltr"` and `translate="no"`; in Arabic the order mirrors, the flags and icons do not.
- **Tests.** The German smoke test opens the menu, finds the three languages with German checked, checks the open menu with axe and closes it with Escape; the tests that changed the language by a link now choose it in the menu (`chooseLanguage`).
- **Since then.** The commit hid the keyboard's focus ring of the button and of the menu's items: `outline-none` beside `outline-2`, which axe does not see. M01 brought it back, and a browser test now looks for it. Figma's Sidebar shows the switch since M01.
- **Open.** The flags of Arabic and English are the user's choice; another practice's market may want others, which would be a setting of its own.

### X01 — Server error system and field validation

**Commit:** `feat(api): add problem+json error system and field validation` · **Depends on:** - · **Owner:** backend-engineer; security-reviewer reviews

Scope ([05 §1](05-errors-i18n-tokens.md#1-error-system)): `common/errors` (catalogue, field codes, `DomainException`, `ProblemDetailsFilter` with status-only mapping and `detail` = title, replacing F03's `UnknownExceptionFilter` and keeping its logging rule of [02 §8](02-api.md#8-logging-and-redaction), the `PracticeUnavailableError` and `PracticeContextMissingError` rows, validation exception factory, Prisma error mapper, `@ApiErrors`, `ProblemDetails` DTO); `common/validation` field decorators; `JsonOnlyMiddleware`; 401, 413, 415, 429 and 503 as problem+json; `docs/adr/0011-error-model.md`; `api-contract` skill (generic codes, status policy, URN type, `requestId` and `params`); `nestjs-feature` skill (`DomainException` signature, field decorators, `@PracticeScoped`).

Acceptance (HTTP tests without a database):

- Unknown route → 404 `NOT_FOUND`; `GET /api/v1/nope?email=sara@example.test` → 404 with the query in neither the body nor the captured logs.
- Deny-by-default → 401 `UNAUTHENTICATED`.
- The probe DTO returns `items[0].name` paths with field codes; an unknown property (including `practiceId`) → `UNKNOWN_FIELD`.
- Malformed JSON containing `secret-value` → 400 `VALIDATION_FAILED`, value in neither body nor logs; a body over 100 kB → 413; a `text/plain` POST → 415; throttled → 429 with `Retry-After`.
- A thrown `Error('secret-value')` → 500 `INTERNAL_ERROR` with a request id and no stack, message or value in the body or logs; a `PracticeUnavailableError` → 503 `SERVICE_UNAVAILABLE` with `Retry-After`.
- Every error response has `application/problem+json`, `Cache-Control: no-store` and `X-Request-Id`.
- Unit: catalogue invariants and one table test per filter source.

As built (one commit with X02): `jsonOnly` is a plain middleware in `common/errors`; the shared field decorators of `common/validation` wait for their first consumer, until then a DTO uses class-validator directly; `PracticeContextInterceptor` keeps answering with a `ServiceUnavailableException`, which the filter renders by its status, and the filter also renders a `PracticeUnavailableError` that reaches it directly.

### X02 — OpenAPI 3.1 contract and app-config endpoint

**Commit:** `feat(contract): generate OpenAPI 3.1 document and app-config endpoint` · **Depends on:** - · **Owner:** backend-engineer; architect reviews

Scope:

- `src/openapi/document.ts` and `generate.ts` (explicit placeholder env), Swagger UI behind `OPENAPI_UI_ENABLED`, committed `apps/api/openapi.json`; root scripts `generate` and `check:drift` (`scripts/check-drift.ts` regenerates and fails on any change or untracked generated file); `verify` gains `check:drift` (it runs `build` since F03).
- `modules/app-config`: `GET /api/v1/public/app-config` → `{ minimumSupportedVersion: { ios, android }, supportedLocales, defaultLocale }` with `@PublicCache(300)`.
- `NoStoreInterceptor` with the `@PublicCache` guardrail; architecture tests ([02 §11](02-api.md#11-openapi-generation-x02)), including the `@PracticeScoped` placement and the `@Public()` path allowlist, which extends the route inventory test of F03 (`common/security/public-routes.spec.ts`: every route Nest maps, read at runtime through `DiscoveryService` and `isPublicHandler`, so a marker applied through `applyDecorators` counts too) with the allowed path prefixes; `test/integration/authz/matrix.ts` with `PUBLIC_OPERATIONS` and the registry architecture test.
- `docs/adr/0012-contract-pipeline.md` (Orval, committed generated code, drift checks).
- `api-contract` skill: public endpoints under `/public/practices/{slug}/…`, practice-scoped paths under `/practices/{practiceId}/…`, account-level ones under `/me` (ADR 0005 §3); tokens never in paths (`POST /practices/{practiceId}/staff-invitations/accept`, `POST /practices/{practiceId}/family-invitations/accept` and the E10 revoke-all token in the body); cache rules (practice page `no-store`, free times `max-age=30`, app config `max-age=300`, no ETag until a consumer needs one).

Acceptance:

- Running `pnpm generate` twice leaves `git status --porcelain` empty; a DTO change without regeneration makes `pnpm check:drift` exit 1.
- `openapi.json` declares `3.1.0`; operationIds are unique; every operation has `ProblemDetails` responses.
- `GET /api/v1/public/app-config` → 200 with `Cache-Control: public, max-age=300`; every non-public test route answers `Cache-Control: no-store`; a `@PublicCache()` on a route outside `/api/v1/public/` keeps `no-store` and logs an error.
- `/api/docs` returns 404 when disabled.
- Architecture tests fail for a fixture controller with `@Public()` outside the allowed prefixes, for a route under `/practices/{practiceId}` without `@PracticeScoped`, and for an operation missing from the registries.
- `grep -n "family-invitations/{token}" .claude/skills/api-contract/SKILL.md` finds nothing.

As built (one commit with X01): deferred are the app-config endpoint (→ X08), `@PublicCache` (→ P05) and ADR 0012 (→ X03). `@ApiErrors` is replaced by a post-processing step in `src/openapi/document.ts`: each operation gets its ProblemDetails responses by what its path says. `AUTHZ_MATRIX` and `CROSS_PRACTICE` arrive with A01; `test/integration/authz/matrix.ts` holds `PUBLIC_OPERATIONS`.

### X03 — Generated API client package

**Commit:** `feat(api-client): generate typed client, query hooks, zod and mocks` · **Depends on:** - · **Owner:** web-engineer; mobile-engineer reviews

Scope ([05 §1.6](05-errors-i18n-tokens.md#16-client-apierror-medibookerapi-client)): `packages/api-client` as a source package: `orval.config.ts` (react-query with the fetch mutator, zod target, MSW mocks), `src/http/fetcher.ts` (`configureApiClient({ baseUrl, credentials, getHeaders, timeoutMs, fetch })`, `apiFetch`), `src/errors`, `src/query` (`createQueryClient`, `createTestQueryClient`, `shouldRetryQuery`), committed `src/generated`, exports `.`, `./zod`, `./mocks`; tsconfig with shared fetch types; Vitest with MSW 3 and coverage gates; the drift check covers the client; `react-web-feature` skill: form schemas from `@medibooker/api-client/zod`, no `packages/validation`.

Acceptance:

- Tests: problem+json → `ApiError` with code, field errors and request id; an unknown future code is kept and `errorMessageKey` falls back by status; a non-JSON 502 → `UNEXPECTED_RESPONSE`; a rejected fetch → `NETWORK_ERROR`; a timeout → `TIMEOUT`; 204 → `undefined`; headers and the abort signal pass through; an injected `fetch` is used; the `shouldRetryQuery` table; nested field paths map; `useGetAppConfig` works against the generated MSW handler.
- A test asserts the client's `ErrorCode` equals the server catalogue.
- `pnpm --filter @medibooker/web typecheck` and `pnpm --filter @medibooker/mobile typecheck` pass.
- `grep -n "packages/validation" .claude/skills/react-web-feature/SKILL.md` finds nothing.

As built (one commit with X05): the app-config endpoint moved to X08, so the query test runs against `getPublicPractice`, and it uses `queryClient.query` with the generated options instead of rendering the hook, because no renderer exists before X06. The mobile typecheck moved to F07; the web consumes the package from P03. `msw` and `@faker-js/faker` are devDependencies. MSW 3 renames `onUnhandledRequest` to `onUnhandledFrame`.

### X04 — Shared ICU message catalogues

**Commit:** `feat(i18n): add shared ICU catalogues for Arabic and English` · **Depends on:** D1 · **Owner:** web-engineer and mobile-engineer; ui-designer reviews the copy

Scope ([05 §2](05-errors-i18n-tokens.md#2-i18n-and-rtl)): `packages/i18n/src/messages/{ar,en}.json` with `common`, `app`, `a11y`, `errors` (every catalogue code plus the client codes) and `validation`; `scripts/generate.ts` writing `src/generated/catalog.ts` and `locales.json`; `formats.ts`, `format-locale.ts`, `bidi.ts`; a `dev` script `tsc -b -w --preserveWatchOutput`; tests including render-all with the chosen engine; the `.gitleaks.toml` allowlist for the message files with a new case in `scripts/gitleaks-config.test.ts`; `docs/adr/0013-i18n-binding.md` recording D1; the `CLAUDE.md` i18n row changed by the main agent if D1 is option B.

Acceptance:

- Catalogue tests pass: key parity, ICU parse, argument parity, Arabic plural categories, every server and client code present, no HTML.
- The render-all test formats every key in both locales with the runtime engine without an error.
- Deleting one Arabic key fails `pnpm test`; a fixture locale file plus `pnpm generate` needs no code change; `locales.json` equals `LOCALES`.
- Unit tests: `getDirection`, `negotiateLocale`, `toFormattingLocale('ar', { numberingSystem: 'arab', hourCycle: 'h23' })` = `ar-u-nu-arab-hc-h23`, `isolateLtr`.
- `CI=true pnpm test:root` passes with a message key ending in `password` and a long label in the catalogue.
- Recorded: with `pnpm dev` running, an edit to `ar.json` reaches the web app without a manual build.

As built (one commit with X06, X07 and P03, ADR 0013): the catalogue with `common`, `app`, `a11y`, `errors`, `validation`, `errorPage` and `practicePage`, `formats`, `toFormattingLocale`, `isolateLtr`, the generator and the tests of 05 §2.3, among them the render-all test with `use-intl/core`. The `.gitleaks.toml` allowlist waits for the first key that needs it (A05), because the rule does not report labels with spaces. No `dev` script: `pnpm generate` and a rebuild of the image.

### X05 — Design and motion tokens from Figma variables

**Commit:** `feat(design-tokens): build design and motion tokens from Figma` · **Depends on:** - · **Owner:** ui-designer (export, Motion collection) and web-engineer

Scope ([05 §3](05-errors-i18n-tokens.md#3-design-tokens-motion-tokens-and-practice-themes)): the DTCG export into `packages/design-tokens/tokens/*.json`, including the new Motion collection with the confirmed values; `scripts/build-tokens.ts`; committed `css/tokens.css` and `src/generated/tokens.ts` with motion exports; `createColorTheme`, `BRAND_PRESETS`, `spacing`, `radius`, `borderWidth`, `typography`, `motion`, `contrastRatio`; a `dev` script; the drift check covers the outputs; the `design-system` skill pipeline section and `.claude/agents/ui-designer.md`.

Acceptance:

- Contrast: all five presets in light and dark match the `design-system` table (±0.01); every semantic text/background pair ≥ 4.5:1; borders and icons ≥ 3:1.
- Every semantic token exists in light and dark; only the nine brand tokens reference `var(--brand-*)`.
- Two builds are byte-identical; the snapshot of variable names and motion exports is stable.
- A Tailwind compile of a fixture generates no utilities for primitives or Tailwind defaults.
- `grep -rn "tokens.json" .claude/agents/ui-designer.md .claude/skills/design-system/SKILL.md` finds nothing.

As built (one commit with X03):

- A build of our own (`scripts/build-tokens.ts`) replaces Style Dictionary: every output would have been a custom format, and the package has one dependency less.
- The token files were checked against Figma with a read-only script: a hash per collection and mode, all 11 equal.
- Beyond the six namespaces, the stylesheet also resets `--font-weight-*`, `--leading-*`, `--tracking-*`, `--shadow-*`, `--ease-*` and `--container-*`. It adds what these replace: `shadow-elevation-*` from the Figma effect styles, `ease-standard`, `-enter`, `-exit`, and `max-w-page` with the two breakpoints from the `design-system` skill (`tokens/layout.json`, no Figma variables).
- Line heights are set directly per `:lang()`, so a passage in another language gets its own.
- No `dev` script: `node --watch-path` is not available on Linux and tokens change rarely; run `pnpm generate`.
- Open for the ui-designer: the `Motion` collection in Figma (`tokens/motion.json` is the source until then), and the decision on `text/tertiary` on `bg/subtle`, 4.43:1 in light. Until then the rule in the `design-system` skill applies, and a test keeps the value visible.

### X06 — Web shell: i18n, RTL, theme, fonts, motion and error routes

**Commit:** `feat(web): add i18n, RTL, theming, fonts, motion and error routes` · **Depends on:** D1 · **Owner:** web-engineer

Scope ([03](03-web.md)): the i18n binding (routing, request config, navigation, composition with the CSP proxy); fonts through `next/font/local`; Tailwind with `tokens.css` and the base layer; `data-theme` (cookie from signed-in areas, default `system`) and `data-brand`; providers (i18n, query); `lib/api.server.ts` (forwards `X-Forwarded-For`), `lib/api.client.ts`, `lib/errors.ts` (`useErrorMessage`), `lib/format.ts`; `[locale]/error.tsx` and `not-found.tsx`; skip link and focus on route change; `lib/motion` (`gsap.ts`, `inlineX`, `use-motion`); `no-system-clock` on `src/app/**`; `test/render.tsx`, `test/setup.ts`; `visual-baselines.yml`; the i18n section of `react-web-feature`.

Acceptance:

- Playwright: `/ar` renders RTL with Noto Sans Arabic and `/en` LTR with Inter (computed `font-family`); every request is same-origin; public routes set no cookie; dark mode follows `prefers-color-scheme` emulation and `data-theme`; `data-brand="ocean"` changes only the brand tokens (computed style of a neutral token unchanged); axe reports 0 serious or critical violations.
- Component test: an `ApiError` with `SLOT_NOT_AVAILABLE` renders the Arabic and English messages.
- Unit tests: `format.ts` in `Asia/Riyadh` with Western and Arabic-Indic digits and in `Europe/Berlin` across 2027-03-28; `inlineX` in `ltr` and `rtl`; the reduced-motion wrapper applies the end state; `api.server.ts` forwards `X-Forwarded-For` unchanged.
- A lint fixture with `new Date()` under `src/app/` fails.
- Dispatching `visual-baselines.yml` uploads the PNGs as an artifact.

As built (one commit with X04, X07 and P03): the next-intl binding (ADR 0013), the fonts, Tailwind with `tokens.css`, `theme.css`, `lib/api.server.ts`, `lib/format.ts`, `error.tsx`, `not-found.tsx`, the skip link, `lib/motion/gsap.ts` and `no-system-clock` on pages. `proxy.ts` matches files at the top level by extension, which closes the review finding of F05. Wait for their first consumer: the query provider, `lib/api.client.ts`, `lib/errors.ts`, the focus on route change and `inlineX` (P06, A05), `visual-baselines.yml`. Component tests render with `renderToStaticMarkup`, so no DOM library is needed yet. React Aria reads the nonce from `<meta property="csp-nonce" nonce>` for the style it injects.

### X07 — Web UI kit: shadcn/ui on React Aria

**Commit:** `feat(web): add shadcn/ui kit on React Aria mapped to design tokens` · **Depends on:** - · **Owner:** web-engineer, using the Figma pages Buttons, Form Controls, Badges & Avatars and Feedback

Scope (ADR 0007, [03 §9](03-web.md#9-styling-tokens-tailwind-and-shadcnui)):

- First `shadcn` as an exact-pinned devDependency of `apps/web` through the catalog, so pnpm's release-age gate and the lockfile apply to the CLI (ADR 0006); then `pnpm --filter @medibooker/web exec shadcn init --base aria --rtl`; `components.json`; `src/styles/theme.css` (variable mapping, `dark` variant).
- Components for v1: Button, Field/FieldGroup, Input, Textarea, Checkbox, RadioGroup, Switch, Select, Badge (status map), Avatar, Alert, Dialog, Sheet, Popover, Tooltip, Tabs, Skeleton, Spinner, Empty, sonner Toaster; `ErrorState` and `QueryState` composed from them. Variants and sizes adapted to Figma.
- The sonner CSP hash generator (`src/generated/csp-hashes.ts`) and the `buildCsp` change; `MutationCache` toasts.
- `prettier-plugin-tailwindcss`.
- `[locale]/dev/kit` overview in RTL and LTR, light and dark, with the motion patterns of ADR 0008 documented.
- `e2e/rtl-layout.spec.ts`; Figma node links in the handoff.

Acceptance:

- A test resolves every shadcn variable used by the components to a `--color-*` or `--radius-*` token; lint and the test find no hex, `oklch()`, `rgb()` or `hsl()` literal in `theme.css` or `components/ui`.
- Component tests by role and label: Dialog focus trap and Escape, RadioGroup arrow keys in RTL and LTR, disabled and loading states, mirroring of directional icons only.
- Playwright: the kit page is axe-clean in `ar` and `en`, light and dark; a page that shows a toast has no CSP violation; at 390 px with long synthetic Arabic strings `document.documentElement.scrollWidth <= innerWidth` and no button or badge overflows; the focus outline colour equals the `border/focus` token.
- `pnpm --filter @medibooker/web generate` twice leaves no diff.
- `pnpm --filter @medibooker/web exec shadcn add button --dry-run` reports no change to existing files; `grep -rn 'npx shadcn' .claude/skills docs/adr` finds nothing.

As built (one commit with X04, X06 and P03): `shadcn init --base aria --rtl` and `components.json`, `theme.css` with the variables of ADR 0007, and Button, Badge and Alert adapted to Figma and the tokens. `tokens/layout.json` gains `size.touch-target`, so `min-h-touch-target` exists; a class without a token generates nothing. The other components, the `dev/kit` page and the sonner hash come with their first consumer. When a component is added, map its classes to tokens: shadcn's defaults (`h-8`, `text-sm`, `px-2.5`) have none. It also imports `cn` from the package: use `@/lib/utils`, whose `cn` knows the type tokens, because the package's own reads `text-label-large` as a colour and silently drops it next to `text-text-brand`; a lint rule says so. `--overwrite` on the CLI replaces the adapted components, so leave it off.

### X08 — Mobile shell: i18n, RTL, theme, fonts and version gate

**Commit:** `feat(mobile): add i18n, RTL, theming, fonts and version gate` · **Depends on:** D1 · **Owner:** mobile-engineer

Scope ([04](04-mobile.md)): the i18n provider with the shared catalogue; `locale.ts`; `direction.ts` (`forceRTL`, `reloadAppAsync()`); `LocaleProvider`; fonts through the `expo-font` plugin; `ThemeProvider`, `useTheme`, `createColorTheme`; `query.ts` and `OfflineBanner`; `api.ts`; `VersionGate`; the `ErrorBoundary` export; `app/(dev)/intl-check.tsx`; `intl-polyfills.ts` only for gaps found; Jest transform list for the binding; the offline-cache rules ([04 §10](04-mobile.md#10-offline-data)) in the `react-native-screen` skill.

Acceptance:

- Jest: `ar` is chosen when the device is neither `ar` nor `en`; a direction mismatch calls `forceRTL` and `reloadAppAsync` (mocked); the version gate blocks below the minimum (fake fetch); the offline banner appears when NetInfo reports offline; `ErrorBoundary` renders the translated fallback; the provider renders a real Arabic plural from the catalogue.
- Recorded emulator check: the intl-check screen shows the Arabic plurals for 0, 1, 2, 3, 11 and 100, Arabic-Indic digits with `numberingSystem: 'arab'`, times in Riyadh and Berlin, RTL and LTR, light and dark, the largest font size.
- `grep -n "src/locales" .claude/skills/react-native-screen/SKILL.md` finds nothing.

### X09 — Mobile UI kit v1

**Commit:** `feat(mobile): add design-system UI kit v1` · **Depends on:** - · **Owner:** mobile-engineer, using Figma

Scope: `src/components/ui`: Text (11 presets per locale, `textAlign`, `writingDirection`), Button, IconButton, Icon (lucide-react-native and react-native-svg, RTL mirroring), TextField (LTR mode for phone and code), Checkbox, Radio, Switch, Badge, Avatar, Alert, Dialog (Modal), Toast (announced), EmptyState, ErrorState, Skeleton, Screen (safe area, keyboard); motion through Reanimated with the motion tokens; the dev-only `(dev)/kit` screen.

Acceptance:

- RNTL tests: `accessibilityRole`, label and state on every touchable; a hit-area helper proves at least 44 pt from style size plus `hitSlop`; `allowFontScaling` is never false; no `numberOfLines` on body text; only directional icons mirror in RTL; with reduced motion the end state applies.
- Lint finds no hex values and no `left`/`right` style keys.
- Recorded: VoiceOver and TalkBack spot checks in `ar` and `en`; screenshots at 375 pt and on a large device.

### X10 — Android emulator smoke test

**Commit:** `ci(mobile): add Android emulator smoke test for Hermes and RTL` · **Depends on:** - · **Owner:** devops-engineer and mobile-engineer

Scope: `.github/workflows/mobile-device.yml`, nightly and on dispatch, not a required check: `npx expo prebuild -p android` with `EXPO_PUBLIC_E2E=1`, `./gradlew assembleRelease`, `reactivecircus/android-emulator-runner` v2.38.0, Maestro (newest release past one day) with `.maestro/smoke-intl-rtl.yaml` in `ar` and `en`; B05 adds `.maestro/offline.yaml` with `toggleAirplaneMode`.

Acceptance:

- A dispatched run passes: Maestro sees the Arabic plural texts for 0, 1, 2, 3, 11 and 100, Arabic-Indic digits, RTL layout markers in `ar` and LTR in `en`.
- The JUnit report is uploaded; `ci-ok` does not depend on the job.

## Public practice page

### P01 — Practice aggregate data model

**Commit:** `feat(practice): add practice model and public practice endpoint` (one commit with P02; the plan's header was `feat(practice): model practice aggregate, services and staff members`) · **Depends on:** - · **Owner:** architect (schema), then backend-engineer

Scope: practice-schema tables without `practice_id`, with plain foreign keys, data-class comments and per-locale `jsonb` CHECKs, in one atomic practice migration that also runs `CREATE EXTENSION IF NOT EXISTS btree_gist`:

- `practice_settings` (singleton): time zone, default and supported locales, `week_start`, `weekend_days`, `numbering_system`, `hour_cycle`, public contact, booking parameters with range CHECKs (BR-02, BR-03, BR-04, BR-13 defaults);
- `practice_pages` (singleton): `about` and `directions` per locale, section flags, legal URLs; publication is not here but in the registry;
- `opening_hours`: weekday, opening and closing minutes, `CHECK (opens_at < closes_at)`, `EXCLUDE USING gist (weekday WITH =, int4range(opens_at, closes_at) WITH &&)`;
- `special_days`: unique `date`; closed or valid hours;
- `practice_themes` (singleton): preset enum, `custom_color` and `scale text[]` with the CHECKs of [05 §3.2](05-errors-i18n-tokens.md#32-custom-brand-colour-br-23-m01), `adjusted`, `initials` (at most 2 characters);
- `services`: names per locale, duration CHECK 5–480, `is_bookable_online`, `allowed_insurance_types`, `active`, `sort_order`;
- `staff_members`: profile (title, names, position, `is_provider`, specialty per locale, languages, `hidden_at`); the membership link arrives in A01;
- `staff_consents`: `type` (`PHOTO`, `PUBLIC_PROFILE`), `text_version`, `given_at`, `withdrawn_at`; partial unique `(staff_member_id, type) WHERE withdrawn_at IS NULL`.

Platform schema: `practices.name` (per-locale `jsonb`, public) and `practices.published_at`, with `GRANT UPDATE (name, published_at, updated_at) ON practices TO platform_app` as the only update right of the API on the registry. `medibooker-db provision` gains `--time-zone` and `--default-locale` and writes them into `practice_settings`; the migration inserts the static singleton defaults. The seed fills every practice table in both practice databases. A unit-project architecture test fails when the practice schema declares a `practiceId` field. `medibooker-domain` skill: `StaffMember`, `StaffConsent`, `Membership` (planned); market, name, slug and publication in the platform registry instead of `PracticeSettings.country`, `PracticePage.slug` and `PracticePage.published`.

Acceptance:

- Integration, in a practice database: an overlapping opening interval is rejected by `EXCLUDE`; an invalid hex, a 10-item or `#000;}` scale, a duration of 4 and a non-object locale text are rejected by CHECK; a duplicate special day is rejected; a second `practice_settings` row is rejected; a second active consent of one type is rejected; deleting a service referenced elsewhere is restricted.
- `provision` of a new practice succeeds on a cluster where `btree_gist` was never installed, as the practice owner without superuser rights.
- The architecture test fails for a fixture model with a `practiceId` field.
- Running the seed twice changes nothing; both drift specs are clean; no new endpoints.

### P02 — Public practice endpoints

**Commit:** `feat(practice): add practice model and public practice endpoint` (one commit with P01; the plan's header was `feat(practice): add public practice endpoints with open-now status`) · **Depends on:** - · **Owner:** backend-engineer; security-reviewer reviews the `@Public()` endpoints

Deferred in lean mode (2026-11-05):

- `GET /api/v1/public/practices` (the cursor list with `CursorQueryDto` and `CursorPage`) → P03, whose sitemap is its consumer.
- The route cache (`PUBLIC_ROUTE_CACHE_MS`), the 100-practice crawl test, the two-instance test and `CLOCK_FIXED_AT` → later, when a measurement or the web e2e needs them.
- The reserved-slug list and its web-route test → F06; OpenAPI and client regeneration → X02 and X03; problem+json → X01.

As built: the route sets its limit of 60 requests per minute on the `default` throttler with `@Throttle` instead of a named `public` one, which keeps the plain `Retry-After` header and needs no `RATE_LIMIT_PUBLIC_PER_MINUTE`. Times in the response are wall-clock strings such as `09:00`. `staff_members.position` is text per locale like `specialty`. `weekend_days` has no column default, because Prisma 7.10.1 reports a `SMALLINT[]` default as drift on every run; the migration writes the first value. Since a slug now routes public requests, `platform_app` may only add a slug and set its `retired_at`; it can no longer repoint or delete one.

Scope:

- `GET /api/v1/public/practices/{slug}` and `GET /api/v1/public/practices` (cursor list of published slugs, read only from the platform database, no `lastmod`; introduces `CursorQueryDto` and `CursorPage`).
- `@PracticeScoped('slug')` with retired-slug resolution and the route cache (`PUBLIC_ROUTE_CACHE_MS`, `Clock`-based); the status table decides before any practice client is leased (unknown, unpublished, provisioning and offboarded practices 404, suspended, moving and under-review ones 503); leases with purpose `public`; name and slug from the registry, page, theme, team and hours from the practice database.
- Explicit response DTOs with BR-22 and BR-24 fields only and the scale item pattern; localisation by `Accept-Language` with `Content-Language`; `openNow` and `nextChangeAt` from a pure `computeOpenNow` (Temporal, practice zone, special days of the next 60 days); `Clock` with `CLOCK_FIXED_AT`.
- Team members only with an active `PUBLIC_PROFILE` consent and not hidden; `photoUrl` null until R02.
- `Cache-Control: no-store` (no ETag); the named `public` throttler.
- Reserved-slug list including every static first segment of the web routes; the `CROSS_PRACTICE` registry starts; `tenancy/resolution.int-spec.ts` (slug cases); contract and client regenerated; `api-contract` skill catalogue rows updated.

Acceptance:

- The response key set equals an allowlist snapshot: no staff e-mail, phone or user id, no counts, no member without consent or with `hidden_at`.
- Unknown, unpublished, provisioning and deprovisioning slugs return identical 404 bodies, and the connection manager's count of open clients is unchanged after them; a suspended practice answers 503 with `Retry-After`; a retired slug returns 200 with the current `slug`.
- After unpublishing, the same instance answers 404 at once and another instance within `PUBLIC_ROUTE_CACHE_MS` (two app instances in one test, `FixedClock` steps).
- Crawling the public pages of 100 practices with `PRACTICE_CLIENTS_MAX=40` causes no 503 for a signed-in test route that runs in parallel and never evicts its client; above `PRACTICE_CLIENT_CREATIONS_PER_SECOND` the crawl gets 503 at once instead of waiting.
- `openNow` is correct at the boundaries with `FixedClock`: a Riyadh Friday, the 2026-11-19 closure, a Berlin evening across the DST change.
- `Cache-Control` is exactly `no-store`; `Content-Language` is set.
- With `TRUST_PROXY_HOPS=1`, requests from two forwarded addresses are counted separately: the 61st from one address gets 429 while the other still gets 200.
- B's services never appear in A's page; the cross-practice registry test passes.
- `parseEnv` rejects `CLOCK_FIXED_AT` under `APP_ENV=production`.
- A unit test proves every static first segment under `apps/web/src/app/[locale]` is reserved.

### P03 — Public practice page on the web

**Commit:** `feat(web): render public practice page with theme and SEO metadata` · **Depends on:** D2 · **Owner:** web-engineer (Figma PW13/PW14)

Scope:

- `[locale]/(public)/[slug]` as a server component fetched with `no-store`; `notFound()` on 404; `permanentRedirect()` for a retired slug.
- Sections: header (Practice Mark, section links, language switch, Sign in, Book appointment), hero with the open-now Badge, facts and opening hours (today from the API), special days, services, team, find us and contact (plain maps link, `rel="noopener noreferrer"`, the "no medical details by e-mail" hint), footer (legal links, "Online booking with" and the Teal logo), free-times placeholder.
- Theme through `data-brand` or `brandStyle`; first GSAP use (section reveals below the fold with ScrollTrigger, reduced motion respected).
- SEO: `generateMetadata` with hreflang, canonical and `metadataBase` from `PUBLIC_SITE_URL`; escaped JSON-LD `MedicalClinic`; `sitemap.ts` and `robots.ts` with `force-dynamic`.
- CI: `e2e-web` gains the compose databases (`pnpm db:migrate && pnpm db:seed`) and the built API with `CLOCK_FIXED_AT`; the `webkit-ar-rtl` project; the first `@visual` baselines; the `images` job checks `robots.txt` under two `APP_ENV` values.

Acceptance:

- Playwright in `ar-rtl`, `en-ltr` (390 and 1440 px) and `webkit-ar-rtl`: both seeded practices render from their own databases with the right `dir` and their own theme; no `Set-Cookie`, no third-party request, no CSP violation; axe 0.
- hreflang and canonical are correct; the JSON-LD has name, address and opening hours and escapes `<`.
- An unpublished practice → 404; a retired slug → 308 to the current URL.
- With JavaScript disabled, every section is visible; with `prefers-reduced-motion: reduce`, sections are in their end state.
- `@visual` baselines for PW13/PW14 in light, dark and Ocean exist and are approved by the ui-designer in the handoff.
- Component test: the open-now text in the practice zone with Arabic-Indic digits.
- The same web image serves `robots.txt` with the run-time `PUBLIC_SITE_URL` under `APP_ENV=local` and `APP_ENV=staging`.
- The page at 390 px has no horizontal overflow with long synthetic Arabic values.

As built (one commit with X04, X06 and X07, decision D2: not cached): all sections of the page from the API, with `today` added to the DTO so the web reads no clock; the theme through `brandStyle` for presets and custom scales; section reveals with GSAP and ScrollTrigger; metadata with hreflang and canonical, escaped JSON-LD, `robots.ts`; links to https only; a slug that cannot be one never reaches the API. The end-to-end tests run against a stub of the API, in both directions, and also prove that the web passes the visitor's address on; the smoke test of the control menu proves the whole way to a practice's database and that the proxy replaces a forged address (RT-03), in the CI job `images`. A page that cannot reach the API is marked `noindex`; `robots.ts` keeps search engines out of `/api/`, the portal and the dashboard follow with A05. Left out until they have something to link to or show: Sign in (A05), the reception card (M03, D14). In its own commit: `sitemap.ts` with `GET /public/practices`, which `PublicPracticeService` answers from `PublishedPractices` in the tenancy layer (active, published, in a served market; a suspended practice is not listed while it answers 503), with `CursorQueryDto` and `CursorPage` in `common/http/cursor-page.ts`. The sitemap names every practice in every language of the site, because the registry does not know a practice's languages. Its walk over the API runs on the visitor's limit of 60 requests per minute, so `loadPublishedSlugs` stops at 50 pages, 5,000 practices, without saying so. Before that number the sitemap needs a short in-process memo with the last good list (not `use cache`, where `headers()` throws), a log line at the cap, and several files; `generateSitemaps` runs at build time, without the environment and without `headers()`, so it cannot reuse this client setup. Moved: the `webkit-ar-rtl` project and the `@visual` baselines, until the ui-designer reviews them; the logo as an image. Free times stay a placeholder until P06.

### P04 — Availability rules and DST-safe slot generation

**Commit:** `feat(scheduling): add availability rules and DST-safe slot generation` · **Depends on:** - · **Owner:** backend-engineer

Scope:

- Practice schema: `availability_rules` (provider = a staff member with `is_provider`; weekday; start and end minutes with CHECK; `slot_minutes` 5–240; `valid_from`/`valid_to`), `availability_rule_services`, `availability_exceptions` (`starts_at < ends_at`, reason enum without health values), `slots` (provider, `starts_at`, `ends_at`, status `OPEN`/`BOOKED`/`BLOCKED`, `rule_id`; unique `(provider_id, starts_at)`; `EXCLUDE USING gist (provider_id WITH =, tstzrange(starts_at, ends_at) WITH &&)`; `CHECK (ends_at > starts_at)`; partial index `(starts_at) WHERE status = 'OPEN'` declared in the schema).
- Pure `generateSlots()` with Temporal: skips nonexistent local times, uses the earlier instant for ambiguous ones, skips weekend days, closed special days and exceptions. `SlotGenerationService` (`createMany` with `skipDuplicates`; removes only `OPEN` slots no longer backed by a rule).
- CLI `slots:generate`; a nightly `@nestjs/schedule` job that runs per practice through `forEachPractice`; `practice_job_runs (job, practice_id, period)` in the platform schema and `PracticeJobRuns.claim()`, so each practice is visited by one instance per night before any client is leased ([02 §5](02-api.md#5-data-layer-and-tenancy)).
- `DomainEvents` (`emitAfterCommit`, listeners awaited before the lease is released) and `slots.changed` after commit; lint restriction on `@nestjs/event-emitter`.
- `docs/adr/0014-time-handling.md`: Temporal, practice zones, elapsed durations for BR-03, BR-04 and BR-13, nonexistent and ambiguous times. `medibooker-domain` skill: BR-04's deadline counts elapsed hours.

Acceptance:

- Unit tests with 100 % coverage of the rules file pass the BR-15 fixtures of [06 §3](06-testing.md#br-15-fixtures).
- Integration: a second run, also concurrent, creates 0 rows; an overlapping insert violates `EXCLUDE`; `BOOKED` and `BLOCKED` slots survive a rule change; the event fires after commit and never on rollback; with two app instances, the `practice_job_runs` claim makes the second run for the same practice and night a no-op that leases no client; the nightly job generates for A and B with each practice's own zone and weekend, and a failure in B does not stop A.
- Test names cite BR-06, BR-07 and BR-15.

As built (one commit with P05): the schema, `generateSlots`, `dayRange` and `bookableWindow` in `slots.rules.ts`, `SlotGenerationService`, the nightly `SlotGenerationJob` and ADR 0014. The job also runs at every start of the API, for a night an instance was down, and `pnpm slots:generate` (`src/cli/generate-slots.ts`) runs it by hand; the menu's seed entry calls it, because the seed never reads the clock and writes no free times itself. The seed has rules, an absence and one fixed `BLOCKED` slot per practice, so tests have real ids. A database seeded before this commit has no rules: menu entry `reset-db`, then `seed`.

Deferred in lean mode: `DomainEvents` and `slots.changed` (no consumer before realtime; M04's admin changes and R03 are the first), `practice_job_runs` and `PracticeJobRuns.claim()` (a second instance only repeats idempotent work; before OPS01 runs more than one).

### P05 — Public free-times endpoints

**Commit:** `feat(scheduling): expose public free times per practice` · **Depends on:** - · **Owner:** backend-engineer; security-reviewer reviews

Scope: `GET /api/v1/public/practices/{slug}/availability?serviceId&providerId&from&to` (practice-local dates, at most 42 days, `hasFreeTimes` per day) and `GET /api/v1/public/practices/{slug}/slots?serviceId&providerId&date` (free start times). `providerId` only for doctors with a public profile, otherwise grouped as any provider; BR-03 through the `Clock`; BR-08; never counts or booked times; `@PublicCache(30)`; the `public` throttler; contract regenerated; `api-contract` catalogue updated.

Acceptance:

- With `FixedClock`, a slot at now + 119 min is absent and at now + 120 min present; slots beyond the horizon are absent; booked and blocked slots are absent; a fully booked day has `hasFreeTimes: false`.
- An unconsented `providerId`, an unknown service and a service id of another practice each → 404; a range over 42 days → 400 with a field error on `to`.
- The `Africa/Cairo` day range of 2027-04-30 is [2027-04-29T22:00Z, 2027-04-30T21:00Z).
- 429 after the limit; `Cache-Control` is exactly `public, max-age=30`; responses match the OpenAPI schemas.

As built (one commit with P04): the routes are `GET /api/v1/public/practices/{slug}/availability` and `…/slots`, `getPublicAvailability` and `getPublicFreeTimes`; since B07 `GET /api/v1/practices/{practiceId}/availability` and `…/free-times`, `getAvailability` and `getFreeTimes`, for a signed-in account with a confirmed address and kept by no cache. `from` and `to` are optional: today and the 42nd day. A free time is only `{ startsAt }`, and several providers with the same start give one time. The first version also named a slot id; its security review showed that comparing two answers by it reveals the times and absences of a provider without a public profile, and that a withdrawal would not have taken effect (BR-24). So the booking of B02 takes `serviceId`, `startsAt` and optionally `providerId`, and picks the slot in its transaction, unlike the `slotId` of the sample in the `nestjs-feature` skill. `@PublicCache` and the limit of 60 requests per minute per route and address follow P02's way with `@Throttle`; since B07 the answers are `no-store`. The smoke test of the control menu checks that the demo practice has free times, the whole way from the rules through the job to the route, since B07 signed in, and that the route refuses a visitor without a sign-in.

### P06 — Free times on the public page

**Commit:** `feat(web): show free times on the practice page` · **Depends on:** - · **Owner:** web-engineer (PW13/PW14 free-times section)

Scope: service select, Doctor Options with initials and "Any doctor", week strip from `weekStart` and `weekendDays` (weekend and closed days disabled), morning and afternoon Time Slots; generated hooks polling every 45 s with `cache: 'no-cache'`; roving tabindex with arrow keys in reading direction; GSAP transitions of the time chips (reduced motion respected); choosing a time links to `/[locale]/sign-in#next=…` through `safeReturnPath`, with `serviceId` and `slotId` only; a sign-in placeholder; `e2e/support/fixtures.ts` with `createPractice`, which provisions a practice database for the test through `@medibooker/db-migrate/testing` (`provisionPractice`, `seedPracticeFixture`, `dropPractice`; no raw SQL in the web tests) with the values of the root `.env` ([06 §3](06-testing.md#3-determinism)); `@medibooker/db-migrate` as a devDependency of the web, and `allowImportingTsExtensions` in the e2e tsconfig.

Acceptance:

- Component tests: loading, empty, error with retry, and arrow-key order in RTL and LTR.
- Playwright through `pnpm turbo run test:e2e` in `ar` and `en`: keyboard-only selection works; the hand-off URL carries the IDs only in the fragment; digits follow `numberingSystem`; axe 0; a slot made unavailable through the fixture in the test's own practice disappears after `page.clock.fastForward('00:46')`.
- `pnpm --filter @medibooker/web typecheck` covers `e2e/**`.
- After the suite, `psql -lqt` on the e2e database lists no `practice_…` database and `SELECT rolname FROM pg_roles WHERE rolname LIKE 'practice_%'` lists no role created by a fixture (teardown works).
- `safeReturnPath` unit tests reject `//evil.example`, `/\evil.example`, `/%2F%2Fevil.example`, `https://evil.example` and `javascript:alert(1)`.

As built (one commit with P04 and P05): `free-times-picker.tsx` is a client island with its own query client and only its own texts. It reads the next 42 days, so the strip shows six weeks; later weeks come with booking. The hand-off carries only the practice page in the fragment: a second review pointed out that a URL stays in the browser's history, where a service and a doctor say something about someone on a shared computer (health-data-security §1, §8). The placeholder needs no more, so A05 adds what it needs. Service select from the shadcn CLI, adapted to the tokens. The sign-in placeholder is `[locale]/(public)/sign-in`, marked `noindex`; M01's reserved slugs must name `sign-in`. Without JavaScript the frame and the phone remain. Moved: `createPractice` and provisioned practices in the web tests, until a test must change data on the real path (booking). The tests run against the API stub, through a route in the test fixture that does what the proxy does; the smoke test proves the real way up to the free times.

## Accounts

### A01 — Accounts, sessions, memberships and audit

**Commit:** `feat(auth): add accounts, sessions, memberships and audit log` · **Depends on:** - · **Owner:** backend-engineer; security-reviewer (BLOCK gate)

Scope (ADR 0004, ADR 0005):

- Platform schema: `users` (`citext` e-mail; `CREATE EXTENSION IF NOT EXISTS citext`), `sessions` (hashed refresh token, family, rotation, reuse detection, `amr`), `mfa_recovery_codes`, `practice_access` (the index, with `kind`, `expires_at` and `updated_at`), `revocation_journal` (ids only).
- Practice schema: `memberships` (user id, role, status, `kind` `MEMBER` or `SUPPORT`, `expires_at` with `CHECK (kind <> 'SUPPORT' OR expires_at IS NOT NULL)`; unique user), `staff_members.membership_id`, append-only `audit_events` (revoked through `app_role()`), `integration_outbox`.
- `IntegrationRelay`: versioned idempotent upserts into `practice_access`; events name no practice, the relay takes it from its `runInPractice` context; revocation events (here: a membership removed) also go into `revocation_journal`. It runs through `forEachPractice` every `WORK_POLL_SECONDS`, next to the write-through after commit. `PracticeAccessIndex`; `AuditService` for both logs (a platform row names at most one practice).
- argon2id (`allowBuilds`), breached-password check against a bundled list (no third-party call), asymmetric access JWT of at most 15 minutes with `iss`, `aud`, `sub`, `sid`, `amr` and a `kid` (two active keys for rotation), no role claim; login, refresh, logout. Web: `HttpOnly; Secure; SameSite=Strict` cookies and a CSRF header; mobile: Bearer.
- `AuthenticationGuard` implementation (JWT and the session row on every request); `@PracticeScoped('id', { staffRoles })` with the index pre-filter, the status table and the authoritative check of an `ACTIVE`, unexpired membership in the practice database (an expired support row counts as absent); `RequestContext.actor`; `@CurrentUser()`. The patient mode follows in B01, family links in FA01.
- `SUPPORT_ACCESS_ENABLED` (default `false`) and `SUPPORT_ACCESS_MAX_HOURS` (ADR 0005 §9.4); support invitations arrive in A04.
- Auth throttles; `GET /me`, `PATCH /me`, `GET /me/practices` (index rows with the registry's name and slug); `AUTHZ_MATRIX` and `expectAuthMatrix`; OpenAPI security schemes; the architecture test that only the allowlisted platform tables carry a `health` field (ADR 0005 §1.1).
- `health-data-security` skill: §3 token claims without `role`; "a practice admin disables a membership, effective on the next request; revoking all sessions is an account-level action of the user"; §4 the role comes from the active membership in the resolved practice (`@PracticeScoped('id', { staffRoles })`), never from the token; §9 rooms per practice. `nestjs-feature` skill: rule 2 with `@PracticeScoped` instead of `@Roles`.

Acceptance:

- The auth matrix (401, 403, 404, 200) passes for `/me`, `/me/practices` and a staff probe route; the cross-practice test returns 404, and no client for B is opened for a caller without a B index row.
- Disabling a membership in B's database makes the next request with a still-valid access token return 404, also while the index row is still active (relay stopped in the test); the removal is in `revocation_journal`.
- A new membership is usable on the next request through the write-through; with the write-through forced to fail, the relay applies it on its next run; a replayed older event does not overwrite a newer index row; an event read from A's outbox only ever changes A's index rows.
- A support membership inserted by the test is answered with 404 one second after its `expires_at` (`FixedClock`), also while its index row is still active.
- Reusing a rotated refresh token revokes the whole family; a missing CSRF header on an unsafe cookie request returns 403; login errors are generic.
- The app roles cannot `UPDATE` or `DELETE` audit rows in either database; `/me/practices` returns only the caller's rows.
- The architecture test fails for a fixture `health` field in a platform table outside the allowlist.
- Log capture finds no tokens, personal data or user id next to a practice id from the index; security-reviewer verdict APPROVE.
- The outdated rules are gone; this finds nothing:

  ```sh
  grep -nE '`sub`, `role`|@Roles\(' .claude/skills/health-data-security/SKILL.md .claude/skills/nestjs-feature/SKILL.md
  ```

As built (one commit with the account e-mails of A02 and with A03, the lean order of 2026-11-05): the accounts and sessions a patient needs to sign up and sign in. No membership can exist before something creates one, so these move, each with its acceptance checks:

- Memberships, `practice_access`, `integration_outbox`, `IntegrationRelay`, `revocation_journal`, `@PracticeScoped('id')`, `GET /me/practices` and the practice's `audit_events` → B01 for patients, A04 for staff, whichever comes first. `expectAuthMatrix` grows with them; until then `test/e2e/authz-matrix.e2e-spec.ts` proves the 401 of every protected operation and the integration spec the answers of an account.
- `mfa_recovery_codes`, the `amr` of a second factor, support access and its settings → A04.
- The architecture test on `health` fields in platform tables → with the first platform table that holds one; the new tables hold none.

In this commit: `users`, `sessions` (one row per refresh token, with its family), `account_tokens`, `account_consents` and `account_notifications` in the platform database; `node:crypto` argon2id instead of a native package; EdDSA access tokens through `jose`, from a 32-byte seed in the secret store; `AUTH_SIGNING_KEY_REFS` and `AUTH_SECRET_REF`, which staging and production refuse as `dev:` references; a refresh answered 401 without revoking anything within ten seconds of its rotation, so two tabs of one person do not sign each other out, and with a revoked family after that; `SessionAuthenticator` behind the `Authenticator` port, so `common/security` knows no module. The CSRF token is an HMAC of the session id and needs no storage. The list of known passwords is bundled as code (2,311 entries of at least ten characters from SecLists, MIT) and no call leaves the API: as a data file it never reached the image, which only the smoke test noticed.

What the BLOCK of the security review changed: a reset confirms the address, because its link reached the mailbox. A sign-in does not need a confirmed address: the review asked for that, and the user decided on 2026-11-06 against it for a sign-up without a break, so signing up and then signing in tells whether an address has an account (RT-89, ADR 0004 §8). An attempt is counted before its password is checked, under a lock of the row, because guesses at the same moment all passed the wait on one count. Also fixed: a sign-in does not start after a reset took its password; at most three links of a kind an hour to one account while one of them works, also for requests at the same moment; a reset ends the other reset links; new addresses are ASCII, because the column's `lower()` turns look-alikes into another person's address; SMTP in staging and production is encrypted with the certificate checked; a logout without a cookie clears none. Moved, each to the item named: A04 refresh and revocation under a lock of the user's row, a count that decays, a family lifetime and a "password changed" e-mail; A05 the mailbox proof at confirmation and a notice for a known address, the privacy-notice version from configuration, the cookie prefix; M01 `verify-email` and `reset-password` as reserved slugs; PR01 retention of accounts that are never confirmed, sessions, tokens and outbox rows, and these tables in export and deletion; OPS01 shared throttler storage, an alert on token reuse, the writes of a known address that can be told by timing, and the data processing agreement of the mail provider.

### A02 — Notification outboxes and account e-mails

**Commit:** `feat(notifications): add outbox, SMTP adapter and account e-mails` · **Depends on:** - · **Owner:** backend-engineer; ui-designer provides the templates

Scope: `account_notifications` in the platform database (account and security e-mails) and `notifications` in the practice schema (practice messages, from E09 on); both with a unique `dedupe_key`, no rendered text, `scheduled_for` and `next_attempt_at` from the `Clock`. The notifications module exports `NotificationOutbox.enqueue(tx, …)` and `AccountNotifications.enqueue(tx, …)`, the only way to queue a message: inside the business transaction, never after commit. `OutboxProcessor.processDue(now, limit)` per database with `FOR UPDATE SKIP LOCKED` and backoff; practices with due rows are found by polling, `findPracticesWithDueWork()` every `WORK_POLL_SECONDS` (it also drives the relay), with the `job` budget; a thin `@nestjs/schedule` loop. `EmailSender` port with an SMTP adapter and an in-memory fake; the recipient's e-mail address, locale and preferences are read from the platform database at send time. Mailpit (compose profile `mail`); templates E01, E02, E09 and E10 rendered at send time with the D1 engine (RTL HTML and plain text, inline brand colours, no tracking); every link built from `PUBLIC_WEB_URL` with tokens in the fragment. `nestjs-feature` skill rule 7: messages are enqueued in the transaction; after-commit events only for realtime and best-effort reactions.

Acceptance:

- One notification per recipient and `dedupe_key`; a failing send retries with backoff and ends `FAILED` (driven by `processDue` with `FixedClock` steps).
- A committed change always has its outbox row, and a change whose transaction fails after the enqueue has none, in both databases.
- The poller finds a practice with a due row within one `WORK_POLL_SECONDS` step (`FixedClock`); a practice that is not `ACTIVE` is skipped and its rows wait; with two clients in use by signed-in requests, polling never evicts them.
- Mailpit receives an Arabic (RTL) and an English e-mail in one e2e smoke test.
- Template snapshots exist per locale; a test proves template variables never include service, doctor, note or file fields.
- Links use `PUBLIC_WEB_URL` even with a forged `Host` header; logs contain IDs and status only.
- `grep -n 'After a successful commit, emit a domain event' .claude/skills/nestjs-feature/SKILL.md` finds nothing.

As built (one commit with A01 and A03): the platform half. `account_notifications`, `AccountNotifications.enqueue`, `AccountOutbox.processDue` with a five-minute lease, retries after 1, 2, 4 and 8 minutes and `FAILED` after five attempts, a timer every `OUTBOX_POLL_SECONDS`; `EmailSender` with SMTP through `nodemailer`; templates E01 and E02 rendered at send time with `use-intl`. Without `SMTP_URL` e-mails wait and retry. An outbox row holds the id of its token and no token: the raw token is an HMAC of that id, so the database holds neither the token nor anything to send it with, and a link that is over by the time it could go out is not sent. Mailpit is part of both stacks and not a profile of its own: the menu must show a sign-up working, so its smoke test signs up in Arabic and English and finds both e-mails in Mailpit. The renderer takes a template, a locale, an address and a token, so no service, doctor, note or file can reach it. Moved: the `notifications` table, `NotificationOutbox`, the poller over practices and its checks → E09 and N01; E09 → A04; E10 → A04. The D1 engine stays open for the practice messages.

A real mail server (`dc6bd58`, the user's request of 2026-11-06): both stacks take `SMTP_URL`, `MAIL_FROM` and `MAIL_ALLOWED_RECIPIENTS` from their environment file, with Mailpit as the default, and the menu writes them (`mail-setup`, `mail-test`, `mail-off`). Everything but a local catcher needs TLS in every environment, and from a machine of the team a real server reaches only the listed addresses. The transport gives up on a server that stays silent: 10 seconds to connect and to greet, 30 while talking. The smoke test leaves out its test sign-ups then. The provider stays a decision of D10 (RT-91).

### A03 — Patient sign-up, e-mail verification and reset

**Commit:** `feat(auth): add patient sign-up, e-mail verification and reset` · **Depends on:** - · **Owner:** backend-engineer; security-reviewer reviews

Scope: `POST /auth/register` creates the account only, in the platform database; the practice a patient came from stays in the client flow (the fragment), and the patient profile is created in that practice in B01 (D16). `/auth/verify-email`, `/auth/password/forgot`, `/auth/password/reset` (tokens in the body, `account_tokens`); the verification and reset e-mails are queued with `AccountNotifications.enqueue(tx, …)` in the transaction that creates the account or the token; `consents` with the platform's privacy-notice version; single-use hashed tokens valid 30 minutes; enumeration-safe responses; throttles; BR-09 prerequisites.

Acceptance:

- Known and unknown e-mail addresses get identical status codes and bodies; reused or expired tokens are rejected; register and reset are rate-limited.
- A registration whose transaction fails after the enqueue leaves neither an account nor a queued e-mail; a committed one always has its verification e-mail row.
- Registering writes no row in any practice database (integration check of both practice databases).
- BR-09 tests pass; `POST /auth/password/forgot` with a forged `Host` header produces a link on `PUBLIC_WEB_URL`.
- An integration test covers sign-up → verification → reset with the in-memory `EmailSender`.

As built (one commit with A01 and A02): `POST /auth/verify-email/resend` joins the routes, because a link that is over needs a way to a new one. The forged `Host` is tested on the way that creates a link, for a known account. `account_consents` holds the privacy-notice version. "Writes no row in any practice database" moves to B01, the first item with a practice table for a patient; `AuthModule` imports the platform database only. The e-mail links lead nowhere until A05 builds their pages (`/[locale]/verify-email`, `/[locale]/reset-password`).

### A04 — Staff invitations, TOTP MFA, sessions and practice creation

**Commit:** `feat(auth): add staff invitations, TOTP MFA and session control` · **Depends on:** - · **Owner:** backend-engineer; security-reviewer reviews

Scope:

- Staff invitations in the practice database (E09; hashed, single-use, 7 days; link `…#practice=<id>&token=<token>`; `POST /practices/{practiceId}/staff-invitations/accept` with the token in the body) through `@PracticeScoped('id', { invitation: 'staff' })`: a verified account whose e-mail matches, one uniform 404 for every failure, the named throttler `invitation` ([02 §5](02-api.md#5-data-layer-and-tenancy)); the X02 architecture test gains the rule that this mode appears only on `-invitations/accept` routes. Acceptance creates the membership and its index event in one practice transaction.
- Support access (ADR 0005 §9.4), active only with `SUPPORT_ACCESS_ENABLED` (D8, question 4): an admin invites a support user with a reason, a role (default `STAFF`) and an expiry of at most `SUPPORT_ACCESS_MAX_HOURS`; acceptance creates a membership with `kind = SUPPORT` and `expires_at`; both steps are audited and flagged in the practice's audit log.
- TOTP mandatory for every staff membership, with hashed recovery codes (platform); session list and `POST /auth/sessions/revoke-all` (E10 token in the body); audit events for sign-in, MFA and role changes in the right log.
- Operator commands in `src/cli.ts`: `practice:create --slug --name-ar --name-en --market --time-zone --default-locale [--cluster]` (registry row through the column grant `INSERT (id, market, name)` that this item's platform migration adds, so the status defaults to `PROVISIONING` and no routing is set; the slug; a platform audit event with the operator principal from the task's cloud identity, locally `local:<OS user>`, never a command-line flag; prints the `medibooker-db provision` command) and `practice:invite-admin <practiceId> --email`.

From the security review of A01 to A03: lock the user's row in refresh and in revoking a family, so that no session outlives a reset; let the failure count decay, because one guess an hour keeps an account waiting; give a family an absolute lifetime; send a "password changed" e-mail (BR-21). Read a token from the fragment once and `replaceState` it away, because invitation tokens live 7 days in a browser's history (the review of A05). Lock the user's row at the start of `consumeToken`, so that a confirmation or a reset and a deletion take their locks in one order (the review of the profile).

Acceptance:

- No staff route answers without a completed MFA sign-in (`MFA_REQUIRED`), also when the index does not show the membership yet; recovery codes are single-use; revoke-all invalidates every refresh token; audit rows are written; the role matrix passes.
- An unknown practice, an unknown, expired or used token and an e-mail mismatch give identical 404 bodies on `…/staff-invitations/accept`, and no practice client is opened before the registry check passes; the throttler answers 429 after its limit.
- With `SUPPORT_ACCESS_ENABLED=true`, a support invitation without a reason or with a longer expiry is rejected and an accepted one answers 404 one second after `expires_at` (`FixedClock`); with the flag off, support invitations are refused.
- `practice:create` rejects a market outside `MARKETS` and a reserved or taken slug (also a retired one of another practice); the row it inserts has status `PROVISIONING` and no routing, and `platform_app` cannot set either.
- The architecture test fails for a fixture route with the `invitation` mode outside `-invitations/accept`.
- An integration test runs the chain `practice:create` → `provisionPractice()` → `practice:invite-admin` → accept → staff sign-in with TOTP → a staff route of the new practice.

As built (`d1aeeee`), cut to what the dashboard needs, the user's choice of 2026-11-10: with one installation per practice (ADR 0016) the operator, not a platform, starts a practice, so its first admin comes from a command and not from an invitation.

- **Roles:** `memberships` in the practice database (`user_id` unique, role `STAFF` for the reception, `DOCTOR` or `ADMIN`, status `ACTIVE` or `DISABLED`); a change writes its `STAFF` index event through the outbox in the same transaction, and the write-through or the relay applies it. `@PracticeScoped('id', { staff: [...] })` asks in this order: a second factor in the session's `amr` (403 `MFA_REQUIRED`, whatever the index says), a `STAFF` index row (404 without one, 403 with only another capacity), the status table, then an `ACTIVE` membership in the practice database (404 without, so a stale index row does not count) with a role the route names (403 otherwise). `GET /practices/{practiceId}/me/membership` answers the role.
- **The operator's command:** `node dist/cli/staff-role.js <e-mail> [ADMIN|DOCTOR|STAFF|NONE]`, the menu entry "Konto zum Admin der Praxis machen". It gives an existing account with a confirmed address its role in the practice of `PRACTICE_SLUG`; `NONE` disables the membership, effective on the next request. The practice's audit log records it as `operator:local:<user that runs it>`, which is `node` when the menu runs it in the API container. The answer is one JSON line without the address, with `mfaEnabled`: true means an app was set up before the grant, so the operator asks the person whether it was them (RT-96).
- **Second factor:** `POST /me/mfa/totp` starts, only for an account with an active `STAFF` index row (FORBIDDEN otherwise), with a new secret (160 bits, encrypted with the platform's field keys and bound to its row) and its otpauth URI in the practice's name; `POST /me/mfa/totp/confirm` puts it in force with a first code, answers ten recovery codes once (stored as HMACs with the auth secret, bound to the account) and replaces the session like a refresh, in the same family, with `amr` `pwd` and `otp`; every other session of the account ends. The new tokens go into cookies when the request came with cookies, and into the answer only for a Bearer client, so a script that can send the CSRF header never reads a refresh token. At sign-in an account with a factor sends the code, or a recovery code, with the password in the same request: without it `MFA_CODE_REQUIRED` (401) and no session, a wrong or used code `MFA_CODE_INVALID` (400). There is no challenge token to steal or keep. Every request counts as a failed sign-in until one succeeds, and wrong codes also count on their own (`mfa_failed_count`, `mfa_locked_until`) with the same wait, 1, 2, 4 … up to 60 minutes after the fifth: a new password clears the failed sign-ins but not the wrong codes, so whoever reads the mailbox gets no new tries (the major finding of the security review). A code counts once (`totp_last_step`), one step of 30 seconds before or after is accepted, and digits typed on an Arabic keyboard count as digits. RFC 6238 is `node:crypto` only; the QR code is drawn by the web from `uqr`'s matrix as SVG, dark on light in both schemes.
- **Web:** the sign-in page asks for the code as a second step (W4) with a way to a recovery code; `/{locale}/dashboard` sets up the app with the QR code and the key, shows the recovery codes once, and then the role; an account outside the team reads that it has no access.
- **Moved:** staff invitations (E09), the team and an admin's reset of a lost factor → M03; the dashboard's idle logout and two tabs in two practices → M05; support access, `practice:create`, the session list and `revoke-all` (E10), a decaying failure count, a family's absolute lifetime and the "password changed" e-mail → later, before the first real practice; the 12-character minimum for staff passwords → M03, whose invitation sets one; re-issuing the recovery codes after a rotation of the auth secret, which voids them, and the host's user in the operator's audit row → OPS01. A slug route takes no access rule: `@PracticeScoped('slug', …)` with one throws at start. RT-96 holds what stays open meanwhile.

As built, part 2a (`70b7b21`), the user's order of 2026-11-12: `medibooker-db practice create --slug <slug> --name-ar <name> --name-en <name> --market <CC> [--cluster <id>] [--time-zone <IANA>] [--default-locale <locale>]` creates the practice of a new installation in one command. It runs in `medibooker-db` as `platform_owner` and with the provisioner, not in the API with a column grant as planned above: one installation has one practice (ADR 0016), and the operator runs the database tool anyway.

- **What it does:** under its own advisory lock (a second run at the same time ends with `RUNNER_BUSY`) it picks a new practice or the one an earlier run reserved, makes sure both secrets of the practice resolve, reserves the registry row (`PROVISIONING`), the address name and the names in one platform transaction (`reservePractice`, which checks status and market again under the row's lock), then provisions exactly as `provision` does, whose lines it passes on (the time zone and the language into the practice's settings), and leaves the page unpublished: M01 publishes it. One pair of audit rows `medibooker-db.practice.create` without a practice covers the whole run, a refusal included; `provision`'s own rows name the practice. The last line names the practice and its address name.
- **Address names and names:** lowercase letters, digits and inner hyphens, 3 to 40 characters, and none of the reserved words of `RESERVED_SLUGS` (the routes of the web, the API's and those the roadmap brings, the words of health-data-security §11c, and the product's name; a test holds every first path segment of the web in it): otherwise `SLUG_NOT_ALLOWED`. A name another practice has or had stays with it (`SLUG_TAKEN`). Names have 2 to 120 characters, two of them letters or digits, and none of the C0 or C1 controls, the line and paragraph separators or the bidi embeddings, overrides and isolates (`INVALID_ARGUMENTS`); the account e-mails isolate the practice's name in their footer.
- **Reruns:** after a crash a rerun finds the reserved practice by its address name and completes it under its id; a reserved practice of another market is `PRACTICE_MARKET_MISMATCH`. After a success a rerun is `PRACTICE_EXISTS` and changes nothing, also with other names: renaming is M01's.
- **Control menu:** its new last entry "Praxis anlegen" asks for the address name, both names, the market, the time zone and the language, runs the command (development: the `migrate` service; production: the new service `practice` of the profile `operator`, the only one there with the provisioner role) and offers to write `PRACTICE_SLUG` into the stack's environment file. The development stack now reads `PRACTICE_SLUG` from `.env` too, by default the demo practice. `practice:invite-admin` is not needed: the first admin comes from "Konto zum Admin der Praxis machen" (ADR 0016).
- **Tests:** unit (address names against the web's routes, names, the command line, the menu's commands, answers of a direct call and refusals, the environment file, the isolated name of an e-mail), integration (a new practice with its row, address name, names, settings, audit rows and output; a rerun and its audit rows; reserved, malformed and retired address names; bad names; completing a reserved practice; a reserved practice of another market; two runs at the same moment; no secret store).

From the security review (approved with fixes, no blocker or major), all fixed: two runs of one address name could both provision one practice, or the second provision an ACTIVE one anew and overwrite its settings, so the command now runs under its own advisory lock and the reservation checks status and market again under the row's lock; the audit rows described only the reservation, so one pair now covers the whole run, refusals included; the registry row was written before the secrets were known to resolve, which now comes first; the reserved words lacked `login` and others of §11c and the routes the roadmap adds, and nothing held them in step with the web; names let C1 controls and bidi overrides through, which an e-mail would have shown unisolated; `writePracticeSlug` judges the value itself; the `practice` service names its own command and is never pulled. Open: the audit rows of a menu run name `local:node`, the container's user, not the person (RT-96, OPS01); M01 moves `RESERVED_SLUGS` where the API can read it for a slug its admin changes; OPS01's secret store must not give two `ensure()` calls at once two secrets.

As built, part 2b (`74c0602`): what the review of A01 to A03 left, and the security e-mails of ADR 0004 §8. Support access moves to M03, whose invitations it needs.

- **Failed sign-ins:** a browser that presents a device key the account knows counts its own failures (`known_devices.failed_count`, `failed_at`, `locked_until`), so a stranger's guesses never make the owner's browser wait and its own mistakes hold no one else (OWASP device cookies). Every other client counts on the account: five free, then 1, 2, 4 … 60 minutes, and one failure stops counting for every hour since the last (`decayedFailures`, `users.failed_login_at`), so one guess an hour never makes it wait, and a stranger who guesses whenever a wait ends gets about 24 a day. After 100 failures of such clients since the last success (`users.failed_since_success`, NIST SP 800-63B §5.2.2) only a new password lets them in again; the owner's known browser still does, and its success gives a stranger no new guesses. Every count is taken under the lock of the account's row.
- **A sign-in ends 90 days after it began:** every token carries its family's start (`sessions.family_started_at`, backfilled from the first token) and expires with it at the latest (`tokenExpiryOf`); a refresh past that end is refused (`FAMILY_MAX_DAYS`).
- **New sign-in (E10):** a browser keeps a random device key in `__Secure-mb_device` (HttpOnly, Secure, SameSite=Strict, only for `/api/v1/auth`, 400 days); the platform keeps only an HMAC of it with the auth secret, together with the account (`known_devices`), so one browser of two accounts gives two unrelated rows, and a copy of the database with a cookie of a shared computer tells nothing. Every sign-in from a browser the account does not know, or from the app, queues E10 in its transaction, with the session's coarse device (`deviceOf`: browser or app and system, for example "Firefox · Android"; no version, no address), which the e-mail calls the device's own claim, and the time in the practice's zone, digits and hours; a zone or digits no formatter takes fall back to UTC. Not for the account's very first sign-in (`users.first_signed_in_at`, from the sessions before), and not to an address nobody confirmed, which may belong to someone else. The app sends no cookie and gets E10 until A06 gives it a device key.
- **"This was not me":** E10, the new "password changed" e-mail (E11, BR-21, after a reset) and "an authenticator app was set up" (E12, BR-21, when a second factor comes into force) carry a `SECURE_ACCOUNT` link, valid for a week. `POST /auth/sessions/revoke-all` with its token ends every session, replaces the password by an unusable one, forgets the account's browsers and sends a link to choose a new password; the second factor stays (an older link with the mailbox must not take away the owner's; an intruder's is removed by an admin or the operator, RT-96). The page `/{locale}/secure-account` reads the token once and takes it out of the address bar and the history, and afterwards leads to "forgot password", as the old one works nowhere.
- **The own sign-ins:** `GET /me/sessions` lists the families that still work, newest first, with the device, the sign-in, the last refresh, the current one and the second factor; `DELETE /me/sessions/{sessionId}` ends one (NOT_FOUND for one that is not the account's) and `POST /me/sessions/revoke-others` all others. The account page shows them with relative times ("3 days ago"), so it needs no time zone, and moves the focus to what happened.
- **Lock order:** `consumeToken` locks the account's row before the token's, as a deletion does (the review of the profile).
- **Tests:** unit (decay and a stranger's budget over ten days, the cap, the family's end, the device names, the three security e-mails in both languages with the practice's digits, the practice's settings with their fallback, also for a zone no formatter takes), integration (decay over hours; a known browser not held by a stranger's guesses, and counting its own; the cap and what lifts it; refreshes up to day 90 and none after; E10 for a new browser and the app, none for the first sign-in, a known browser or an unconfirmed address, and for every sign-in after the first of an account that used only the app or whose browsers were forgotten; revoke-all once and not with a reset link; the reset's "password changed"; E12 once an app is in force; the session list, ending one and all others, no ending of another account's), web e2e in both languages (the account's sign-ins, the page of the link and its way on, a used link, a link without a token).

From the security review (approved with fixes, no blocker; two majors), all fixed: with a decay of one failure per 15 minutes a stranger could keep about 96 guesses a day per account and still keep it waiting nearly all the time, so known browsers now count on their own, the decay is one per hour (about 24 a day, as before part 2b) and 100 failures since the last success stop other clients until a new password; "first browser" meant "no known browser", so an account's first sign-in after this release, any sign-in of an account that used only the app, and one after its browsers were pruned sent no E10, which now only the account's very first sign-in does not. Minor and cheap, also fixed: the device hash is keyed with the auth secret; the cookie carries `__Secure-`, so a page over plain HTTP cannot plant a key; an authenticator app set up with only the password is told by e-mail (E12); a practice zone no formatter takes no longer fails every security e-mail; E10 says that the device's name is its own claim; the page of the link leads to a new password, not to the sign-in; health-data-security §11b names the one-week link. Open: the app's device key (A06); HSTS with `includeSubDomains` on each installation's domain and an alert when an account reaches the cap (OPS01); the breached-password source before the first real practice (ADR 0004); a security e-mail is written in the account's language when it is sent, so an intruder who changes the language first changes the e-mail's (accepted); retention of sessions, `known_devices`, tokens and outbox rows, and the sign-ins and browsers in the export (PR01); the cookie, the 400 days and the e-mails that cannot be turned off in the privacy notice (RT-101, the client's DPO).

### A05 — Web authentication flows

**Commit:** `feat(web): add sign-in, sign-up, verification and two-factor flows` · **Depends on:** D16 · **Owner:** web-engineer

Scope: `(auth)` screens (PW1, sign-up 09 and 12, W3, W4, forgot password 13); the personal details and insurance (screens 10–11) stay in the sign-up and save to the account profile (D16 decided on 2026-11-06: option B); cookie session and CSRF header in `api.client.ts`; proxy redirects for `(patient)` and `(practice)` with the return path in the fragment through `safeReturnPath`; the practice segment in portal and dashboard routes (default per D3); the practice switcher from `GET /me/practices`; the `theme` cookie; dashboard logout after 15 minutes of inactivity with a warning dialog; logout clears the query cache; the P06 placeholder is replaced; verification, reset and invitation pages read tokens and the practice id from the fragment.

From the security review of A01 to A03: an attacker's password must not become valid through the owner's click, so the confirmation asks for the password (`POST /auth/verify-email` with `{ token, password }`): closed in `8d12915`, as B01 needs it before anyone can book. A known address gets a notice instead of silence, with the templates of N01. The API compares `privacyNoticeVersion` with the current version. Decide the cookie prefix together with the page addresses. A signed-in person whose address is not confirmed sees that, with `POST /auth/verify-email/resend`.

D16 option B, on the API: `account_profiles` in the platform database (name, date of birth, contact phone, insurance type, provider and number) with `GET` and `PUT /me/profile`, the number encrypted with `FIELD_ENCRYPTION_KEYS` and never returned in full; which insurance options a person sees comes from the practice they came from, or otherwise from the market of the deployment (BR-10). B01's join copies the profile into the practice, and from then on that copy is authoritative for that practice. Risk for the client's data protection officer: RT-90.

A profile is entered before the address is confirmed, so a mistyped address must not hand it to a stranger, and a stranger's sign-up must not stick to its owner. This ships with the profile and not later (the review of A05): accounts never confirmed are deleted after 7 days, in that commit and not in PR01; a reset of an account never confirmed treats it as new, by deleting the row and creating another in one transaction, so that the foreign keys clear profile, consents, tokens and sessions; no field of a profile goes into an e-mail to an address not confirmed, with a test; `PUT /me/profile` locks the user's row and checks the session again, so that no write lands after such a reset; the insurance number has no uniqueness check, which would be a new oracle; who mistyped can delete an account never confirmed. A session no longer means a confirmed address, and `Actor` has no such flag: B01's join and B02's BR-09 need a test with a signed-in account that is not confirmed.

As built (`b0e2f11`): `account_profiles`, `GET` and `PUT /me/profile`, `FieldCipher` (AES-256-GCM from `FIELD_ENCRYPTION_KEY_REFS`, each value bound to its row), `UnconfirmedAccountsJob` at night, `DELETE /me/unconfirmed`, screens 10 and 11 as the second step of the sign-up, the same form at `account/details`, and the details on the account page. The three types of BR-10 with general labels, so a sign-up needs no market choice and no practice; the number has a general format, and a practice checks its own rules at the join (B01). The phone is optional, as in B01. A known number stays when it is left out, because only its end is ever sent back. An account that started anew at a reset has no consent, so B01's join must ask for the privacy notice.

Acceptance:

- Playwright in `ar` and `en`: sign-up → verification link → sign-in → portal; staff sign-in → TOTP → dashboard; the free-times hand-off resumes after sign-in; no token in web storage; cookies are `HttpOnly`, `Secure` and `SameSite=Strict`; axe 0.
- Two tabs in two practices of one staff user each show their own practice's data.

As built (`8d12915`): the pages for patients. Sign-in PW1, sign-up 09, check inbox 12, confirm, forgot password 13, reset, and `(patient)/account` as the landing until the portal (B04), with the state of the address and sign-out. `lib/api.client.ts` sends the CSRF header and tries one refresh after a 401; `proxy.ts` sends a visitor without the `mb_csrf` cookie from `account` to sign-in, with the way back in the fragment. `POST /auth/verify-email` takes the password, and `privacyNoticeVersion` must be `PRIVACY_NOTICE_VERSION` of `@medibooker/i18n`. `privacy` is a placeholder until the text of the client's data protection officer. The confirmation judges the link first, because an old e-mail must not become a way to test passwords, and counts the password like a sign-in through `SignInAttempts` (the BLOCK of the security review). What the browser tests found: a form the browser sends before the page is alive would put the password into a URL, so forms use POST and their button stays disabled until then, and fields are read-only, because React drops what was typed earlier; after a sign-in the next page is a new document, because a practice page's style carries the nonce of its own document and a client navigation breaks it. Moved: W3, W4, two-factor, the dashboard's inactivity logout and two tabs in two practices to A04; the practice switcher and `GET /me/practices` to B01 and A04; the `theme` cookie and the resumed booking in `sessionStorage` to B04. A known address still gets no notice: with the notification templates of N01.

From the review of P06: the chosen service, doctor and time travel in `sessionStorage`, written by the time's click handler, not in the URL (`next` names only the practice page), and they do not go into an e-mail link. `safeReturnPath` proves the same site, not the same practice, and only the shape of what follows: the resumed booking only pre-fills, shows the practice, service and time, and books after an explicit confirmation; the server checks everything again.

### A06 — Mobile authentication flows

**Commit:** `feat(mobile): add sign-in, sign-up and secure session storage` · **Depends on:** D16 · **Owner:** mobile-engineer

Scope: screens 01, 09, 12 and 13 (screens 10–11 follow D16 as in A05, in B05 for option A); the `(tabs)` layout with the auth gate; tokens in `expo-secure-store` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`); one in-flight refresh; logout cleanup (secure storage, query cache, offline cache, push token); practice selection from `GET /me/practices`, a practice-page link or a QR code, stored in secure storage (ADR 0005 §3); token links handled by the web; the custom scheme carries IDs only; a device key like the browser's `__Secure-mb_device` (the API gives one at sign-in in the body, the app keeps it in secure storage and sends it with every sign-in), so that the app counts its own failed sign-ins and gets no E10 for itself (the security review of A04 part 2b).

Acceptance:

- Jest: three concurrent 401s trigger one refresh; logout leaves secure storage and the caches empty; switching the practice clears the query cache; the deep-link handler ignores a `token` parameter; no token reaches AsyncStorage or a log line.
- Recorded checks on iOS and Android in `ar` and `en`.

## Booking

### B01 — Patient profiles and insurance

**Commit:** `feat(api): add patient profiles with insurance validation` · **Depends on:** - · **Owner:** backend-engineer; security-reviewer reviews

Since D16 was decided for option B, the join copies the `account_profiles` row and asks only for what is missing (decrypting the number with `FieldCipher` and encrypting it with the practice's key), and it asks for the privacy notice when the account has no consent. Scope: `patients` in the practice schema (user id nullable for children; at most one `SELF` profile per user through a partial unique index; an optional contact phone, while the verified phone stays on the account, ADR 0005 §1.3); `POST /practices/{practiceId}/me/patients` creates the caller's `SELF` profile in a published practice from the "Your details" data (D16: name, date of birth, contact phone, insurance with that practice's options) through `@PracticeScoped('id', { join: true })` with the named throttler `join`, and writes the index event; `@PracticeScoped('id', { patient: true })` for the patient's own routes; `GET`/`PATCH /practices/{practiceId}/me/patients/{patientId}`; insurance types and validators from the practice settings (BR-10). Field encryption (AES-256-GCM) with the practice's own versioned data key: `provision` gains the step that creates it (`field_key_ref`), and rerunning `provision` adds it to existing practices. The HMAC blind index of `insuranceNumber`, and from here on `ip_hash` in practice audit rows, use keys derived per practice with HKDF from `BLIND_INDEX_KEY` and the practice id (ADR 0005 §4.8); masked output.

Acceptance: joining with a signed-in account that is not confirmed follows BR-09, with a test, because a session no longer means a confirmed address; an account without a consent is asked for the privacy notice; the same number in two scripts is normalised or refused before the copy and the blind index; validator tests per market (Germany `PUBLIC`: a letter and 9 digits; `SELF_PAY` without a number); an encryption round trip and a key-rotation test; the same insurance number stored in practices A and B has different ciphertext keys and different blind indexes; the full number is never returned; the patient auth matrix (401, 403, 404, 200) and the cross-practice 404 pass on the `{ patient: true }` routes; joining an unpublished practice → 404; the sixth join of one account on one day → 429; a second `SELF` profile for the same user is rejected by the index; after joining, `GET /me/practices` lists the practice with capacity `PATIENT`; security review passed.

As built (`ddf90dd`): `patients`, `integration_outbox` and an append-only `audit_events` in the practice schema, the three insurance columns in `practice_settings`, `practice_access` and `practices.field_key_refs` in the platform schema; `PracticeKeys`, `PracticeAccessIndex`, `IntegrationRelay` and `PracticeAudit` in the tenancy layer; `{ patient: true }` and `{ join: true }` on `@PracticeScoped`; `POST` and `GET` on `/practices/{practiceId}/me/patients`, `GET` and `PATCH` on `/{patientId}`, and `GET /me/practices`. Three changes against the text above: `field_key_refs` holds a list, the first encrypts and all decrypt, as for the platform's keys; the number is refused at the join unless it normalises to ASCII letters and digits, because a letter of another script can look Latin and would index differently; and the limit per address is 10 a minute, because a limit per day in front of the sign-in would let a stranger on a practice's network lock its patients out, while the account's limit of five holds under its row lock with an inactive index row as the reserved place. `practice_access` has no staff columns yet (A04), and rotating a key needs a registry change until OPS01 adds the command that also re-encrypts. The relay visits every practice every 15 minutes and tries a failed write-through again every 30 seconds, because a visit opens a client from the budget public requests share. For B04, from the security review: the join screen shows what goes to the practice before it sends (RT-92).

### B02 — Book an appointment

**Commit:** `feat(appointments): book with row locks and idempotency keys` · **Depends on:** - · **Owner:** backend-engineer; qa-engineer adds the concurrency tests

Scope: `appointments` in the practice schema (lifecycle statuses, encrypted `patient_note`, partial unique index on `slot_id` for active statuses declared in the schema); `POST /practices/{practiceId}/appointments` with `FOR UPDATE` on the patient and the slot; BR-01, 02, 03, 08, 09 as pure rules; the `Idempotency-Key` store in the practice database (key, actor, request hash, appointment id, 24 h; `INSERT … ON CONFLICT DO NOTHING` and `SELECT … FOR UPDATE`); `appointment.booked` after commit, for realtime only (N01 adds the confirmation e-mail through `NotificationOutbox.enqueue(tx, …)` inside this transaction); audit in the transaction; new codes with Arabic and English messages.

Acceptance: booking with a signed-in account that is not confirmed answers `EMAIL_NOT_VERIFIED` (BR-09), with a test; the concurrency and idempotency tests of [06 §5](06-testing.md#5-concurrency-and-idempotency-b02-b03) pass, including the simultaneous burst in two practices; a key replay returns the original 201; the same key with another body → 409 `IDEMPOTENCY_KEY_REUSED`; BR-03 boundaries ± 1 minute including the spring-gap fixture; a raw-SQL second active row is rejected by the index; the auth and cross-practice matrices pass.

As built (`b9b2795`): `appointments` and `idempotency_keys` in the practice schema, `POST /practices/{practiceId}/appointments` with `{ patient: true, confirmed: true }`, and the pure rules in `booking.rules.ts`. A booking names a time, not a slot, as P05 decided: it takes serviceId, startsAt and an optional providerId, who needs a public profile, and picks the slot in its transaction with `FOR UPDATE OF s SKIP LOCKED`, so that with several doctors free it takes another one's slot instead of losing to a booking it waited for. The locks come in one order, key, patient, slot. A failed booking rolls its key back, so a retry is judged anew; a key answers for 24 hours per caller, and its row holds a hash keyed for this practice, because a request can hold a note. `appointment.booked` is left out until realtime has a consumer (RT01), and the confirmation e-mail comes with N01.

From the security review. All of a person's bookings wait for one patient row, each holding one of the practice's three connections, so 240 refused bookings of one person gave others 500 or waits of 3 seconds. So a booking has its own limit of ten a minute per address; `AccountTransactions` keeps one account to the pool minus one at a time, answers more with 429 and `Retry-After`, and ends a wait for a row lock after `DATABASE_LOCK_TIMEOUT_MS`, which the limit on a transaction does not do; and on every practice route a pool or lock that stays busy is 503 with `Retry-After` (`PRACTICE_BUSY`), without closing the client. An answer names a doctor only while the profile is public (BR-24), so `providerId` is null when "any doctor" led to one without, and after a withdrawal, also in a replay. A booking checks the profile against the practice's insurance rules of today (BR-09, `PATIENT_PROFILE_INCOMPLETE`). A note refuses what a screen would not show, and keys that answer no more go with a nightly sweep in every practice. What stays open is RT-93.

### B03 — Cancel, reschedule, status changes and my appointments

**Commit:** `feat(appointments): add cancel, reschedule and my appointments` · **Depends on:** - · **Owner:** backend-engineer

Scope: `POST …/appointments/{id}/cancel` (BR-04 for patients; staff with a reason), `/reschedule` (atomic, `Idempotency-Key`), `/check-in`, `/complete`, `/no-show` (BR-11); `GET /practices/{practiceId}/me/appointments?scope=upcoming|past` (cursor, `limit` at most 100); `GET /me/appointments?scope=upcoming` across practices (ADR 0005 §9.1): the index rows in a stable order (most recently updated first), each branch through `runInPractice` with the caller's patients read from that practice's database, `ME_FANOUT_*` limits, items with `practiceId`, `unavailablePractices` with the reasons `UNAVAILABLE`, `TIMEOUT` and `LIMIT`; `GET …/appointments/{id}`; events after commit for realtime only (N01 adds the messages inside the transactions) and audit; `api-contract` skill rows for both list endpoints; `tenancy/fanout.int-spec.ts`.

From the security review of B02: decide what a replay of a booking answers after it was cancelled. A staff cancel is the first way to free a slot without SQL, so no go-live before it (RT-93). Cancel and reschedule take the same locks as a booking and run through `AccountTransactions`.

As built (`447475e`), the patient half, because no staff role exists before A04: `POST …/appointments/{id}/cancel` and `/reschedule`, `GET …/appointments/{id}`, `GET /practices/{practiceId}/me/appointments`, and `GET /me/appointments`. The staff half moves to M05: a staff cancel with a reason, `/check-in`, `/complete`, `/no-show`, and their acceptance. A reschedule writes a new row with `rescheduled_from_id` and cancels the old one, as the domain says, and seals the note again for the new row, before the transaction, because reading a key should not hold a lock. A second cancel changes nothing and answers the same, because a cancel carries no key and a retry must be safe. A replay of a key answers with the appointment as it is now, so after a cancel its status says so and nothing new is booked. `GET /me/appointments` takes no `scope`, because history stays per practice; `PracticeFanOut` is in the tenancy layer for PR01's export, and the route has its own limit of 30 a minute per address. An answer carries what a page needs without a second question, `serviceName`, `providerName`, `timeZone` and `changeableUntil`, and still never the note. `appointment.cancelled` and the other events wait for a consumer (RT01), and the messages come with N01.

From the security review, which blocked it twice over. A cancel leaves an `OPEN` slot with a cancelled row, and the night's run could not delete such a slot once the rules no longer wanted its time: the run failed for that practice, its absent doctor's times stayed bookable, and it got no new slots. Now such a slot stays without a rule, offered to nobody, and gets a rule again when its time is wanted. And a fan-out took clients and creations from single practices: 3 accounts with 20 practices each, from one address inside its limit, gave others 503 on 15 of 20 requests that needed a new client. So a fan-out has the purpose `fanOut`: a budget of its own, no eviction of what a request for one practice used, at once `UNAVAILABLE` above the creation rate, one at a time per account, and after `ME_FANOUT_CONCURRENCY` timeouts it opens no more. Also from the review: a cancel of a row that was moved answers 409, because a 200 would look as if the new appointment were gone; a moved note stays only on the new row; a cursor names only the id, so that no time of an appointment travels in a query string; a timeout is logged; practices in `PROVISIONING` and `FINALIZED` are not listed.

Acceptance: the BR-04 elapsed-hours fixture passes at ± 1 minute; a forced failure during reschedule keeps the old appointment; `NO_SHOW` before the start → `INVALID_STATUS_TRANSITION` (with M05); the reschedule-versus-booking race test passes; `limit=101` → 400; another patient's appointment → 404. For the fan-out: with B routed to a closed port, `GET /me/appointments` returns A's appointments and lists B as `UNAVAILABLE` at once; with B's reader stubbed to never resolve, B is listed as `TIMEOUT` after `vi.advanceTimersByTimeAsync(ME_FANOUT_TIMEOUT_MS)` under Vitest fake timers; a user with 21 practices gets the 20 most recently updated and the 21st as `LIMIT`; a practice in `DEPROVISIONING` with a still-active index row, or behind `PRACTICE_SCHEMA_REQUIRED`, appears only in `unavailablePractices`; when A and B are fanned out concurrently, each item's `practiceId` matches the `practice_identity` its branch read; at most `ME_FANOUT_CONCURRENCY` practice queries run at once (instrumented test).

### B04 — Portal booking and my appointments

**Commit:** `feat(web): add portal booking flow and my appointments` · **Depends on:** D16 · **Owner:** web-engineer

Scope: PW2–PW9 including the time-taken state, the cancel modal and reschedule; with D16 option A the "Your details for <practice>" step (screens 10–11 as redesigned by the ui-designer), shown the first time a signed-in user books at or joins a practice, with that practice's insurance options, on B01's join endpoint; "my appointments" across practices with the partial-result notice (a retry for `UNAVAILABLE` and `TIMEOUT`, a "more practices" notice for `LIMIT`); an `Idempotency-Key` per attempt; an `.ics` file without the service name.

From the security reviews of A05: names and phone carry autofill tokens, so a shared browser's form history may offer them to the next person; two tabs refreshing at once must not sign the loser out, so after a failed refresh try once more when `mb_csrf` has changed; signing out reaches other tabs too (`BroadcastChannel`); decide how long a patient stays signed in on a shared computer, before health data appears on these pages.

From the security review of B02: a note reaches nobody until the staff path reads it, so the form says that it is not read before the appointment and that urgent matters go by phone, and there is no go-live without a reader (RT-93). `providerId` can be null: the page then names no doctor. `PATIENT_PROFILE_INCOMPLETE` leads to the own details for that practice; 429 and 503 carry `Retry-After`.

From the security review of B03: `GET /me/appointments` runs once at a time per account, so the page waits for `Retry-After` and asks again instead of showing an error; `UNAVAILABLE` for a practice can pass with the next try, so the notice offers one; a cancel from a stale tab of an appointment that was moved answers `INVALID_STATUS_TRANSITION`, and the page then loads the list again.

Acceptance: Playwright in `ar` and `en`: book → listed → cancel; a first booking at a practice asks for the details for that practice, a booking at a practice already joined goes straight to the times; the taken-slot path shows the `SLOT_NOT_AVAILABLE` message and returns to the times; a double submit creates one appointment; with `unavailablePractices` mocked, the list shows the loaded items and the right notice per reason; the `.ics` file contains no service name; axe 0.

As built (`628fd8e`): the pages under `(portal)`, in a frame of their own with navigation, language and signing out: `appointments` (PW7), `appointments/{practiceId}/{appointmentId}` (PW8) with its `reschedule` (screen 17), and `book/{slug}` (PW5, PW6). A sign-in without a way back now lands on the appointments. A chosen time goes through signing in in `sessionStorage`, not in the URL and not in its fragment, because a URL stays in the browser's history, where a service and a doctor say something about someone; it ends with the tab, the booking and signing out. With D16 option B the details step starts from the account's profile, says what goes to the practice before anything does (RT-92), and asks for the privacy notice only when the API says it is missing. `AppointmentDto` gains `changeable`, `started`, `numberingSystem` and `hourCycle`, because the clock belongs to the API and a page must not judge a deadline or a start itself, and until M05 nothing but `started` tells that a `BOOKED` row has begun; `PublicPracticeDto` gains `id`, `insuranceTypes` and `cancellationDeadlineHours`. The autofill tokens on names and phone stay, because WCAG 1.3.5 asks for them; what a shared browser keeps is that browser's setting. How long a patient stays signed in on a shared computer is open for the client (RT-94). The steps and the "Before the visit" card of PW5, the "For" column of PW7, and the sections for preparation and the reason for visit on PW8 wait for what they show: a booking starts on a practice's page, family members come with FA01, and a note has no reader yet.

From the security review, which blocked it: what a join sent was not what the form showed. A cleared phone was left out of the request and the API copied the account's, and the number went under a hint written for the account. So a cleared phone now goes as none, the hint says that the number goes to the practice, and a join copies a provider or a number only when the practice asks for it; `PublicPracticeDto` gains `insuranceProviderTypes` and `insuranceNumberTypes`, so that the form shows exactly that. A chosen time lasts 15 minutes, because it is bound to no account and survives in a tab, and a lint rule now enforces what 03 §13 only claimed about web storage. Older than B04, and found by the same review: a sign-out could miss the session a refresh was making at that moment, and that session lived on for 30 days; a refresh and a sign-out now wait at the person's row. Its second pass approved the fixes and added two small points, both done: a sign-in now reaches the other tabs as a sign-out does, because a tab left open would otherwise send what it shows under the new person's cookies, and the 15 minutes now hold for what is stored, not only for what a page accepts.

From running the pages against the real API: with several doctors free at one time, a person could hold two appointments at that time, for instance by loading the page again after an answer got lost, when the key of the first attempt is gone. BR-25 and `APPOINTMENT_OVERLAP` close that, under the patient's lock.

From a review through four more lenses (flows, language and accessibility, tests and code, wiring), each finding checked by a second reader, then checked again on the final tree. What changed for it:

- **Keyboard:** no component showed a focus ring, because Tailwind 4's `outline-none` sets the variable the focus utilities read. The class is gone from every list with a focus outline, and only elements focused by script keep it. A running request uses `isPending`, so that focus stays on the button; a step that replaces another moves focus to its heading, and a field the API refuses in an earlier step takes it there.
- **Moving:** the chooser starts on the current doctor and the confirm card names the doctor, because "any doctor" could change it silently. An appointment that can no longer change says so at once, and a practice that now asks for more leads to the details and back.
- **Cancelling:** a refused cancel keeps its dialog and message until the person closes it, because the list's answer would have taken them away after milliseconds. A success says so in a status region, and focus lands on the heading.
- **What the API says:** `AppointmentDto.started`, because every past appointment otherwise read "too soon to change", until M05 sets real statuses. `JOIN_LIMIT_REACHED` says tomorrow instead of "a moment". `ApiError.retryAfterSeconds` reaches the fan-out's retry, which waits only for a short answer.
- **Signing in again:** `createQueryClient` takes `onUnauthenticated`, so a session that ends during a press leads to sign-in, with the way back kept, instead of a dead end. One `BroadcastChannel` object per document, because a page heard itself. The skip link keeps a fragment that holds `next` or a token, which it used to wipe.
- **Language:** names inside sentences are isolated, dates carry the year, the deadline uses the practice's digits, and each page has its own title.
- **Tests:** the stub answers as the API does, route by route, and every answer is checked against the generated schemas in `e2e/support/contract.ts`. Axe runs at the named states at 1440 and 390 px, not only where a test ends. "Axe 0" means no serious or critical violation; less than that is noted on the report.

### B06 — Portal home and what B04 left

**Commit:** `feat(web): add the portal home` · **Depends on:** - · **Owner:** web-engineer

Scope: PW2 Home, the next appointment and the practice's contact, which B04's Scope named and did not build: until then `/appointments` is where a sign-in lands. Also from B04's reviews: action buttons wait out a `Retry-After`, which only the fan-out reads today, and a 503 now removes Move; focus on three rare paths, a second "Try again" on the booking page, the chooser's "Try again" and a "Show more" that fails; a past appointment's "Show more" starts over on coming back; a chosen service's name in the public picker is not isolated, because the same text is React Aria's typeahead text; the `theme` cookie of [03 §6](03-web.md), which A05 had moved to B04, for a choice of light or dark in the settings. The titles of `global-not-found`, `global-error` and an unavailable practice belong to X06.

Acceptance: Playwright and axe in `ar` and `en`.

As built (`3f7fbe4`, the check of its link `cdcbacd`): PW2 at `/{locale}/home` (`features/portal/home-page.tsx`), where a sign-in without a way back now lands (`signed-in-redirect.ts` knows it as a page of signed-in people): the practice's day and a greeting with the account's first name where its profile has one; the next appointment with its day as a tile, its service as the way to its details, the visit's length from its answer (BR-27), its doctor where public and the practice, and Reschedule, Cancel (PW9) and Add to calendar as on PW8, or whom to call when it is too close; up to three more after it, each a way to its details; and the installation practice's address (OpenStreetMap in a new tab, as on its page), phone and e-mail (`ContactRow`, now shared with the practice page) and the way to its page. The portal's navigation gains Home and Book appointment, which leads to the free times of the installation's practice page (ADR 0016). Family, the record and a doctor's instructions wait for FA01, R03 and R01, as PW7's family column did. What B04 left: after a 503 of the API itself (`SERVICE_UNAVAILABLE`, a busy or unreachable practice) the same press is safe (`isSafeToRepeat`): Move stays, because its key answers a move that went through, and a cancel keeps its press, because a second cancel answers like the first, while its dialog offers "Close", since whether it went through stays open; only a failure of the server, a lost connection or an answer nobody can read still removes Move; action buttons (book, move, cancel, the details steps) stay pending through the answer's `Retry-After` of a throttle or a busy practice, at most two minutes, by a timer, with a sentence of how long (`useWaitOut`, `WaitNote`), and keep the focus; a second passing "Try again" on the booking page moves the focus as the first does (a count, not a flag); the chooser's "Try again" hands the focus to the day's heading, or to what it says instead of a day; a "Show more" that fails puts the focus on its "Try again", and when that passes on the first new row; the way back from an appointment of the history names it (`#tab=past&practice=<id>&appointment=<id>`, an id the details' path holds already, and no count of what else a person has had), and the list reads its pages until it shows, at most five, and gives it the focus; the public picker gives React Aria a plain `textValue` for its typeahead and shows the service with its name isolated in the sentence (`display`); the `theme` cookie of 03 §6: the account page chooses system, light or dark (`AppearanceSetting`), the root layout reads the cookie (`lib/theme.ts` allows only the three values) and renders `data-theme`, so every page, also a public one, which sets no cookie, has it from its first byte. Found by its own tests: axe's `label-content-name-mismatch` refused an `aria-label` on the home's rows, whose names now come from what they show (WCAG 2.5.3). Tests: unit (the 503 rules, `waitOf`, the theme, the redirect, `monthShort`, `mailtoHref`) and the e2e of `portal-home.spec.ts` in both directions: the landing and the empty home, the next appointment with what comes after, a cancel from the home, a busy practice that keeps Move and waits out its `Retry-After`, the chooser's "Try again", the service's isolation with typeahead, a failing "Show more", the way back to the appointment it came from, a second "Try again" on the booking page, and the theme from the first byte on the account and the public page.

From the security review (approved with fixes, no blocker or major), all four fixed: a 503 of the API is no proof that nothing happened, because a connection can also fail during the commit, so it now only makes the same press safe (`isSafeToRepeat`), and a cancel's dialog offers "Close" after it and reads the page again, as after an unknown outcome; the way back from the history named how many pages were on screen, which tells roughly how many visits a person has had and stayed in the browser's history, and now names the appointment itself instead, whose id the details' path holds already; signing out reaches a tab on the home too, as a test now shows; and a `mailto:` link is made only of a plain address (`mailtoHref`), on the home and on the practice page, because `?bcc=` in one would add recipients. Open: the `theme` cookie belongs in the practice's cookie notice, and the DPO confirms per market that it needs no consent as a setting the person asked for (ePrivacy Art. 5(3)); should a public page ever be cached, `data-theme` has to move to the client.

### B07 — Free times only after signing in

**Commit:** `feat(web): show free times only after signing in` (`4139ecf`) · **Depends on:** D19 · **Owner:** main agent

The user's decision of 2026-11-12 (D19): the first page shows no free times; a visitor signs in or signs up first, and the page has the buttons for both. It replaces the decision of 2026-11-01 that free times are public.

As built (`4139ecf`):

- **API.**
  - The routes become `GET /api/v1/practices/{practiceId}/availability` and `…/free-times` (`getAvailability`, `getFreeTimes`, `FreeTimesController`). The public ones by slug answer 404.
  - A new access rule `@PracticeScoped('id', { account: true, confirmed: true })`: any signed-in account of a published practice, without a row there. The caller is read before the registry, a practice without a publication answers 404 before the address, and an address not confirmed answers `EMAIL_NOT_VERIFIED`. No patient profile is needed: it still comes with the first booking.
  - The answers are `no-store`, and the limit stays 60 a minute per route and address.
  - DTOs and service lose the word "public": `AvailabilityDto`, `FreeTimesDto`, `FreeTimesService` with `PATIENT_AUDIENCE`. The team's W7 keeps its own routes.
- **Web.**
  - The practice's page keeps practice, services, team, hours and the way there for everyone and for search engines. In place of the free times it has "Book online" (`#book-online`), with Sign in and Create account, which lead back to the booking page in the fragment.
  - The header has the same two buttons. "Book appointment" in the hero goes to `/{locale}/book/{slug}`, which the proxy sends through signing in.
  - The booking page chooses its time itself: the chooser of P06, now in `features/portal/free-times`, asks by the practice's id; then the details at the first booking, the review, the booking.
  - "Another time" and "Back to free times" stay on the page, and after a taken time they ask for the times again.
  - The portal's navigation, the home and the list lead there.
  - With that, the one exception to "no web storage" goes: `booking-choice.ts`, its lint exception and its clearing on signing in and out.
- **Tests.**
  - API: unit tests of the access rule; integration tests on real databases (401 without a sign-in, `EMAIL_NOT_VERIFIED`, 404 for a practice without a publication and for an unknown one, a confirmed account that is no patient yet, the old routes gone), and the integration tests that read a patient's free times now sign in for them.
  - Web: unit tests of the booking page's steps.
  - End to end: the chooser on the booking page, the practice page's buttons and that it asks for no times, the way through signing in, and the stub's routes.

From the security review (approved with fixes, no blocker; one major), all fixed:
- **Smoke test.** The control menu's smoke test still asked the public route, so CI's `images` job would have failed. It now proves D19 on the running stack: the demo practice's route answers 401 without a sign-in, and the public one 404. Where Mailpit takes the e-mail, the run's own synthetic account confirms its address, signs in and sees free times. There is no public route and no stored password.
- **Cache.** `@PublicCache` now opens a shared cache only on a `@Public()` route under `/api/v1/public/`, as RT-12 says; elsewhere it keeps `no-store` and logs an error, with a unit test. The contract rows say `no-store`.
- **Limits.** The team's free times (W7) count apart from the patients', and one patient account has at most two answers under way at once.
- **Access rule.** It is exclusive: two rules, or `confirmed` without `patient`, throw, and `account` always wants a confirmed address. The route inventory finds an `id` route without a rule.
- **Docs.** The stale lines in 03-web, 02-api, ADR 0005, the feature catalogue and the skills are fixed, and BR-24 names the residue of "any doctor".

Open:
- OPS01: no query strings of `/api/*` in proxy or CDN logs, now that a query of free times is tied to an account; in its scope (the edge proxy's access log), with this reason.
- Figma follows the code: PW13 and PW14 get "Book online" instead of the free times, and PW5 the chooser first (ui-designer).
- The app (B05) takes the same routes.

### B05 — Mobile booking, my appointments and offline cache

**Commit:** `feat(mobile): add booking flow, my appointments and offline cache` · **Depends on:** D16 · **Owner:** mobile-engineer

Scope: screens 02–08 and 14–18; with D16 option A the "Your details for <practice>" step (screens 10–11) at the first booking in a practice, on B01's join endpoint; the cross-practice upcoming list with the partial-result banner (reasons as in B04); the offline cache of [04 §10](04-mobile.md#10-offline-data); the `Idempotency-Key` reused on retry; an `expo-calendar` event without the service; the push primer after the first booking (registration in N02); `.maestro/offline.yaml` for X10.

Acceptance: RNTL flow tests, including the details step at the first booking in a practice and none at a practice already joined; the offline banner shows and booking is blocked offline; a retry after a network drop creates no duplicate; a response with `unavailablePractices` renders the loaded items and the banner; the persisted cache value contains no service name and is empty after logout and after a practice switch; the X10 offline flow passes; recorded VoiceOver and TalkBack checks in `ar` and `en`.

## Practice management

### M01 — Practice settings, theme and practice page

**Commit:** `feat(practice): add practice page and theme settings for admins` (part 1) · **Depends on:** D3, settled by ADR 0016 · **Owner:** main agent

In two parts: the settings of practice management (part 1), then the practice page itself, which the user wants reworked (decision 4 of 2026-12-01, [09](09-risks-and-decisions.md); part 2).

**What fell away.** The plan is older than one installation per practice (ADR 0016). It had a listing with a slug change, `PRACTICE_SLUG_TAKEN` and a 308 from the old slug. A practice now has its own domain with the page at its root, and its slug is part of the installation's configuration (`PRACTICE_SLUG`), so a change by management would break the installation: the slug stays the operator's. `THEME_COLOR_INVALID` is a field error like any other.

**Part 1, as built (this commit)**

- **Routes** (`modules/practice-settings`): `GET`/`PATCH /practices/{practiceId}/settings` (W17: name and address per language, phone, e-mail, the languages offered and the default one, week start, weekend, digits, clock, booking rules), `GET`/`PATCH …/settings/practice-page` (W20: description and directions per language, the sections shown, the legal pages), `PUT …/settings/publication { published }`, `GET`/`PATCH …/settings/theme` (W19: a preset or an own colour, and the letters of the practice mark). The team reads them, practice management changes them (D17), 30 changes a minute and address. Every change locks its row and writes its audit row (group `SETTINGS`) in the same transaction; the name and the publication live in the registry, with a row in the platform's audit log. A PATCH replaces a whole map of texts, and an error names its field and language (`name.de`).
- **Publishing is an action of its own,** with a question first, and not a part of saving: it needs a privacy policy in every market and a legal notice in Germany, Austria and Switzerland (`PRACTICE_PAGE_INCOMPLETE` with `params.missingLinks`). A public page cannot lose a legal page it needs; one that was public without it (the operator's, the demo's) can still change everything else. The question says that search engines find the page and may keep a copy.
- **While the page is not public** it answers 404, with the practice's name and the way to sign in, because the team and the patients still come there. Patients sign in, see and cancel their appointments; booking, moving and the free times answer 404 (`published` on `@PracticeScoped`, [02 §5](02-api.md#practice-resolution-practicescoped)). Hidden services close online booking, a hidden team leaves no doctor by name.
- **An own colour** (`generateBrandScale` in `@medibooker/design-tokens`, [05 §3.2](05-errors-i18n-tokens.md#32-custom-brand-colour-br-23-m01)) becomes eleven steps; the server makes them, the page previews them with the same function, and it says when the colour was made darker to stay readable.
- **Only the practice's languages.** `GET /public/installation` (name, colours, languages and whether the page is public, nothing else) gives every page its frame. An address in a language the practice does not offer leads to its default one, the language switch lists its languages and is not there for a practice with one, and e-mails go out in the account's language or, where the practice does not offer that, in its default one. The texts of a language taken away are kept.
- **The time zone stays the operator's:** W17 shows it and says why (every booked appointment depends on it).
- **Web:** W17, W19 and W20 end in the Save Bar (`useSettingsForm`): it says whether everything is saved, checks a change with the contract's schema before sending it, leads to the first field with an error, also in another language's tab, and asks before a page with unsaved changes is left, with a dialog of its own wherever the browser lets it. The opening hours and special days of W20 have a tab of their own (W22), which the whole team opens. The frame carries the practice's mark and name; below 1,280 px the dashboard, and below 744 px the portal, has a bar with a menu instead of the sidebar.
- **Found on the way and fixed:** Latin letters on Arabic pages and Arabic words on the others appeared in Arial, because the size-adjusted fallback of `next/font` came before the second family; the keyboard's focus ring of the language switch (I04); the button "Konto erstellen" of the practice page, cut off on a phone.
- **Tests:** the rules and services as unit tests, a property test over random colours for every contrast pair, 401/403/404/200 for every route, the audit row and its rollback, unpublishing seen by the next request, and booking, moving and free times while the page is not public, on real databases; in the browser every page of the settings in `ar` and `en`, light and dark, desktop and phone, with axe, and an installation whose default language is German.
- **From the security review** (approved with fixes, no blocker or major), all fixed: a refused change of the registry could leave an audit row, or a changed name none, so both now happen in one order, under the row's lock, with the registry last ([02 §5](02-api.md#two-connections)); an outage of the API looked like an installation without a practice, so the last answer stands and the dashboard says what happened, with "Try again"; the browser's question before leaving held up the automatic sign-out, so the page asks itself (03 §12); a name of invisible letters counted as a name; the initials of a name could grow by its marks; `vite` had a critical advisory, which only `pnpm audit` without `--prod` shows, so the weekly run checks the development tools as well ([ADR 0006](../adr/0006-toolchain-and-version-policy.md)); the API document now says that a repeated booking can answer 404 after the page went offline.
- **Moved:** the logo and photos to R02 (upload and re-encoding), the audit log's button in W17 to W18, the notifications tab (W21) to N01.

**Part 2, next:** the practice page as one long page (Figma: "Public page v2 · proposal 2026-12-28" on the page Patient Portal): hero, facts, about us with highlights, three steps to an appointment, services, team, contact, opening hours, good to know. Its new texts come from W20 and need a migration; a preview of the page before it is published goes there too.

Acceptance of part 1: another role → 403, another practice → 404; the property test passes for random valid hex values; unpublishing makes the page 404 on the next request, in every instance (the registry is read on every request, without a cache); every change writes its audit row in the transaction of the change; only `https://` for the legal pages and a plain ASCII e-mail address, because the page links it as `mailto:` and `?bcc=` must not get in (from the reviews of P02 and P03); publishing requires the legal pages of the market; Playwright and axe in `ar` and `en`.

From the security review of A01 to A03: `sign-up`, `check-inbox`, `verify-email`, `forgot-password`, `reset-password`, `account`, `privacy`, `appointments` and `book` are reserved slugs, like `sign-in`.

### M02 — Services, opening hours and special days

**Commit:** `feat(practice): manage services, opening hours and special days` · **Depends on:** - · **Owner:** backend-engineer and web-engineer

Scope: `POST`/`PATCH …/services`; `GET`/`PUT …/opening-hours` (the `EXCLUDE` violation becomes the field error `OVERLAPS_EXISTING`); `GET`/`POST`/`DELETE …/special-days`; screens W12, W13 and the W20 hours editor.

Acceptance: role-matrix tests; an overlap returns a field-level error from the constraint; an inactive or offline service disappears from the public page on the next request; Playwright and axe.

As built (`07d766e`), the practice's setup ("Ja mach weiter", 2026-11-11): `GET …/practices/{practiceId}/services` answers every service, also the archived ones, with the doctors whose working hours offer it today or later, and the practice's languages and insurance types for the form. `POST …/services` and `PATCH …/services/{serviceId}` (the admin only) take a name in every language of the practice (`textsOf`: no other key, trimmed, at most 80 characters, one line without control or direction characters), a note per language (at most 500, several lines), the duration (5 to 480 minutes), whether patients book it online, and the insurance types it is for (the practice's, each once; none for all of them). `active: false` archives a service: its appointments keep naming it, so it is never deleted. `GET`/`PUT …/opening-hours` (the reception and the admin change it) replace the whole week in one transaction under a table lock, the intervals written in the order given, so that the EXCLUDE of P01 names the later of two overlapping intervals as the field error `OVERLAPS_EXISTING` on `intervals[i]`. `GET`/`POST`/`DELETE …/special-days` (the reception and the admin change them) take a day from today to two years ahead, closed or with other hours, and a reason per language; a date that has one answers `ALREADY_EXISTS` on `date`. Every role of the team reads all three, each answer with the practice's way of writing times. Every change writes its audit event (`service.create`, `service.update`, `opening_hours.replace`, `special_day.create`, `special_day.delete`), and the public page reads the change on its next request (the integration test proves it for a service taken offline, an archived one, the week and a special day). On the web: Services (W12) with the online switch of each row and the dialog of W13 with a tab per language; Settings (W20) with the week, its editor (each day with one or more ranges; 00:00 as a closing time is midnight) and the special days. A page offers what the role may change: the doctors read both, the reception changes the hours, the admin also the services.

From the security review (approved with fixes, no blocker or major): fixed, the one medium: a new week waited for its table lock without a limit and wrote up to 42 rows under it, so a burst of changes could hold all three connections of a practice; now the wait ends after `DATABASE_LOCK_TIMEOUT_MS` (503), a second new week of the same practice in an instance is 429 before it takes a connection, and every write of M02 allows 30 a minute per route and address. Fixed, three minors: an answer named every unknown key a client sent, thousands in a 100 kB body (now only keys that can be language codes, any other once as the field, and at most 100 errors); a key `constructor` or a body nested deeper than 32 levels made the validation pipe's copy throw, a 500 on every route of the API (now 400 from the JSON parser, `json-guards.ts`); letters that show nothing (the Hangul fillers, the blank Braille pattern) passed as a name. The forms say that a note and a reason are public and must name no one and nothing about anyone's health. Open, minor: RT-98.

Then, the user's decision of 2026-11-11 on the two fields of W13 that the domain did not have ("ok mach das beide"): a service can need a referral (BR-26, `referralRequired`), which patients see on the practice page and before they confirm a booking, and the team in W12 and in W7's choice of service; and it can keep its doctor free after each appointment (BR-27, `bufferMinutes`, 0 to 120, a CHECK of the migration `20261111200000_service_buffer_referral`; `deb541c`). The buffer is kept and shown now and holds the doctor from M04 on, which books by duration: until then an appointment holds its one slot, whatever the service's duration. Patients never see the buffer, so the public page names only the referral.

- **Moved:** the doctors of a service (the check boxes of W13) → M04, whose rules link doctors and services; "Buffer after" and "Referral required" of W13 came after the commit, below; the rest of W20 (publishing, address, about, team) and the tab row of the settings → M01 and M03.

### M03 — Team members and public-profile consent

**Commit:** `feat(staff): manage team members and public-profile consent` · **Depends on:** D17, D18 · **Owner:** backend-engineer and web-engineer

Decided on 2026-11-12 (D17, D18), and built in three parts:

1. **The roles of D17 and the team page W15.**
   - A membership has a base role, practice team (`STAFF`) or doctor (`DOCTOR`), and the add-on "practice management". A migration moves `ADMIN` to the practice team with practice management.
   - Only practice management gives and changes roles, the add-on too. The last person with it keeps it and stays active. Each change is audited and the person gets an e-mail.
   - The route guards name capabilities instead of the three roles. The operator's command and its menu entry set the first.
   - W15 lists every member, filtered by doctors, the practice team and practice management: change a role, deactivate (every session ends), reset a lost second factor.
2. **Invitations (E09), doctors and the public-profile consent:** the scope below.
3. **The audit log W18 (D18) and support access.**
   - W18 is for practice management only, read only. It filters by person, time, patient and action, has an export for the data protection officer, and shows no clinical content; opening it is audited too.
   - Support access is practice management's invitation with a reason, a role and an expiry (ADR 0005 §9.4).

As built, part 1 (`2f7dee0`, "mach was offen ist dann mach weiter", 2026-11-12), [ADR 0017](../adr/0017-team-roles.md):

- **Data.** `memberships.role` is `STAFF` or `DOCTOR`, `manages_practice` a boolean; the migration turns every `ADMIN` into `STAFF` with practice management in one transaction, the enum's replacement marked `-- contract`. The platform has three more account templates, E13 to E15.
- **Guards.** `@PracticeScoped('id', { staff })` takes one capability of `staff-capability.ts`: `team` (every active member), `planning` (the practice team and practice management: opening hours, special days, every doctor's schedule, slot generation), `management` (services, the team, the patient export). The membership answer gains `managesPractice`.
- **Team API.** `GET …/practices/{practiceId}/staff`, and per membership `PUT …/role`, `POST …/deactivate`, `…/reactivate` and `…/second-factor/reset`: practice management only, changes 30 a minute per address. The target and every active manager are locked in one order (`LAST_PRACTICE_MANAGER`); one account per doctor (`DOCTOR_ALREADY_LINKED`); nothing that locks oneself out (`NOT_ON_YOURSELF`); a deactivated member changes only by reactivation (`CONFLICT`). The practice transaction writes the membership, the audit rows and the relay's access event; then the platform ends the sessions, writes its audit row and queues the e-mail. The 2FA reset runs in one platform transaction (the account locked, the app and the recovery codes removed, the sessions ended, audit, E15), then writes the practice's audit row.
- **E-mails.** E13 (role changed or access back; not for one's own change), E14 (access ended), E15 (authenticator app removed): security notices without a link or token, only to a confirmed address.
- **Operator.** `staff-role.js <e-mail> [STAFF|DOCTOR|NONE] [MANAGE] [<doctor id>]`; only the e-mail gives the practice team with practice management. The menu entry is "Konto für die Praxisverwaltung freischalten (bestätigte E-Mail-Adresse)".
- **Web.** The desk context carries `managesPractice`: the services, the patient export and the team need it; the opening hours and planning every doctor need the practice team or it (`hasPlanning`). The shell shows the base role and "Practice management", and the team link only to practice management. W15 (`/dashboard/team`): the views all, doctors, practice team, practice management and deactivated as tabs with counts (the row scrolls on a phone); a table of person, role, doctor, 2FA and status; the role dialog (base role, the doctor, another account's doctor disabled, practice management); confirmations for deactivating, reactivating and resetting the second factor; news in a status line; nothing on one's own row that the API refuses.
- **Tests.** Unit: the capability table, the decorator, the team e-mails, the operator's arguments, the views of W15. Integration (`team.int-spec.ts`): the list, role changes and doctor links, the last manager, 403 and 404, deactivating and reactivating with the sessions, the rules on oneself, the 2FA reset, the operator's grant; the five routes in the authorization matrix. Playwright in `ar` and `en`: the views, the last manager, a role change with a doctor and practice management, the 2FA reset, deactivating and reactivating, no team for the practice team, and a doctor with practice management planning every doctor.

From the security review (approved with fixes; no blocker, one major), fixed in `2f7dee0`:
- **Sessions after a deactivation.** Ending the sessions now takes the users row's lock first, as a sign-out does, so a refresh under way cannot leave a session behind. When the sessions cannot end, the deactivation stands and the answer is the failure, so the page never says they ended. A reactivation ends every session of the account first, so a session from before never gets the team's pages back; the integration test signs in during the deactivation and finds that session closed after the reactivation.
- **Docs.** RT-96 describes the reset and what it reopens; the reset's confirmation asks for the password to be changed first if someone else may know it; the interceptor's comment names the capabilities.

Open from the review (minor, for the next parts of M03 or before the first real practice); the first five are done in part 2a (below):
- ~~The 2FA reset writes the practice's audit row, which names the member, after the platform's commit~~: the practice's row now comes first.
- ~~Inside the transaction the actor's own management is not checked again~~: `requireStillManaging` locks it and refuses with 403.
- ~~A test of two managers removing each other at the same moment~~: `team.int-spec.ts`, five rounds.
- ~~The operator's command sets management to "no" whenever a word follows the e-mail~~: MANAGE, NOMANAGE or unchanged, the last manager kept, NONE ends the sessions.
- ~~E-mails E13 and E14 per change~~: one per member, template and hour; the limit per route and address holds an actor.
- After a practice's reset the first set-up of an app needs proof of the mailbox (RT-96).
- Notes: a reset acts on the platform account, which in an installation of several practices would reach the others (refuse it there, ADR 0016); memberships of deleted accounts count as managers until PR01 disables them; a manager may change its own base role, to be decided before doctors get clinical notes (BR-16); a fresh code for granting management and for the reset; deactivated members' addresses need a retention rule (D11, PR01); sockets leave `practice:{id}:staff` on deactivation once realtime exists.

Found by the live check on the dev stack (2026-11-13): on a phone every dashboard page with a table (W2, W5, W8, W12, W15) scrolled sideways, because an sr-only text or a hidden input inside a scrolling box escaped it, since the box was no containing block; the new end-to-end check then found a second cause on every dashboard page, the shell's account area growing with a long e-mail address. Fixed in `2f86970` with `relative` on every scrolling box and `min-w-0` on the account area; the end-to-end helper `expectAccessibleAtBothWidths` now also fails when the page scrolls sideways, and names what reaches past the window.

As built, part 2a (`46a2c2f`, "ja mach das", 2026-11-29): invitations to the team (E09, W16).

- **Data.** `staff_invitations` in the practice database: the address in lower case, the base role, practice management, for a doctor the doctor, the language of the e-mail, who invited, when it runs out (seven days after its last send), and what became of it (accepted by which account and membership, or withdrawn); one open invitation per address (a partial unique index) and CHECKs for the doctor, the outcome and the counts. The link's token is derived from the invitation's id and version with the auth secret (`AuthSecrets.staffInvitationTokenOf`) and stored nowhere: the row holds its SHA-256, and a resend raises the version, so the older link stops working. `notification_outbox` is the practice's own outbox (ADR 0005 §1.2): a row per e-mail and token version, rendered only when it is sent, with no text, address or token in it; N01 adds the appointment e-mails to it. Migration `20261129090000_staff_invitations`, new tables only.
- **API.** `GET`/`POST …/practices/{id}/staff-invitations`, `POST …/{invitationId}/resend` and `…/revoke` for practice management (`ALREADY_A_MEMBER`, `ALREADY_INVITED`, `INVITATION_LIMIT_REACHED` at 50 open invitations, 5 sends of one, or 5 e-mails a day to one address and 50 of the practice, counted over withdrawn invitations too; 20 a minute per route and address), each in a transaction under a lock of the practice's invitations and with the caller's own management locked and checked again. `POST …/staff-invitations/accept` with `@PracticeScoped('id', { invitation: 'staff' })` (02 §5): a signed-in account whose address is the invited one, with the account's password; unknown practice, unknown, run-out, used or withdrawn token, another address and a sender who no longer manages the practice all answer the same 404, also when the invitation changed while the request waited for its lock. The password is counted like a sign-in (`INVALID_CREDENTIALS`), and a deactivated member gets 409 before anything changes. Link and password together confirm an unconfirmed address (`auth.email.verify-by-invitation`), as a confirmation does, and end the account's other sign-ins. A new member gets the invitation's base role, management and doctor, unless another account is that doctor by now; an active member, also one the operator's command made at the same moment, keeps its place; a deactivated one comes back only through practice management. The index follows through the outbox and at once. Audit: `staff.invitation.create|resend|revoke|accept`, `staff.join`, `staff.provider.link`.
- **E09.** `PracticeOutbox` sends a practice's due rows with `FOR UPDATE SKIP LOCKED` and a lease, outside any transaction, kicked after the commit and swept every `RELAY_POLL_SECONDS`; a row of an invitation that was accepted, withdrawn, has run out or was sent again is not sent. The e-mail is in the invitation's language, in the practice's name from the registry, with the link `/{locale}/staff-invitation#practice=…&token=…` (the fragment reaches no server) and no role or name of the team. The layout of every e-mail is one function now (`email-layout.ts`).
- **Web.** W15 has an Invite button (W16: the address, the base role, for a doctor the doctor or "link later", practice management, the language of the e-mail) and the open invitations as a view of their own: the address, the place, the doctor, until when the link works or that it ran out, and "send again" and "withdraw", each confirmed. `/{locale}/staff-invitation` reads the practice and the token once and takes them out of the address bar and the history; signed out it leads to signing in or signing up with the way back to itself (`safeReturnPath` lets exactly this page keep its fragment), and a sign-up on that way skips the patient's details; signed in it names the account and accepts with the account's password, then the dashboard sets up the authenticator app. The sign-out button takes only a safe way back (`safeReturnPath`). `staff-invitation` and `staff-invitations` are reserved slugs.
- **The rest of the review of part 1** (the list above): the caller's management checked again inside every change of the team (`management-lock.ts`), the 2FA reset's practice row first, the operator's command with MANAGE, NOMANAGE or unchanged, the last manager kept and NONE ending the sessions, and E13/E14 once per member, template and hour (`AccountNotifications.enqueueOnce`).
- **From the security review** (approved with fixes, no blocker; one major, fixed): the acceptance confirmed an unconfirmed address on a session alone, so someone who signed up with the invited address and left a signed-in browser could have their account confirmed and joined by the invitee's press; now the account's password is asked, counted like a sign-in, and the confirmation ends the account's other sign-ins. Minors fixed: withdrawn and new invitations were a way around the five sends (daily limits per address and practice); an invitation outlived its sender's management (404 now); a deactivated member was told only after the confirmation; an operator's membership made at the same moment was a 500; the caller's lock came after the ordered set (a possible deadlock, 503); the sign-out button's target was not checked. Accepted and open: RT-102 (a mistyped address, the token in an abandoned sign-in's history, the notices' hour key, retention and the copy of invitation addresses).
- **Found on the way:** a member action whose button leaves the list with the change (a reset, a deactivation, a withdrawn invitation) lost its news, because react-query skips a call's callbacks when its component unmounts; the news and the closing are in the hook now, and the reset's end-to-end test failed on it once in Arabic. A test of B03 moved an index row an hour before the database's clock, and failed on every run from the day of the booking world's fixed clock on (`d79e530`).
- **Tests.** Unit: the rules of an invitation, the service (every 404, the doctor's link, the confirmation, a member, a resend under the lock), the outbox, E09, the operator's words, the team service's new checks; the route inventory refuses the invitation rule on any other route. Integration (`staff-invitations.int-spec.ts`, `team.int-spec.ts`): the e-mail's link works and the database holds only its hash; the acceptance joins with the role and the doctor, confirms the address and updates the index, and the second factor follows; every failure is the same 404; a wrong password confirms nothing; the confirmation ends the account's other sign-in; an invitation dies with its sender's management; a resend's new link replaces the old; five sends of one, and five e-mails a day to an address over withdrawn invitations; a member and a second open invitation are refused; an unpublished practice accepts; two managers at once leave one; the operator's command keeps management and NONE ends the sessions. Playwright in `ar` and `en`: W16 with its errors, the view of the invitations, send again and withdraw, a new person from the link through signing up and a wrong password to the set-up of the app, another account's acceptance and a link without its token.

As built, part 2b (`2f71043`, "weiter", 2026-11-29): the doctors' profiles and each person's own consent to the listing (BR-24).

- **Data.** `staff_members` and `staff_consents` (a history, one consent in force per type, `text_version`) were there since P01; `staff_consents.given_by_membership_id` now records whose account agreed (GDPR Art. 7(1); migration `20261129170000_staff_consent_giver`, a nullable column only). The platform gains `revocation_journal` (ADR 0005 §1.1, §8): the practice, the outbox event's id as the key, the kind (`MEMBERSHIP_REMOVED`, `CONSENT_WITHDRAWN`, `PROFILE_HIDDEN`), the subject's id and when; ids only, append-only for `platform_app`, gone with the practice's purge. Migration `20261129150000_revocation_journal`, a new table only.
- **Journal.** A change that takes something back writes a `REVOKED` event into the practice's integration outbox in its own transaction; `IntegrationRelay.journalNow` writes the entry after the commit, and the relay's runs write what that missed, in the outbox's order with the access changes. The deactivation on the team page and `staff-role.js … NONE` journal `MEMBERSHIP_REMOVED` (the membership), a withdrawal or an ended consent `CONSENT_WITHDRAWN` (the doctor: a restore closes every consent of the doctor given before then), and hiding `PROFILE_HIDDEN` (the doctor), so that a restore from before any of them takes it back again. The replay belongs to the restore command (OPS), whose rules ADR 0005 §8.4 now names: entries by `recorded_at`, and the outbox sequence moved past the journal and the index first.
- **API.** `GET`/`POST …/practices/{id}/staff/doctors` and `PATCH …/staff/doctors/{doctorId}` for practice management (the path `…/staff` is the team since part 1): title, first and last name, the specialty in each language of the practice, the languages as ISO 639 codes, and `hidden`; the answer says whether the person consented and which membership is the doctor, and has no way to consent; at most 200 doctors (`DOCTOR_LIMIT_REACHED`), 30 changes a minute per address; each change under the caller's management checked again and the doctor's row locked; audited (`staff.profile.create|update|hide|show`). `GET`/`PATCH …/practices/{id}/me/public-profile` (`staff: 'team'`) for the account that is the doctor, 404 for any other member: one's own profile as the page shows it, whether it is hidden or the page shows no team, the consent with its text version, and the current version (`PUBLIC_PROFILE_CONSENT_VERSION` in `@medibooker/i18n`, the only one taken). A decision names the doctor the person saw (`doctorId`, `CONFLICT` when the account is another doctor by now) and the version of the text the page showed; it locks the caller's membership (still active, still this doctor) and the doctor's row (`FOR NO KEY UPDATE`, so slots and working hours do not wait); agreeing again to the same text changes nothing, to a newer one closes the old row and opens a new one; a withdrawal closes it at once. 10 a minute per address; audited (`staff.consent.give|withdraw`). A consent is the person's, so it also ends without them (`consent-end.ts`, audited `staff.consent.end.link|name`, journaled): when the account stops being that doctor (a deactivation, a role change to another doctor or none, the operator's NONE), and when practice management changes the title or the names it was given under; specialty and languages keep it. The public page lists only doctors while D14 stays A (`PUBLIC_PROVIDER`), and asks search engines for `noarchive`.
- **Web.** W15 has a view of its own for the doctors' profiles: each doctor with specialty, languages, the account linked to it and whether the page lists it (listed, not agreed yet, hidden), adding and correcting one in a dialog (the specialty per language of the practice, the languages to tick), and hiding and showing again, each confirmed; a note says that only the doctor agrees. A doctor's account has "My public profile" (`/{locale}/dashboard/profile`): what the page shows, whether it shows it, the text agreed to (the public internet and search engines, the fields shown, a withdrawal at once, copies at third parties, the free times under "any doctor", RT-88) and its version, and agreeing or withdrawing.
- **How the acceptance is met.** Nobody consents for someone else: the only route that decides is the person's own, whose doctor comes from the caller's membership, and the management route has no consent field (400 for one, `forbidNonWhitelisted`); the "403" of the scope is that 400 and the 404 of any other member. Management linking its own account to a doctor, agreeing and linking back ends that consent with the link (tested); while linked, the consent names management's membership as its giver and the audit log shows it. The page without the member is the very next request after a withdrawal (never cached, D2). Every give and withdraw is a `staff_consents` row with its `text_version` and an audit row, and every withdrawal a journal entry.
- **Tests.** Unit: the rules of a decision (give, keep, renew, withdraw), both services (the locks, the cap, the journal, the 404s, a rename ending the consent), the team's changes ending a consent, the relay's `REVOKED` events; web: the views of a profile and of one's own. Integration (`doctor-profiles.int-spec.ts`): management only and one's own for the doctor only; the page lists a profile only after the consent and no longer right after its withdrawal, with the `staff_consents` row and its giver, the audit rows and the journal entry; a decision on another doctor than the one seen (409); no consent from the management route; hiding at once and journaled, showing again; corrections, refused language codes and nulls; the journal of a deactivation and of the operator's NONE; a consent ended by a deactivation, a role change, the operator's NONE, a rename, and management's link and unlink of its own account; the journal append-only for the app; the cap. Playwright in `ar` and `en`: the profiles' view with adding, correcting and hiding; a doctor agreeing and withdrawing; a member who is no doctor.

- **From the security review** (blocked once, one blocker; fixed): a consent hung on the doctor's row, not on the person, so it outlived the account's link (a doctor who left stayed listed with no way to withdraw; a reused row listed someone else; management could list a doctor through its own account in three requests). Now every end of the link and every change of the name ends it, the giver is recorded, and a decision names the doctor and the text the person saw. Majors fixed: a withdrawal journals the doctor, not the consent row, which a renewal had closed already; ADR 0005 §8.4 names the replay's rules (by `recorded_at`, the outbox sequence moved past the journal and the index first). Minors fixed: a `null` in the profile's change answered 500 or audited a show (now 400, `ValidateIf`); `FOR NO KEY UPDATE` on the doctor's row; the client sends the text version it shows; the relay logs a refused event's id and type (`eventId`, `reasonCode`). Accepted: the public page keeps listing a doctor without an account whose consent predates this rule (only the synthetic seed has such consents: a consent can be given only through a linked account, and ends with the link); the journal's retention (RT-103); a consent to an older text keeps listing until renewed (DPO, RT-103).

Open: support access in part 3; the photo consent with R02; the journal's replay with the restore command (OPS); a notice to the doctor when practice management hides or shows the profile; proof of the mailbox for the first set-up after a reset (RT-96); RT-102; Figma W15 and W16 follow the code (the views as tabs, the role dialog, the invitation dialog, the confirmations) and the invitation page, ui-designer.

As built, part 3a (this commit, "mach weiter", 2026-12-02): the audit log's API for W18 (D18). Its page follows once Figma's W18 frame is checked against it, because since 2026-12-01 every change of the UI is made in Figma first.

- **API.** `POST …/practices/{id}/audit-events/search` and `…/export`, practice management with both factors only. Both read with a POST, so that the patient someone looks up stays out of every URL. A page is newest first (cursor of time and id, at most 100 rows) over at most 366 days, by default the last 7 on the practice's calendar. It is narrowed by a member of the team (`personId`; a membership that is none answers an empty log), a patient (the patient and their appointments, a reschedule's cancelled one too) and a group of actions (`PATIENT`, `APPOINTMENT`, `TEAM`, `SCHEDULE`, `SERVICE`, `AUDIT`).
- **What a row says.** Who: a member by name and address; a patient acting with their own account, who on the team is shown as the patient for the portal's actions; an operator, without the name of the command's user; or unknown. What: the action's constant, which the client translates. Which record: the patient, an appointment with its patient and start, a member, a doctor, an invitation's address, or a service, the practice or a single slot by id. Never a service of a visit, a note or a reason (D18: no clinical content).
- **Audited.** Opening the log writes `audit.read`, with the patient it was narrowed to or none, once per person and patient within 10 minutes (`PracticeAudit.recordUnlessRecent`), so paging is one read. Every export writes `audit.export`.
- **Export for the data protection officer.** At most 10,000 rows (`AUDIT_EXPORT_TOO_LARGE`, 409, before anything is audited). It names the team by name and patients by id only, so that a file that leaves the practice is no list of its patients. The page builds the file.
- **Data.** Migration `20261201220000_audit_log_indexes`: `audit_events (at DESC, id DESC)` and `(actor, at DESC)`, new indexes only.
- **Tests.** Unit: the rules (groups, subjects, writers, positions; 100 %) and the service (names, the patient as the writer of the portal's actions, the read's audit row, filters, paging, refusals, the export without patient names and its limit). Integration (`audit-log.int-spec.ts`): the indexes; management only and `MFA_REQUIRED`; a patient's rows newest first with the writer's membership; one read within minutes and another after; a person, a group and paging; the export audited and without names; refusals of a long span, a foreign cursor and an unknown group. The two operations are in the authorization matrix.

Scope: `GET`/`POST`/`PATCH …/staff` (practice management); `GET`/`PATCH /practices/{practiceId}/me/public-profile` (consent given and withdrawn only by the person, with the text version, audited, effective at once; a withdrawal also writes its revocation event for `revocation_journal`); practice management can hide a profile; the team list shows support memberships with their expiry and lets practice management revoke them (A04); screens W15 and W16; the reception appears as a team card without names (current design, D14); photos wait for R02.

Acceptance: practice management cannot consent for someone else (403); the request right after a withdrawal returns the public page without the member; every give and withdraw writes a `staff_consents` row with `text_version` and an `AuditEvent`, and every withdrawal a `revocation_journal` entry; a revoked support membership answers 404 on its next request.

From the review of P03: the write path checks `languages` as language codes (the page shows an invalid one as written); while D14 stays A, the public list leaves out members who are no providers; the consent text says that the listing is on the public internet and indexed by search engines, that our own withdrawal takes effect at once and that copies at third parties cannot be recalled at once (`noarchive` reduces them); the fields shown (title, name, specialty or position, languages) are aligned with health-data-security §1 and BR-24; the text also says that bookable times can still appear anonymously under "any doctor" after a withdrawal (RT-88).

### M04 — Working hours, exceptions and slot management

**Commit:** `feat(scheduling): manage working hours, exceptions and slots` · **Depends on:** - · **Owner:** backend-engineer and web-engineer

Scope: CRUD `…/availability-rules` (doctors only their own), exceptions, `POST …/slots/generate`, `PATCH …/slots/{id}` block and unblock (BR-07 → `SLOT_HAS_APPOINTMENT`); screen W14. From M02: booking by duration, so that the rules' slots become the grid of start times of W14 ("Start times every") and an appointment holds its doctor for the service's duration plus its buffer (BR-27).

Acceptance: a doctor editing another doctor's rule → 404; blocking a booked slot → 409; regeneration is idempotent; Playwright in `ar` and `en`.

As built (`594cf26`, fix `33f1616`), part 1 of M04 ("mach weiter", 2026-11-12): a doctor's working hours, absences and free times, and a time blocked or freed. `GET`/`PUT …/practices/{practiceId}/providers/{providerId}/working-hours` answer and replace a doctor's week from today: the intervals per weekday (`workingWeekOf`: an interval starts before the day ends, ends after it starts, holds one start time and overlaps no earlier one of its day, which is named as `OVERLAPS_EXISTING`), the minutes between start times, and the services patients can book in them (active ones, at least one when the doctor works). The PUT locks the doctor's row (`lock_timeout`, one change per doctor and instance through `RunningLimit`), ends the rules of before yesterday or removes those that start today or later, creates the new ones from today, removes the doctor's future free times that hold no appointment and unlinks the rest, and then makes that doctor's free times anew (`SlotGenerationService.generateFor`): a booked or blocked time stays (BR-07). The answer has the free times from now on and the last day with one. `GET`/`POST`/`DELETE …/providers/{providerId}/absences` keep a doctor's absences: whole days of the practice from midnight to midnight, or a time of one day, with VACATION, HOLIDAY, TRAINING or OTHER; one that is over is refused, one entry covers at most a year, and the answer of a POST counts the booked appointments inside, which the team moves or cancels. `POST …/slots/generate` (the reception and the admin, 6 a minute) makes every doctor's free times anew, a second run adds nothing; `PATCH …/slots/{slotId}` blocks a free time or frees a blocked one, a time an appointment holds is 409 `SLOT_HAS_APPOINTMENT`, a retry answers alike. The reception and the admin plan every doctor; a doctor plans only the doctor its membership names: the migration `20261112090000_membership_provider` adds `memberships.staff_member_id`, the role command sets it (`staff-role.js <e-mail> DOCTOR <doctor id>`), M03's team screen will; another doctor, or none, answers 404. `PUT …/services/{serviceId}/providers` (W13, the admin) adds a service to the named doctors' rules from today and takes it out of the others'. Every change writes its audit row (`working_hours.replace`, `absence.create`, `absence.delete`, `slots.generate`, `slot.block`, `slot.unblock`, `service.providers`). On the web: W14 under Calendar (`/dashboard/calendar/working-hours`: the doctor, the weekly schedule with a switch per day and its ranges, start times every, the services, the exceptions and the free times with "Generate booking times"); W2 blocks a free time and frees a blocked one in a dialog and links to W14; W13 names the doctors who offer a service.

- **Moved:** booking by duration and buffer (BR-27) → part 2 of M04; the team's override of BR-02 with an audited reason and RT-97 → part 3; linking an account to its doctor on a screen → M03; "Generate until" of Figma (a date beyond the practice's horizon is no free time for anyone) → dropped, the run goes to the horizon of BR-03.

From the security review, which approved it with fixes: a run of the free times read a doctor's rules and absences while a change wrote them, so a run that began before a new absence could put its free times back; and every change of one doctor made the whole practice's free times anew, holding one of the practice's few connections for every doctor. Now each doctor's free times are made in one transaction behind an advisory lock for that doctor, which waits at most `DATABASE_LOCK_TIMEOUT_MS`, also across instances, so a run reads what the last one wrote. A change makes only its doctor's free times anew; a change while a run for that doctor is under way in the instance asks that run to go once more instead of waiting for it. `POST …/slots/generate` runs once at a time per practice and instance (a second is 429 `RATE_LIMITED`), and a doctor's day holds at most 144 start times (`intervals[i]` `TOO_LARGE`, "Too many start times for one day" in W14). A new week unlinks every time to come from the rules of before, also a booked or a blocked one, and freeing a time makes the doctor's free times anew, so a freed time is offered only with the services of a rule that wants it again. W13's PUT locks the doctors' rows in one order before it reads their rules, and a week's PUT locks its doctor `FOR NO KEY UPDATE`, which the foreign keys of slots and absences do not wait for. The role command links an account to a doctor only with the role DOCTOR (`LINK_NEEDS_DOCTOR_ROLE`) and a doctor to one account (`DOCTOR_ALREADY_LINKED`, before a crash), drops the link with another role or the end of the membership, and writes the operator's audit row `staff.provider.link` with the doctor as subject. New integration tests: a doctor gets 404 on another doctor's absences, also under its own path; an absence entered during a run of the free times leaves no free time behind; the link's checks. A change is saved before its doctor's free times are made: when that run fails, for example on the lock's timeout, the answer is an error although the change stays, and the night's run (or "Generate booking times") makes the free times; so does it for a run asked for during a run that then failed. Open, in RT-99: no cap on a doctor's absences, past times can be blocked and freed, and absences that are over have no retention period.

As built (`438dcdc`), part 2 of M04: booking by duration and buffer (BR-27). An appointment holds its doctor from its start for the service's duration and then for its buffer, with whole slots: every slot of that time is `BOOKED` and names the appointment (`slots.held_by_id`, a CHECK keeps it on booked slots only), and the appointment keeps the end of its visit (`appointments.ends_at`, the start and the service's duration at booking), which every answer shows as its end; the migration `20261112100000_appointment_hold` sets both for the appointments before it (one slot each). One pure rule in `scheduling/domain/hold.rules.ts` answers both questions, so that a time offered is a time that can be booked: the visit runs over the doctor's working slots (with a rule) from a start without a gap, and every slot that the visit or the buffer touches is free; the buffer may run past the doctor's last slot of a day or into a break, and keeps free only the slots that are there; a slot is held whole also for part of it (a visit of 45 minutes in a grid of 30 holds two). The public free times and W7's read the doctors' slots of the range plus the service's time and apply it (`freeStartsOf`). A booking (`TimeHolds.take`) reads the candidate doctors' slots of the time without a lock, then locks exactly those `FOR UPDATE SKIP LOCKED` and checks them again: a booking never waits for another one on a slot, so no two can wait for each other whatever the lengths and the order of their slots, and a slot another transaction holds counts as taken, as a booked one would; with several doctors the next one is tried. BR-25 compares the person's visits, not the buffers, which are the doctor's. A cancel, by the patient or the team, frees every slot of the time, in the database (see below); a reschedule counts the old appointment's time as free but not its start (the same time is no other time), so that an appointment can move by less than its length, and keeps the slots both times share for the new one. An absence counts every visit it touches, also one that began before it. W2 shows the rest of an appointment's time as a continuation of it (`DeskWeekSlotDto.continuation`, "Continues"), no longer as free. `isDatabaseBusy` also takes a deadlock (40P01) as busy (503 `PRACTICE_BUSY`), as a guard behind the lock order. Tests: the rule's spec (100 %), `TimeHolds` with mocks, and on real databases (`booking-duration.int-spec.ts`): a visit of 45 minutes on a grid of 30, a buffer into the next slot and past the last one, a cancel, a move by half its length, two bookings of overlapping times at the same moment (one wins), the team's week and cancel.

From the security review, which blocked it for one high finding and found no way to book a doctor's time twice: the public free times read every slot of the range and ran the rule once per start, which costs the square of a doctor's slots and blocked the event loop for seconds (five doctors on a grid of 5 minutes, 42 days). Now `freeStartsOf` makes one pass per doctor from its last slot back, in milliseconds (42 days of ten doctors on a grid of 5 minutes in well under a second, which a test asserts, and another checks it against the rule start by start); it reads only the doctors whose rules offer the service, one query after the other; and at most four answers are made at once per practice and instance (429 beyond, `FREE_TIMES_AT_ONCE`). A slot without a rule, which keeps a cancelled appointment's history inside an absence or outside new hours, is no working time for a visit; a buffer holds it, so that the time stays free should it be working time again. The migration is one that the release before can run on: a trigger fills `ends_at` from the slot when a booking names none, and the database frees the time with a cancel (`appointments_release_on_cancel`: every slot the appointment held, and its first slot when it names nobody), whichever code cancels; a test plays the release before on the new schema. What waits for slot locks takes them in the order of their starts: a cancel and a reschedule lock the slots the appointment holds first (`lockHeld`), and a doctor's new week takes the advisory lock of the doctor's free times and then the doctor's slots to come, in order; a booking still never waits. Under the lock `take` applies the rule again, and the start keeps the rule that offers the service (BR-08); `hold` books only free slots and ends the transaction otherwise. Open: a booking whose first doctor is partly taken keeps those slots locked while it tries the next one, so that two bookings with shared slots can both get 409 (a savepoint per doctor would release them); a buffer that runs past a doctor's last slot keeps free only the slots that exist, so hours extended into it later offer that time again (keeping the end of the hold, and the free times' run skipping it, would close that); a cap on the length of services patients can book online (RT-100); a deadlock (40P01, answered as busy) is not counted apart in the logs yet.

As built (`6652af8`), part 3 of M04: the team's override of BR-02 and RT-97's correction and copy of a patient the practice keeps. The team books past the practice's limit of upcoming appointments only with a reason (`DeskBookingDto.limitOverrideReason`, up to 500 characters): sealed with the practice's data key and bound to the row and field (`appointment:<id>:limit-override-reason`), kept in `appointments.limit_override_reason_encrypted`, shown in the team's details (W6) and in the copy, never to the patient, and audited apart (`appointment.book_by_practice_over_limit`); within the limit a reason is not kept. The reason is part of the request's keyed hash, as a patient's note is. W7 asks for it when the API answers `BOOKING_LIMIT_REACHED` and then books "anyway". The team corrects a patient without an account (`PATCH …/desk/patients/{patientId}`, GDPR Art. 16): what is left out stays, a null phone removes it, the insurance is checked against the practice's rules when it changes, all under the row's lock as the person's own change (B01); a profile of an account is 409 `PATIENT_HAS_ACCOUNT` (the person changes it through the account), and so is a child's (FA01, its guardian's); a change of the name, the date of birth or the number that makes the profile match another patient asks first, as W7's add (`PATIENT_MAY_EXIST`, `confirmDuplicate`); audited `patient.update_by_practice` and `patient.update_by_practice_despite_match`. W8's record has `hasAccount` and an "Edit details" form for such a profile, which names an empty required field itself instead of sending it. An admin exports everything the practice keeps about one patient as the person's copy (`GET …/desk/patients/{patientId}/export`, Art. 15, five a minute): the profile with the whole insurance number, and every appointment with the patient's note and the team's reasons, a doctor named only with a public profile (BR-24); audited `patient.export` and `appointment.export` per appointment; the web saves it as a JSON file and keeps it in no cache, and the admin checks it before handing it over. `patients.added_by_id` names the team member's account that added a profile without an account (RT-97), backfilled from the audit log; its check (`relationship <> 'SELF' OR user_id IS NOT NULL OR added_by_id IS NOT NULL`) narrows what the release before this one writes, so it follows one release later with the same backfill first (expand, then contract). Erasing such a patient waits for the retention periods of BR-14 (client and DPO). The log redaction also covers `limitOverrideReason` and `insuranceProvider`. Tests: the booking service's override with mocks, the details' reason, and on real databases (`desk-patient-care.int-spec.ts`): a booking past the limit only with a reason, sealed and audited, which the patient's own view does not show; a correction with a new number found by the search and the old one not, a self-payer dropping the number; a profile of an account, a match unless confirmed, a wrong date, an unknown id; the copy for an admin only, with the whole number, audited. Web: the change's rules, and the dashboard's e2e in both directions (a booking past the limit, a correction and the copy's download, no correction of a profile of an account).

From the security review (approved with fixes, no blocker or major): fixed, a child's profile (FA01, no user of its own either) is its guardian's and not the team's to correct (`PATIENT_HAS_ACCOUNT` unless an own profile without an account); the copy names a doctor only with a public profile, as the patient's own view (BR-24), and the texts no longer call the team's reasons "for the team only": the app never shows them to the patient, but they are part of the person's copy (Art. 15), and the export's hint says to delete the file after handing it over and never to send it by unencrypted e-mail; W7's booking keeps its request, which may hold a reason, in no cache (`gcTime: 0`); tests of the web's own flow (the limit answered, then the same key with a reason), a replay, another reason with the same key (`IDEMPOTENCY_KEY_REUSED`), a child's profile, and a doctor refused the export. Open, in RT-97: a correction keeps no trace of the old values (a revision with them sealed, for an admin to undo a correction on the wrong profile, follows with the audit view); for a patient with an account the copy holds what the practice keeps, not the account's own data (the platform's `/me/export`, BR-14); whether the treating doctor's name belongs in the copy without a public profile is the DPO's decision.

### M05 — Dashboard: today, calendar, appointments and patients

**Commit:** `feat(web): add dashboard today, calendar and appointment handling` · **Depends on:** - · **Owner:** backend-engineer and web-engineer

Scope: `GET …/appointments` (staff, filters, cursor); `GET …/patients?query` with normalised Arabic and Latin search (reads audited); booking for a patient, including a patient profile without an account; screens W1, W2, W5, W6, W7 and W8 with list virtualisation.

From B03: a staff cancel with a reason, which is the first way to free a slot without SQL and stands before any go-live (RT-93); `/check-in`, `/complete` and `/no-show` (BR-11) with `NO_SHOW` before the start → `INVALID_STATUS_TRANSITION`. These take the patient's row lock too, as everything that changes a person's appointments does. The reader of the patient's note (RT-93) comes with W6.

Acceptance: the status-transition matrix passes; "سارة" is found with and without tashkeel; staff reads write audit events; Playwright and axe at 1280 and 1440 px in `ar` and `en`.

As built (`aadecdd`), the team's day, the user's cut of 2026-11-10 ("Termine heute, einchecken, absagen, nicht erschienen"): the practice's side of an appointment has its own path, `/practices/{practiceId}/desk`, because a person can be a patient of a practice and on its team, and the interceptor admits one capacity per route, so the path says in which one a person acts. `GET …/desk/day?date` answers a day of the practice's calendar, today when left out: its appointments in the order of time (at most 500, then `truncated`), the counts of the whole day, the free times still to come and the next one, and `today` and `now` by the clock of the API. `GET …/desk/appointments/{id}` answers one appointment with the patient's note (the reader of RT-93), the account's address, the phone, the date of birth with the age and the insurance provider. Every read of the team writes an audit event per appointment it shows (`appointment.list` in one statement, `appointment.read` for the details), every applied change one of its own. `POST …/check-in`, `/complete`, `/no-show` and `/cancel` follow the matrix of `desk.rules.ts`: BR-11 only on the appointment's day and `NO_SHOW` from its start; BR-04 a cancel of a booked appointment at any time with `cancelReason`, sealed like the note and shown to the team only, which frees the time. A retry of a change that is there already answers alike and writes nothing, and each change waits for the patient's row lock in `AccountTransactions`. The columns `checked_in_at`, `completed_at` and `cancel_reason_encrypted` have a CHECK that ties them to the status. On the web: the dashboard's own frame (the practice's name, the way through the dashboard, who is signed in and in which role, the language, signing out, "Powered by MediBooker"); W1 with the four figures of Figma and the day's table, check-in or completion on its row, and the day before and after; W6 as a drawer with the patient, the note, the changes and the cancel dialog, which says that the patient is not told yet and shows the phone; signing out after 15 minutes without activity with a warning a minute before, by timers that activity in any tab of the dashboard starts again, without reading a clock or storing anything (03 §5).

From the security review (approved with fixes): the sign-out of an open tab does not cover a closed one, so the API ends a session with both factors whose refresh token is more than 30 minutes old (ADR 0004), and the dashboard asks the API on activity at most every five minutes. A cancel of an appointment that the patient cancelled or moved answers `INVALID_STATUS_TRANSITION`, so that the team never tells the patient of a cancel that did not happen; a retry of a change is audited as a read of its row; and a list adds an audit row for an appointment only when the same person did not list it within the last five minutes, so that a page refreshing on focus does not bury the reads that matter. Open for PR01: the export of the three new columns and of the reason, which the patient does not see, and the right of access to it (GDPR Art. 15) for the data protection officer to decide; retention of attendance with BR-14.

- **Moved:** the calendar (W2), the appointment list with filters (W5), the patients with Arabic and Latin search (W8) and booking for a patient (W7) → the rest of M05; telling the patient of a cancel by the practice (N04, S03) → N01; live updates and the toast of W1 → RT01; a reschedule by the practice → with W7.

As built (`0ab8005`), the team's lists, the second part of M05 ("Mach weiter", 2026-11-11): `POST …/desk/appointments/search` (W5) answers the appointments of some days, a week from today when left out and at most 92 days, in the order of time, narrowed by doctor, service, status, patient and a search, a page at a time with the API's cursor and a `total` on the first page; the page counts its pages from it and keeps the cursors it met for the way back. A search is the body of a POST that only reads, so that nothing typed is in a URL. `POST …/desk/patients/search` (W8) answers the patients in the order of their names, with the last visit and the next appointment; `GET …/desk/patients/{id}` one patient with the account's address, the end of the insurance number and the five next and five last appointments; `GET …/desk/catalog` the doctors and services for the filters. A search finds a name in Arabic and Latin letters however it was written: `patient-search.rules.ts` folds it to lower case and NFD without Latin accents, tashkeel, superscript alef, madda, hamza and tatweel, and writes ٱ ى ة as ا ي ه, and the database keeps every name folded the same way in `patients.search_name`, written by a trigger with the function `patient_search_name` of the migration, so no writer of a name can forget it (no index yet: a practice's patients are few enough). Every word must be in the name, in any order, each once and at most six; digits of a phone number match in either Arabic digit set, without the zeros in front, so a local 050… finds a number stored as +966 50…, a date of birth in its usual forms, and a whole search as an insurance number only through its blind index. Every patient or appointment a list or a record shows writes an audit row, once in five minutes per person (`patient.list`, `appointment.list`), and every record read `patient.read`. W5 finds its patients in the same statement as its appointments, so a wide search leaves none out. Both searches allow 60 a minute per route and address. On the web the dashboard's frame gains Appointments and Patients; W5 groups the rows by day in the table of W1, and W8 opens a record in a drawer whose appointments open their own; an avatar shows the bare first letters, of a family name the one after its article ال.

From the security review (approved with fixes, no blocker): fixed, the three majors: a search folded every stored name once per word and again for its count, so 33 repeated words took 27.5 s at 50,000 patients against a pool of three connections (now the stored, folded name, each word once and at most six, a count on the first page only, and the stricter limit); a cursor past the end told the `total` without a row shown and so without an audit row (now a total on the first page only); a search travelled in the query string, against health-data-security (now the body of `POST …/search`, which the e2e tests prove: no URL holds what was typed). Fixed, three minors: a search for the year 0 answered 500; the appointments a record shows wrote no audit row; W5 left out the patients after the first 1,000 a search found. Open minors: a guessed full insurance number is confirmed by a hit (the stricter limit slows it; a check of the number's format per market and an audit row per number search follow); the e-mail of the record follows BR-14 once accounts can be deleted.

- **Moved:** booking for a patient and a profile without an account (W7, "Add patient") and the calendar (W2) → the last part of M05; the family column of W8 → FA01.

As built (`09fc376`), booking for a patient, the third part of M05 (W7, "Mach weiter"): the team books on the phone and at the desk. `GET …/desk/availability` and `GET …/desk/free-times` answer the free days and times as the public routes do, through the same service with another audience (`FreeTimesAudience`): every active service, also one patients cannot book online, every doctor by name, and from now on, without the lead time patients keep (`practiceBookableWindow`), up to the same horizon. `POST …/desk/appointments` books a time for a patient of the practice with an `Idempotency-Key` (`AppointmentsService.bookAsPractice`): the locks, the choice of the slot, the key, BR-01, BR-02 and BR-25 are the patient's own booking's; the service must allow the patient's insurance (`isServiceBookableByPractice`); the answer is the row as the desk shows it; audit `appointment.book_by_practice`. `POST …/desk/patients` adds a patient without an account with what the practice asks of every patient (BR-10, the number sealed and blind-indexed as at a join; audit `patient.add_by_practice`): such a profile is the person's own and has no user yet, so the migration `20261111170000_patient_without_account` drops the check of B01 that every own profile has an account; the partial unique index still allows one own profile per account. The catalogue also names the practice's insurance rules for the form. On the web W5 has "Book for patient" and a patient's record "Book an appointment" for that patient: one wide dialog with the patient (search, or a new patient without an account), service, doctor, a week of the 42 days with free times, the times of the chosen day, a summary and the booking; its errors in the team's words. Also fixed: after a change of the team the searches of W5 and W8 were not read again, because a POST's query key starts with its method (`isDeskQueryOf`).

From the security review (approved with fixes, no blocker or major): fixed, a person added twice, which split a history and counted BR-02 and BR-25 twice (now 409 `PATIENT_MAY_EXIST` for the same name and date of birth or the same insurance number, and "Add anyway" sends `confirmDuplicate`, audited as `patient.add_by_practice_despite_match`); stricter limits for booking (30 a minute per route and address) and adding a patient (20); the dialog's search and new patient leave the client's cache when no one shows them; one helper seals and indexes an insurance number for the join, the desk and the search. Open, in RT-97: correcting, erasing, exporting and deleting a patient without an account, the provenance column, and how FA01 lets an account take such a profile over.

- **Moved:** the calendar (W2) → the last part of M05; the team's override of BR-02 with an audited reason → M04; an account taking over a profile the team added → FA01; telling the patient of a booking by the team → N01.

As built (`e13b020`), the calendar, the last part of M05 (W2, "Mach weiter"): `GET …/desk/week?providerId&from` answers seven days of one doctor, from today when left out: every slot in the order of time with the appointment that holds it (a cancelled one holds none, so its time shows free again) and the doctor's absences, in which no slot exists, with their reason. Every appointment shown writes an audit row as a list does. On the web the dashboard's frame gains Calendar after Today; W2 shows a row per start time of the week and a column per day the doctor works or is away (`calendar-view.ts`, which compares wall-clock times of the practice's zone through `instantClock`): an appointment in the colour of its status, which opens W6, a free time with its minutes, a blocked one, and an absence with its reason; a doctor to choose, the week before and after, and the colours explained. A cell's name is its text and its time, which axe asks for (label in name).

From the security review (approved with fixes, no blocker or major): the week names of an appointment only who, what and its status (W6 reads the rest by its id), stops at 2,100 slots and says `truncated`, as the day does, and leaves out a free slot without a rule, which only keeps a cancelled time's history; a day of the desk outside the years 1900 to 2199 answers 400 instead of the database's 500 (W1, W2, W5); a doctor's week waits for its own answer instead of standing under the next doctor's name.

- **Moved:** all doctors in one grid, the day view and booking from a free cell (W7 is reached from W5 and the record) → after the pilot's feedback; "Working hours" and "Generate times" of Figma → M02 and M04, which bring the rules and blocked times.

## Notifications

### N01 — Appointment e-mails, reminders and preferences

**Commit:** `feat(notifications): add appointment e-mails and reminders` · **Depends on:** - · **Owner:** backend-engineer, web-engineer and mobile-engineer

Scope:

- E03–E07 queued with `NotificationOutbox.enqueue(tx, …)` inside the transactions of B02 and B03 (booking, cancel, reschedule, status changes); reminders (BR-13) as outbox rows scheduled from the `Clock` in elapsed hours, sent when the poller finds them due.
- Reminder consent per practice (ADR 0005 §1.3, D8): `reminder_consents` in the practice schema (user, text version, given, withdrawn), off by default in every practice; `GET`/`PUT /practices/{practiceId}/me/reminder-consent`.
- `GET`/`PATCH /me/notification-preferences` (platform, BR-21: channel per message type; it never returns `SMS_NOT_ENABLED`); `GET`/`PATCH …/settings/notifications` (practice). At send time the channel resolver combines the practice's `appointmentChannels`, the account preference and the practice's reminder consent, and falls back to e-mail.
- Screens W21, PW12 and 29 (e-mail column, consent per practice); the `api-contract` rows of both preference endpoints and the new consent endpoint. Messages to managers of a managed patient come with FA01.

Acceptance: one message per recipient and event; a committed booking always has its outbox row and a booking rolled back after the enqueue has none; reminders only with that practice's consent: consenting in A does not enable reminders from B, and withdrawing in A cancels A's queued reminders; reminders at `reminderHoursBefore` elapsed hours before the start, also across the DST fixtures; the due reminders of a `SUSPENDED` practice wait and are cancelled if their appointment has passed; a locked preference → `NOTIFICATION_PREFERENCE_LOCKED`; a test proves templates contain no health fields.

From the security review of the real mail server (2026-11-06), for both outboxes: a hard deadline per message, because the timeouts only measure silence and a stall costs 30 seconds per row; a lease per row before sending, because a batch of 20 can outlast the five minutes and another instance would send again; ending a run on a failure of the server (`ETIMEDOUT`, `ESOCKET`, `ECONNECTION`, `EDNS`, `ETLS`, `EAUTH`) and giving the other rows back, so a wrong password costs one login and not all five attempts of every due row; `FAILED` at once on a permanent rejection (`EENVELOPE` with `permanent`); the row id and the attempts in the log line, and one error line when a row goes to `FAILED`; shutdown waits for the current row; at-least-once delivery recorded here: a server that took a message and then stayed silent gets it again. Also a no-reply sender or a footer, because replies land in the real mailbox (RT-91).

### N02 — Push notifications

**Commit:** `feat(notifications): add push notifications for the patient app` · **Depends on:** D10, U8, U9 · **Owner:** backend-engineer and mobile-engineer

Scope: `device_tokens` in the platform database (encrypted); `POST`/`DELETE /me/devices`; the push adapter for the chosen provider; N01–N06 payloads with type and IDs only (`practiceId` included for routing); deep links after sign-in; screen 28; development builds (Expo Go has no remote push).

Acceptance: tokens are deleted on sign-out and after 60 days unused; a payload snapshot contains no health data; a deep link without a session leads to sign-in first and opens the practice named in the payload.

### N03 — SMS channel and phone verification

**Commit:** `feat(notifications): add SMS channel and phone verification` · **Depends on:** D10 · **Owner:** backend-engineer, mobile-engineer and web-engineer

Scope:

- Phone verification (S05) on the account: `users.phone` and `phone_verified_at` in the platform database, one verified number per account (the later sign-in identifier of ADR 0004 #3); patient profiles keep only a contact phone (ADR 0005 §1.3). Hashed codes valid 10 minutes, rate-limited per number and account.
- The `SmsSender` adapter; the channel resolver of N01 gains SMS with e-mail fallback; S01–S04; the sender name in W21.
- Delivery receipts at `/api/v1/public/providers/{provider}/…`: the provider signature is verified before any lookup; the practice is found through `provider_messages` (provider message id, practice id, created at; on the health allowlist, kept 30 days), written when the SMS is handed to the provider; a callback opens at most one practice client through `runInPractice`, has a named throttler and is listed in `PUBLIC_OPERATIONS` with its reason.
- `SMS_NOT_ENABLED` only from practice-scoped operations that request SMS explicitly (the admin's test send with `channel: SMS` in W21); the `api-contract` rows change accordingly.

Acceptance: without a verified phone or a connected provider the message goes by e-mail; English SMS use GSM-7 and fit 160 characters; Arabic SMS fit 134 characters; phone numbers never appear in logs; an unsigned or unknown callback opens no practice client; `PATCH /me/notification-preferences` never answers `SMS_NOT_ENABLED`.

## Records, family, realtime, privacy

### R01 — Clinical notes

**Commit:** `feat(records): add versioned clinical notes` · **Depends on:** D13 · **Owner:** backend-engineer and web-engineer

Scope: `ClinicalNote` in the practice schema with append-only versions (`UPDATE` and `DELETE` revoked through `app_role()`), `ENTERED_IN_ERROR` with its revocation event for `revocation_journal`, encrypted body and visibility (BR-16); endpoints per the `api-contract` skill; `note.created` and `note.amended` to `practice:{practiceId}:doctors` from RT01; screens W6 and W10.

Acceptance: only doctors write notes; the practice app role cannot `UPDATE` or `DELETE` note versions; marking a note entered in error writes a `revocation_journal` entry; receptionist access follows the practice setting; patients see `SHARED` notes only.

### R02 — Attachments, logo and staff photos

**Commit:** `feat(records): add attachments with pre-signed upload and scanning` · **Depends on:** D9, D15 · **Owner:** backend-engineer and devops-engineer; security-reviewer reviews

Scope: on the port of F09 ([ADR 0015](../adr/0015-object-storage.md)), which signs uploads for at most 5 minutes, write once, and keeps a container per practice; the region of the account per market (RT-95); upload and download routes and the table of attachments; size and content type checked after the upload, before the file is visible, because a SAS cannot bind them; downloads as attachments with the checked content type, because a SAS cannot add `nosniff`; CORS on the account and `connect-src` in the CSP for the browser's upload; quarantine and lifecycle rules for uploads that never finish; `STORAGE_PROVIDER` required in production; the magic-byte allowlist; a ClamAV worker; image re-encoding without EXIF; signed downloads, each audited; the same pipeline for the logo (M01) and staff photos (M03); screen W11.

Acceptance: an EICAR file is quarantined; SVG or HTML → `FILE_TYPE_NOT_ALLOWED`; EXIF is stripped; files stay invisible until `CLEAN`; download URLs are short-lived; a download URL requested for another practice's attachment id → 404; audit rows are written. From the security review of F09: an object with `copied` is deleted and refused before any check; keys are built from ids only (`attachments/<uuid>`) and download names are fixed, never the patient's file name; download types only from the BR-17 and logo allowlist; after the checks the blob's headers are rewritten to the checked type and its metadata cleared; measured on the user's Azure account that a copy from the same account without a source signature is refused.

### R03 — Patient record views

**Commit:** `feat(records): add patient record read model and views` · **Depends on:** - · **Owner:** backend-engineer, web-engineer and mobile-engineer

Scope: `GET /practices/{practiceId}/patients/{id}/record` (staff, audited) and `GET /practices/{practiceId}/me/patients/{id}/record` (`SHARED` items only); screens W9–W11, PW10 and 19–21.

Acceptance: every staff read writes an `AuditEvent`; patients see only `SHARED` items; another patient's record → 404; the document viewer is sandboxed.

### FA01 — Family accounts

**Commit:** `feat(family): add family links, guardian declarations and invites` · **Depends on:** D12 · **Owner:** backend-engineer, web-engineer and mobile-engineer

Scope: `FamilyLink` (BR-19) and `family_invitations` in the practice schema; managers get an index row with capacity `PATIENT` through the integration outbox; the family-link branch of `@PracticeScoped('id', { patient: true })`; invitations (hashed, 7 days, link `…#practice=<id>&token=<token>`, `POST /practices/{practiceId}/family-invitations/accept` with the token in the body) through `@PracticeScoped('id', { invitation: 'family' })`; every `patientId` checked against active links; a revoked link writes its revocation event for `revocation_journal`; messages about a managed patient go to every active manager (BR-20, moved here from N01); the age-of-majority job per practice through `forEachPractice` with its `practice_job_runs` claim; screens PW11, 14, 24 and 25.

Acceptance: IDOR tests on every endpoint that takes a `patientId`; adults are linked only after they accept; every invitation failure gives the same 404 without a client; guardian access ends after the configured age plus the notice period (`FixedClock`); a manager's `GET /me/appointments` includes the managed patient's practice, and a link revoked in B while the manager's index row is still active removes B's managed-patient items (`fanout.int-spec.ts`); a notification about a managed patient reaches every active manager and no revoked one; a revocation writes a `revocation_journal` entry.

### RT01 — Realtime dashboard

**Commit:** `feat(realtime): add Socket.IO gateway and live dashboard updates` · **Depends on:** - · **Owner:** backend-engineer and web-engineer; security-reviewer reviews

Scope: the Socket.IO gateway with the access token verified at the handshake; server-assigned rooms `practice:{practiceId}:staff`, `practice:{practiceId}:doctors` (note events) and `user:{userId}`, joined through `runInPractice` after the same membership and status check as `@PracticeScoped` (ADR 0005 §10); every payload carries `practiceId` and IDs only, with event types exported from the api-client; every `REALTIME_RECHECK_SECONDS` (30) and at token expiry the gateway checks each socket's session, membership (expiry included) and practice status again; the web keeps one connection per session, invalidates queries and announces through an `aria-live` toast; a new booking enters the list with GSAP Flip. A single API instance; the multi-instance adapter comes with OPS01.

Acceptance: clients cannot join rooms themselves; under concurrent emits for A and B, a socket in A's room never receives B's event; a contract test proves payloads contain `practiceId` and IDs only; the socket disconnects on token expiry, revocation, a disabled or expired membership, and when its practice leaves `ACTIVE` (`SUSPENDED`, `MOVING`, `DEPROVISIONING`), at the latest one recheck later under fake timers; the toast appears without a reload within Playwright's default expect timeout.

### PR01 — Data export and account deletion

**Commit:** `feat(privacy): add data export and account deletion` · **Depends on:** D8, D11 · **Owner:** backend-engineer; security-reviewer reviews

From the security review of B02: D11 names `appointments`, `idempotency_keys` and the audit rows. `appointments` hold their patient with `ON DELETE RESTRICT`, so erasure (BR-14) anonymises; the note goes with the practice's data key or by clearing its column. From the review of B03: the export and erasure cover `cancelled_at`, `cancelled_by_id` and `rescheduled_from_id`, whose `ON DELETE RESTRICT` means newest first or anonymising.

Scope:

- `POST /me/exports` and `GET /me/exports/{id}` (replacing `GET /me/export` in the `api-contract` and `health-data-security` skills): an asynchronous job (`account_exports`) with one step per practice of the index, each step through `runInPractice` with the caller's own and managed patients read from that practice's database, each step's part encrypted; the export is complete only when every practice has delivered; download through a short-lived signed URL (R02 storage).
- `DELETE /me`: deactivate at once, revoke all sessions and delete the user's device tokens, account tokens and notification preferences (platform); a saga (`account_deletions` with one step per practice, through `runInPractice`) unlinks the account from patient profiles and family links in each practice database and stops its notifications, while the records stay for each practice's retention duty (BR-14); each finished step deletes that practice's `practice_access` rows of the user; the platform account is anonymised after the platform retention period, once every step has finished.
- Retention periods as configuration, including those of `account_exports` and `account_deletions` (ADR 0005 §1.1), and of past slots and provider absences, which nothing deletes yet and whose `ON DELETE RESTRICT` blocks erasing a staff row (review of P05).

From the security review of A01 to A03: purge ended sessions, used tokens and sent outbox rows; `users`, `account_profiles`, `sessions`, `account_tokens`, `account_consents` and `account_notifications` are part of export and deletion; decide what `user:<id>` in `platform_audit_events` means after a deletion.

Acceptance: the export contains only own and managed data from every practice of the index; a family link revoked in a practice while the index row is still active keeps the managed patient out of that practice's part; when two practices are exported concurrently, each part's `practiceId` matches the `practice_identity` its step read; a practice that is not `ACTIVE` or behind the schema keeps its step pending, and the export completes after it returns; each deletion step is idempotent (run twice, same result); after deactivation no device token, account token or notification preference of the user remains, and after each step none of its `practice_access` rows for that practice; a failing step retries with backoff and raises an alert; the user row is anonymised only after every step finished; audit events are written in both databases; `grep -n 'GET /me/export' .claude/skills/health-data-security/SKILL.md .claude/skills/api-contract/SKILL.md` finds nothing.

## Release and operations

### REL01 — Mobile build and release pipeline

**Commit:** `ci(mobile): add EAS build profiles, Maestro flows and releases` · **Depends on:** D6, U9, U10 · **Owner:** devops-engineer and mobile-engineer

Scope: the EAS project with final identifiers; credentials stay in EAS; `eas-build.yml`; `node` and `pnpm` pinned per profile; Maestro flows register → verify → book → cancel; verified App Links and Universal Links for token-free paths (`/.well-known/assetlinks.json` and `apple-app-site-association` served by the web); EAS Update and `runtimeVersion` only after the DPO's approval; the CycloneDX SBOM per release; the documented step for raising `minimumSupportedVersion`.

Acceptance: preview builds install on test devices; the Maestro flow passes in `ar` and `en`; OTA updates (if approved) ship only for JavaScript-only changes; each release carries its SBOM.

### OPS02 — Practice backups, restore and offboarding

**Commit:** `feat(db-migrate): add per-practice backup, restore and offboarding` · **Depends on:** - · **Owner:** devops-engineer and backend-engineer; security-reviewer reviews

Scope (ADR 0005 §4.7, §5 and §8; every command writes the operator audit of ADR 0005 §5.2):

- `medibooker-db backup <practiceId> | --all`: daily for every status that holds data; `pg_dump --format=custom` as the practice owner, a manifest with row counts and per-table checksums, encrypted with AES-256-GCM under the practice's own backup key (`provision` gains the key step, `backup_key_ref`; a rerun adds it to existing practices), the key id in the file header, written through a `BackupTarget` port (a local directory in local and CI; object storage in the practice's region from OPS01); bounded concurrency (`BACKUP_CONCURRENCY`).
- `medibooker-db restore <practiceId> --backup <id> [--inspect]`: decrypts into a temporary file and verifies the authentication tag before `pg_restore` reads it; creates `practice_<id32>_r<timestamp>` through `createPracticeDatabase()`, so only A's app role can connect; restores; runs `migrate deploy` and writes `schema_version`; checks `practice_identity` and the manifest; re-applies the `revocation_journal` entries newer than the restore point, deactivates the memberships the index shows as removed after it and rebuilds A's index rows with a version reset, resets A's saga steps that finished after it, and copies newer `audit_events` from the old database when it is readable; then `route_version` + 1 and `RESTORE_REVIEW`, or with `--inspect` no routing. The runbook in `docs/dev/` produces incident dumps from a temporary PITR cluster.
- `medibooker-db practice suspend|resume <practiceId> --reason <text>` (resume also ends `RESTORE_REVIEW`).
- `medibooker-db move <practiceId> --cluster <id>` (ADR 0005 §5.4).
- `medibooker-db rotate-credentials <practiceId> | --all [--owner]` (ADR 0005 §4.7).
- `medibooker-db deprovision <practiceId>` in resumable steps (ADR 0005 §5.5): status `DEPROVISIONING` and index rows inactive; `CONNECT` revoked and sessions terminated after `PUBLIC_ROUTE_CACHE_MS`; the final export (dump, structured export and the files under the practice's storage prefix, encrypted with a key per export) recorded in `practice_exports`, with `GET /api/v1/me/practice-exports` and `POST /api/v1/me/practice-exports/{id}/download-url` for the recipients (fresh MFA, short-lived signed URL, audited as `PRACTICE_EXPORT_DOWNLOADED`, approval reference); `--finalize` after `drop_after` destroys the keys first, then drops the database, both roles, the secrets, the backups, the export, every object version and delete marker under the prefix, and the practice's `practice_access`, `practice_job_runs` and `revocation_journal` rows, and sets `FINALIZED` and `purged_at`.
- The migrate image gains `postgresql-client-18` from PGDG ([07 §1](07-docker-ci-cd.md#1-images)); `pg_dump` and `pg_restore` run through the `PgTools` port.
- `tenancy/restore.int-spec.ts`, `tenancy/move.int-spec.ts`, `tenancy/rotation.int-spec.ts` and `tenancy/deprovisioning.int-spec.ts`; the runbooks in `docs/dev/` for restore (including the PITR path and dropping finalized practices after a cluster PITR), move, rotation and offboarding.

Acceptance:

- A backup of A restored as a new database matches the manifest and has the same `practice_identity`; B's app role gets `permission denied for database` on it, routed and with `--inspect`; after the routing switch the API serves the restored database to A's admins only (`RESTORE_REVIEW`), and to everyone after `practice resume`; B's data and connections are untouched.
- A membership removed, a family link revoked and a consent withdrawn after the backup point are still removed, revoked and withdrawn after the restore; a membership added after the restore point works on the next request; a deletion saga step that finished after the backup point runs again.
- The backup file does not start with `PGDMP`, and `pg_restore --list` on it fails; decryption with a wrong key fails authentication; decryption with the right key yields an archive that `pg_restore --list` accepts; a backup of a key version older than the current one still restores.
- A write during `move` gets 503 and is not lost; the moved database has the same identity, checksums, ACL and locale provider; the old database refuses A's app role.
- After `rotate-credentials`, the old password is refused, requests keep answering 200 and a request in flight completes.
- After step 1 of `deprovision`, signed-in requests to A answer 404 at once and public ones after `PUBLIC_ROUTE_CACHE_MS`; a client cached before answers 503, never data.
- `--finalize` before `drop_after` is refused; afterwards `psql -lqt` lists no database of A, `SELECT rolname FROM pg_roles WHERE rolname LIKE 'practice_<id32>%'` returns nothing, a versioned listing of A's storage prefix is empty, no `practice_access`, `practice_job_runs` or `revocation_journal` row of A remains, a retained backup file of A can no longer be decrypted, the tombstone shows `purged_at`, and `practice:create` with A's old slug answers `PRACTICE_SLUG_TAKEN`.
- Every command left `platform_audit_events` rows before and after it ran; `--finalize` and the routed restore without an approval reference are refused outside `local` and `ci`.

### OPS01 — Deployment to the chosen hosting

**Commit:** `ci(deploy): deploy API and web to the selected region` · **Depends on:** D4 revisited (option A, public since 2026-11-04; recommendation C before the first real practice data), D8, D9 · **Owner:** devops-engineer; security-reviewer reviews

Scope:

- Infrastructure as code for the chosen provider and region: the platform database (with high availability) and a PostgreSQL 18 cluster for practice databases on a private network, point-in-time recovery and encrypted backups, `hostssl` only with `scram-sha-256` and `ssl_min_protocol_version = 'TLSv1.2'`, the server log settings of ADR 0005 §4.10 with an in-region log sink kept at most 30 days, and `autovacuum_max_workers` and `autovacuum_naptime` sized for the number of databases.
- `medibooker-db cluster bootstrap <id>`: the cluster roles (`platform_owner`, `platform_app` as a group with the login roles `platform_app_a` and `platform_app_b`, `medibooker_provisioner` with `createrole_self_grant = 'set'`), after checking that the managed service lets a non-superuser role create databases and roles, set `createrole_self_grant`, and receive `ADMIN` on the roles it creates (D9); `CONNECT` revoked from `PUBLIC` on the platform and maintenance databases where the provider allows it; the CA stored behind `ca_secret_ref`; the cluster registered in `database_clusters` with `tls_mode: verify-full` and its measured database limit.
- The secret-store adapter for the `SecretStore` port: four secrets per practice; the API identity reads app secrets and field keys, the migration runner identity owner secrets, the backup identity backup keys, and only lifecycle tasks the provisioner reference. Scheduled credential rotation (`rotate-credentials --all`, the platform's a/b switch by redeploy) and rotation as the first runbook step on a suspected leak.
- The connection budget per cluster (ADR 0005 §2.3) with `PRACTICE_APP_CONNECTION_LIMIT` and `PRACTICE_OWNER_CONNECTION_LIMIT` per environment, recorded in ADR 0010 and applied with `roles reconcile`; the migrate task's size from F05's measurement. PgBouncer only if the budget requires it, with the authentication and pool settings of ADR 0005 §2.4, after rerunning `connection-manager.int-spec.ts` through it.
- Deploy order in `deploy.yml` (OIDC, the task identity recorded as operator principal): `migrate platform`, then the practice runner as a one-off task in the region, then API and web by digest, then `verify` and the smoke test; no task log is streamed into Actions. The provisioning job wired to `practice:create`; the daily per-practice backup with OPS02's tooling; a monthly restore of a rotating sample of production backups into an isolated restore cluster in the region, and a quarterly PITR drill per cluster that records the measured RTO (ADR 0005 §8).
- `medibooker-db break-glass open|close` (ADR 0005 §9.4): a `SELECT`-only login role with `VALID UNTIL`, statement logging for that role (where the provider needs `pgaudit` or a parameter grant, a D9 criterion), audit rows in both logs, a scheduled `close --expired` sweep that terminates sessions at expiry; the statement log stored as health data.
- An edge proxy with TLS 1.2+, HSTS (`includeSubDomains`, `preload` decided here), per-IP rate limits and bot rules for the public page; its access log records the route template or drops the path segments after `/practices/`, truncates client addresses, and holds no query strings or cookies (since B07 a query of free times names a service, a doctor and a day of a signed-in account); it sets `X-Request-Id` itself, replacing any client value ([02 §4](02-api.md#4-request-pipeline-and-core-abstractions)); API and web reachable only through it.
- The e-mail provider's bounce callback through the `provider_messages` mechanism of N03; the runbooks for `MIGRATION_STATE_UNKNOWN` (decided with `verify`), break-glass and the PITR restore; the Socket.IO adapter if more than one API instance runs, with TLS to its store.
- Monitoring and alerts: runner failures and `verify` drift; practices behind `PRACTICE_SCHEMA_REQUIRED` or outside `MARKETS`; a database ACL other than owner and app role; backup age per practice and restore-drill results; connections against `max_connections` and per role against `CONNECTION LIMIT`; transaction-ID age (`age(datfrozenxid)`) per database; size per practice database and cluster disk; long-running and idle-in-transaction sessions; WAL archiving failures; relay lag and the oldest due outbox row; stuck saga steps; client creations, evictions and `acquire()` waits per instance; 503 rate per practice; 5xx spikes; latency (p95 per route template); uptime checks of the public page, the API and the web; failed logins; refresh-token reuse. The practice id is a label only on per-practice alerts; the others use top-k, so the number of series stays bounded.

From the security review of the empty start (2026-12-01): until OPS01 only `APP_ENV` (local, ci) and `SECRET_STORE=dev` keep demo data out of an installation, and the production compose file still sets both. So the deployed stack has no `seed` service and no `demo` profile, and the menu of a deployed installation offers neither "Demo-Daten einspielen" nor "Demo-Konten mit Passwörtern anzeigen" (pinned in `actions.test.ts`). The seed and `db:demo-accounts` refuse to run when the registry holds a practice other than the demo practices. Otherwise one entry would publish two invented practices with bookable times next to the real one, and add seven staff accounts.

From the security review of A01 to A03: shared throttler storage, because the limits multiply with instances; an alert when the nightly deletion of unconfirmed accounts fails, and a command that re-encrypts fields with the newest key, so that an old key can be retired; an alert on a reused refresh token; platform audit rows that allow tracing a wave of attempts; equal work for a known and an unknown address on `register`, `login`, `forgot` and `resend`; the data processing agreement and region of the mail provider (D10).

From the security review of the real mail server: the mail password moves to the secret store with a `_REF` form of `SMTP_URL`, and a rotation step in the runbook; DMARC beyond `p=none` for the sender domain; the menu asks the API which mail server it has, instead of reading the file as compose would. All of RT-91 is settled before real users. From the security review of B01: with several instances only one sweeps the practices for the relay, and job clients get their own cap of creations.

From the security review of B04: the reverse proxy logs no query strings, because moving an appointment asks the public free times with the id of the booked service, under the person's session cookies. From the security review of B02: an alert on bookings per practice and on bursts of refused bookings, whose access lines carry no person (RT-93); the limit of ten bookings a minute per address checked against real traffic, where many people can share an address; with several instances the share of `AccountTransactions` is per instance, like the pool.

Acceptance: a staging deploy from a digest with approval runs both migration steps and `verify`, and its summary shows every practice at the target version; a deliberately failing fixture migration in one staging practice leaves the others migrated, answers 503 only for that practice and raises the alert; a practice created in staging through `practice:create` is provisioned and serves its public page, and its audit row records the authenticated task principal; `pg_stat_ssl` shows `ssl = true` for every API and task connection; the restore sample and the PITR drill pass and are documented; alerts fire in a drill (5xx spike, failed logins, migration failure, an idle-in-transaction session, an archive failure, a practice database whose `CONNECT` is open to `PUBLIC`); a break-glass drill leaves rows in both audit logs and its session is gone at expiry; a forged `X-Forwarded-For` at the edge does not change the rate-limit key, and the edge log holds no practice or patient id; a practice app credential from the secret store cannot connect to another practice database; security-reviewer verdict APPROVE.

From the review of P03: the web stays reachable only through the edge, because on its own port a forged `X-Forwarded-For` opens its own limit (here 8082, on loopback only); `trusted_proxies` and `TRUST_PROXY_HOPS` change together; the edge access log is personal data and needs a retention period; `robots.ts` disallows everything on staging hosts. From the review of P05: no extended TTL or serve-stale on the two free-times routes; edge logs without query strings, because an address with a `serviceId` shows interest in a health service; rate limits per IPv6 /64.
