---
name: api-contract
description: Contract-first API rules for MediBooker v2 — how the OpenAPI spec is produced from NestJS, how the typed client for web and mobile is generated, REST conventions (paths, JSON, dates, enums, pagination, errors, idempotency), backward compatibility for released mobile apps, error codes, realtime event contracts and the initial endpoint catalogue. Use when adding or changing an endpoint, DTO, error code or event, and when consuming the API from web or mobile.
---

# API contract

## Flow

1. `architect` designs the change: endpoint, DTOs, error codes, permissions.
2. `backend-engineer` implements DTOs and decorators in `apps/api`. The OpenAPI 3.1 document is generated from the code and committed as `apps/api/openapi.json`. CI fails if it is out of date.
3. `packages/api-client` is generated from it with Orval (`pnpm generate`, ADR 0012): types, fetch functions, TanStack Query hooks, zod schemas and MSW mocks. Never edit generated files.
4. Web and mobile import only from `@medibooker/api-client`. No handwritten `fetch` calls to the API.

## Conventions

| Topic | Rule |
|---|---|
| Base path | `/api/v1` |
| Paths | Plural nouns, kebab-case: `/appointments/{id}`, `/availability-rules` |
| State transitions | Action sub-resources: `POST /appointments/{id}/cancel`, `/reschedule`, `/check-in`, `/no-show`, `/complete` |
| JSON | camelCase |
| IDs | UUID strings |
| Timestamps | ISO 8601 in UTC with `Z` (`2026-11-04T08:30:00Z`). Date-only values as `YYYY-MM-DD`, interpreted in the practice time zone |
| Enums | UPPER_SNAKE (`BOOKED`, `PUBLIC`) |
| Lists | `GET /x?limit=20&cursor=…` → `{ items: [...], nextCursor: string \| null }`; `limit` ≤ 100 |
| Searches | What a person types to find someone (a name, a phone number, a date of birth, an insurance number) is personal data and never in a URL: `POST /x/search` with the filters, `limit` and `cursor` in the body, 200, reads only; a `total` only on the first page, null after a cursor, so no count comes without a row shown and audited (M05) |
| Errors | `application/problem+json`: `{ type, title, status, detail, code, requestId, params?, errors?: [{ field, code, message, params? }] }`; `type` is `urn:medibooker:problem:<kebab-code>`; the status comes from the catalogue (`common/errors/error-catalog.ts`, ADR 0011) |
| Validation errors | 400 with `errors[]`; field paths in camelCase |
| Conflicts | 409 with a specific `code` |
| Idempotency | `Idempotency-Key` header (UUID) on `POST /appointments` and reschedule |
| Auth | Web: cookies + `X-CSRF-Token`. Mobile: `Authorization: Bearer <access token>` |
| Public endpoints | Only under `/public/...`, read-only, no cookies, explicit `@Public()`, own response DTOs, `Cache-Control: public, max-age=300`, ETag, `Vary: Accept-Language` |
| Language | The server returns codes, not translated sentences; clients translate `code`. Locales are BCP 47 (`ar`, `en`, more later); the user's `locale` is part of `/me`. `Accept-Language` / the stored locale select the language of e-mails and notifications. Names and free text are Unicode (Arabic and Latin) — never assume ASCII. |

## Compatibility (released mobile apps cannot update instantly)

- Inside `/v1`, only additive changes: new endpoints, new optional fields, new enum values (clients must handle unknown enum values with a fallback).
- Never rename or remove fields, change types, or tighten validation of existing fields without a deprecation period that covers the oldest supported app version.
- `GET /api/v1/app-config` returns `minimumSupportedVersion` so old apps can force an update.
- Deprecated fields get `deprecated: true` in OpenAPI and a removal date in the description.

## Error codes

Extend this list; never reuse a code with a different meaning.

`VALIDATION_FAILED`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE`, `RATE_LIMITED`, `JOIN_LIMIT_REACHED`, `INTERNAL_ERROR`, `SERVICE_UNAVAILABLE`, `EMAIL_NOT_VERIFIED`, `INVALID_CREDENTIALS`, `ACCOUNT_LOCKED`, `MFA_REQUIRED`, `SLOT_NOT_AVAILABLE`, `APPOINTMENT_OVERLAP`, `BOOKING_LIMIT_REACHED`, `OUTSIDE_BOOKING_WINDOW`, `SERVICE_NOT_BOOKABLE`, `PATIENT_PROFILE_INCOMPLETE`, `CANCELLATION_DEADLINE_PASSED`, `INVALID_STATUS_TRANSITION`, `SLOT_HAS_APPOINTMENT`, `IDEMPOTENCY_KEY_REUSED`, `RATE_LIMITED`, `NOT_A_MANAGED_PATIENT`, `GUARDIAN_DECLARATION_REQUIRED`, `INVITATION_EXPIRED`, `NOTE_NOT_EDITABLE`, `FILE_TOO_LARGE`, `FILE_TYPE_NOT_ALLOWED`, `FILE_REJECTED`, `FILE_NOT_READY`, `NOTIFICATION_PREFERENCE_LOCKED`, `PHONE_NOT_VERIFIED`, `SMS_NOT_ENABLED`, `VERIFICATION_CODE_INVALID`, `PRACTICE_PAGE_INCOMPLETE`, `CONSENT_REQUIRED`, `AUDIT_EXPORT_TOO_LARGE`, `DOCTOR_WITHOUT_ACCOUNT`, `PICTURE_LIMIT_REACHED`, `PICTURE_TOO_LARGE` (`params.reason`: `BYTES` or `PIXELS`), `PICTURE_NOT_SUPPORTED` (`params.reason`: `NOT_VISIBLE` for a logo that cannot be seen on a light ground).

## Endpoint catalogue (initial proposal)

The roles of the team are capabilities (D17, ADR 0017): **team** is every active member; **planning** is a member with the base role `STAFF` (the practice team) or with practice management; **management** is a member with practice management. A doctor without practice management plans only its own schedule. `@PracticeScoped('id', { staff: 'team' | 'planning' | 'management' })` asks for one of them.

| Method and path | Roles | Purpose | Rules |
|---|---|---|---|
| POST /auth/register | public | Patient sign-up; ASCII addresses only, the same answer for a known address | BR-10 |
| POST /auth/verify-email | public | Confirm the e-mail address, with the token and the password of the account | BR-09 |
| POST /auth/verify-email/resend | public | A new link; the same answer whether the account exists or not | BR-09 |
| POST /auth/login | public | Login, also before the address is confirmed (RT-89); an account with a second factor sends `code` or `recoveryCode` in the same request: without it `MFA_CODE_REQUIRED` and no session, a wrong or used one `MFA_CODE_INVALID` | ADR 0004 §7 |
| POST /me/mfa/totp | team (an active STAFF index row) | Start the authenticator app: secret and otpauth URI; `MFA_ALREADY_ENABLED` when in force, FORBIDDEN without the team | ADR 0004 §7 |
| POST /me/mfa/totp/confirm | any | Put it in force with a first code: ten recovery codes once, and the session replaced with `amr` `pwd` and `otp`, in cookies for a browser and as tokens only for a Bearer client | ADR 0004 §7 |
| GET /practices/{practiceId}/me/membership | team | The own base role, practice management (`managesPractice`, D17) and the doctor the account is (`providerId`, M04), for the dashboard; `MFA_REQUIRED` without the second factor | A04 |
| POST /auth/refresh | refresh token | Rotate tokens | |
| POST /auth/logout | any | Revoke the session | |
| POST /auth/password/forgot, POST /auth/password/reset | public | Password reset | |
| GET, PATCH /me | any | Own account | |
| GET, PUT /me/profile | any | Own details and insurance (D16 option B); 404 until entered; the insurance number only by its end | BR-10 |
| DELETE /me/unconfirmed | any | Delete an own account that was never confirmed; otherwise 409 | RT-90 |
| GET /me/export, DELETE /me | patient | DSGVO export and deletion | BR-14 |
| GET /me/appointments | patient | What is to come across the own practices, soonest first; `unavailablePractices` names the rest with `UNAVAILABLE`, `TIMEOUT` or `LIMIT`; 30 a minute per address | ADR 0005 §9.1 |
| GET /services | public | Bookable services | BR-08 |
| GET /practices/{practiceId}/services; POST …/services, PATCH …/services/{serviceId} | read: team; change: management | W12, W13: every service, also the archived ones (`active: false`, never deleted), with the doctors whose current rules offer it; a name in every language of the practice, a note per language, an icon (`PageIcon`, 30 names), duration, buffer after (0 to 120), referral, online, insurance types; `PUT …/services/{serviceId}/providers` names the doctors who offer it through their working hours; audited | BR-08, BR-26, BR-27 |
| GET /practices/{practiceId}/availability?serviceId&providerId&from&to | any signed-in account with a confirmed address, of a published practice (B07, D19; public until then) | Days with free times (`hasFreeTimes` per day; no counts of booked times); at most 42 days, by default the next 42; `Cache-Control: no-store`; rate-limited, at most two under way per account | BR-03, BR-22 |
| GET /practices/{practiceId}/free-times?serviceId&providerId&date | as `availability` (B07, D19) | Free start times of one day, each only `{ startsAt }`: no slot id, by which two answers could be compared (BR-24); `providerId` only for doctors with a public profile, otherwise grouped as any doctor; `Cache-Control: no-store`; rate-limited, at most two under way per account | BR-03, BR-22, BR-24 |
| POST /practices/{practiceId}/appointments | patient, confirmed (for self), while the practice's page is public (404 otherwise, as for a reschedule, M01) | Book a time: serviceId, startsAt, optional providerId and patientNote; `Idempotency-Key` required; 10 a minute per address, and 429 above the account's share of the connections. The answer's providerId is null unless the doctor's profile is public (BR-24). Staff with patientId follow with M items | BR-01, 02, 03, 08, 09 |
| GET /practices/{practiceId}/desk/day?date | team (both factors) | The team's day: appointments in the order of time (at most 500, then `truncated`), counts of the whole day, free times left, `today` and `now`; an audit event per appointment shown | BR-11, BR-18 |
| POST /practices/{practiceId}/desk/appointments/search { from, to, providerId, serviceId, patientId, status, query, limit, cursor } | team | W5: the appointments of up to 92 days in the order of time, a page at a time, `total` on the first page; an audit row per appointment shown, once in five minutes per person; 60 a minute per address | BR-18 |
| GET /practices/{practiceId}/desk/catalog | team | The doctors and services of the practice, for filters and booking, and its insurance rules for a new patient | |
| GET /practices/{practiceId}/desk/week?providerId&from | team | W2: seven days of one doctor: every slot with the appointment that holds it (a cancelled one holds none; `continuation` for the rest of its visit and buffer, BR-27) and the absences with their reason; an audit row per appointment shown, once in five minutes per person | BR-18 |
| GET /practices/{practiceId}/desk/availability?serviceId&providerId&from&to, GET …/desk/free-times?serviceId&providerId&date | team | W7: free days and times for the team, as the public routes answer them, but every active service and doctor and from now on (no lead time) | BR-03, BR-08 |
| POST /practices/{practiceId}/desk/appointments { patientId, serviceId, startsAt, providerId, limitOverrideReason } | team | W7: book a time for a patient of the practice; `Idempotency-Key`; 30 a minute per address; BR-01 and BR-25 as for a patient's own booking, BR-02 too unless `limitOverrideReason` says why to book past the limit (sealed, for the team only, kept only past the limit, audited `appointment.book_by_practice_over_limit`); the row of the desk; audited (`appointment.book_by_practice`) | BR-01–03, BR-08, BR-25 |
| POST /practices/{practiceId}/desk/patients | team | W7: a patient without an account, with what the practice asks (BR-10); the same name and date of birth or the same insurance number answers 409 `PATIENT_MAY_EXIST` unless `confirmDuplicate`; 20 a minute per address; audited (`patient.add_by_practice`, `patient.add_by_practice_despite_match`) | BR-10 |
| GET /practices/{practiceId}/me/appointments?scope=upcoming\|past&limit&cursor | patient | Own appointments in this practice, with the history; `limit` at most 100 | |
| GET /practices/{practiceId}/appointments/{id} | owner | Details, never the note; another patient's is 404 | BR-24 |
| GET /practices/{practiceId}/desk/appointments/{id} | team | One appointment with the patient's note, contacts, age and insurance provider, and the team's reasons (`cancelReason`, `limitOverrideReason`); the read is audited | RT-93, BR-18 |
| POST /practices/{practiceId}/appointments/{id}/cancel | owner before the deadline | Cancel; a second cancel answers the same; 10 a minute per address | BR-04 |
| POST /practices/{practiceId}/desk/appointments/{id}/cancel | team | A cancel by the practice at any time with `cancelReason` (sealed, for the team only); the time is free again; a retry answers alike, and an appointment the patient cancelled or moved is `INVALID_STATUS_TRANSITION` | BR-04, BR-07 |
| POST /practices/{practiceId}/appointments/{id}/reschedule | owner before the deadline, confirmed (the practice: with W7) | Atomic move to startsAt with an optional providerId: a new appointment, the old one cancelled; `Idempotency-Key` required; 10 a minute per address | BR-04, BR-05 |
| POST /practices/{practiceId}/desk/appointments/{id}/check-in, /complete, /no-show | team | BR-11: on the appointment's day, `NO_SHOW` from its start, `INVALID_STATUS_TRANSITION` otherwise; a retry answers alike | BR-11 |
| GET, PUT /practices/{practiceId}/providers/{providerId}/working-hours | planning, doctor (own; another or none 404) | W14: a doctor's week from today (intervals, start times every, services); the PUT ends the rules of before and makes the free times anew, a booked or blocked time stays | BR-06, BR-07, BR-08 |
| GET, POST, DELETE /practices/{practiceId}/providers/{providerId}/absences | planning, doctor (own) | Whole days or a time of one day with a reason; a POST counts the booked appointments inside; the free times follow | BR-06 |
| POST /practices/{practiceId}/slots/generate | planning | Every doctor's free times anew from the rules, up to the horizon of BR-03; idempotent; 6 a minute | BR-06 |
| PATCH /practices/{practiceId}/slots/{slotId} { status } | planning, doctor (own) | Block a free time or free a blocked one; a time an appointment holds is 409 `SLOT_HAS_APPOINTMENT`; a retry answers alike | BR-07 |
| POST /practices/{practiceId}/desk/patients/search { query, insuranceType, limit, cursor }, GET …/desk/patients/{id} | team | W8: patients found by a name in Arabic or Latin letters however written (the stored `search_name`), phone digits, a date of birth or an insurance number (blind index only), `total` on the first page, 60 a minute per address; one patient's record with the next and last appointments and `hasAccount`; reads audited (`patient.list`, `patient.read`, and `appointment.list` for the record's appointments) | BR-18 |
| PATCH /practices/{practiceId}/desk/patients/{id} | team | RT-97, Art. 16: correct a patient without an account (what is left out stays, a null phone removes it, the insurance checked when it changes); a profile of an account, or a child's, is 409 `PATIENT_HAS_ACCOUNT`; a match with another patient 409 `PATIENT_MAY_EXIST` unless `confirmDuplicate`; 30 a minute per address; audited (`patient.update_by_practice`, `…_despite_match`); answers the `PatientDto` | BR-10 |
| GET /practices/{practiceId}/desk/patients/{id}/export | management | RT-97, Art. 15: everything the practice keeps about one patient, the whole insurance number and every appointment with the note and the team's reasons, a doctor named only with a public profile (BR-24); five a minute per address; audited (`patient.export`, `appointment.export`) | BR-18 |
| GET /practices/{practiceId}/staff | management | W15: the team (name, e-mail, base role, practice management, the linked doctor, second factor, active, `you`) and the doctors with the membership linked to each | D17 |
| PUT /practices/{practiceId}/staff/{membershipId}/role { role, managesPractice, providerId } | management | A base role (`STAFF`, `DOCTOR`), practice management, and for a doctor its link: null takes it away, left out keeps it, with `STAFF` it goes; `LAST_PRACTICE_MANAGER`, `DOCTOR_ALREADY_LINKED`, `CONFLICT` for a deactivated member; 30 a minute; audited; E13 to the member unless the change is one's own | D17 |
| POST /practices/{practiceId}/staff/{membershipId}/deactivate, …/reactivate | management | Ends a member's access on its next request (DISABLED, its doctor link goes, every session of the account ends, E14), or, after ending every session of the account, gives it back with the role it had; never one's own (`NOT_ON_YOURSELF`), and the last manager stays (`LAST_PRACTICE_MANAGER`); audited | D17 |
| POST /practices/{practiceId}/staff/{membershipId}/second-factor/reset | management | Removes a lost authenticator app and the recovery codes and ends every session (E15); a new app at the next sign-in; never one's own; audited in the platform and the practice | D17, RT-96 |
| GET, POST /practices/{practiceId}/staff-invitations; POST …/{invitationId}/resend, …/revoke | management | Invitations (E09, W16): the open ones, invite, send again (the old link dies), withdraw; `ALREADY_A_MEMBER`, `ALREADY_INVITED`, `INVITATION_LIMIT_REACHED`; audited | M03 part 2a |
| POST /practices/{practiceId}/staff-invitations/accept { token, password } | signed in (`invitation: staff`) | The invited address accepts with its password; every failure of the link the same 404; confirms an unconfirmed address | M03 part 2a |
| GET, POST /practices/{practiceId}/staff/doctors; PATCH …/staff/doctors/{doctorId} | management | The doctors' profiles: title, names, specialty per language of the practice, languages (ISO 639 codes), `hidden`; the answer says whether the person consented, never consents; `DOCTOR_LIMIT_REACHED` at 200; 30 a minute; audited (`staff.profile.*`); hiding is journaled (`PROFILE_HIDDEN`); `page` says whether there is a page about the doctor (`NONE`, `WAITING`, `AGREED`) | M03 part 2b, BR-24 |
| GET, PUT /practices/{practiceId}/staff/doctors/{doctorId}/page | management | The page about a doctor: `about`, `focusAreas`, `career` as a whole, with the `revision` it was made from (`CONFLICT` for another); an error names item and language (`career[1].title.de`); it waits for the doctor (`state: WAITING`) unless the writer is the doctor; 30 a minute; audited (`staff.page.update`) | M01 part 2, BR-24 |
| PUT, DELETE /practices/{practiceId}/staff/doctors/{doctorId}/photo | management | A doctor's photo, the picture itself as the body: it waits until the doctor agrees to it, in place of the one before; `DOCTOR_WITHOUT_ACCOUNT` (409) when nobody could agree; removing it needs no account and no yes; 30 a minute; audited (`staff.photo.upload`, `staff.photo.remove`) | M01 part 3, BR-24, ADR 0018 |
| GET, PATCH /settings | management (GET also team) | Booking rules, practice data | |
| POST /practices/{practiceId}/audit-events/search; POST …/audit-events/export | management | W18: the practice's audit log, newest first, narrowed by days (at most 366, by default the last 7), a member (`personId`), a patient (`patientId`: the patient and their appointments) and a group (`category`); it names who did what to which record and when, never what a visit was for. The export for the data protection officer names the team by name and patients by id only, at most 10,000 rows (`AUDIT_EXPORT_TOO_LARGE`). Reading (once per person and patient within 10 minutes) and exporting are audited (`audit.read`, `audit.export`) | D18, M03 part 3 |
| GET /app-config | public | Minimum app version, feature flags | |
| POST /practices/{practiceId}/me/patients | confirmed account | Join: copies the account's details into the practice and names what is missing (D16); the sixth new practice in 24 hours is `JOIN_LIMIT_REACHED` | BR-09, BR-10 |
| GET /practices/{practiceId}/me/patients | patient | The caller's profiles in this practice; 404 before a join | BR-10 |
| GET, PATCH /practices/{practiceId}/me/patients/{patientId} | patient (own) | The own profile; the number is masked | BR-10 |
| GET /me/practices | account | The practices of the account with the capacity, from the platform database | |
| GET /me/patients | patient | Own (`SELF`) and managed patient profiles | BR-19 |
| POST /me/patients | patient | Add a child (with `guardianDeclaration: true`) | BR-19 |
| POST /me/patients/invitations | patient | Invite an adult family member (by e-mail or phone) | BR-19 |
| POST /family-invitations/{token}/accept | invited user | Accept being managed | BR-19 |
| DELETE /me/patients/{patientId} | patient | Unlink a managed profile | BR-19 |
| GET /me/patients/{patientId}/record | patient (own/managed) | Visits with `SHARED` notes and files | BR-18 |
| GET /patients/{id}/record | staff, doctor | Full record (clinical parts per role); audited | BR-18 |
| GET /appointments/{id}/notes, POST /appointments/{id}/notes | doctor (read also: setting) | List / create clinical notes | BR-16 |
| PATCH /notes/{id} | author doctor | Amend → new version (`previousVersionId`) | BR-16 |
| POST /notes/{id}/entered-in-error | author doctor, management | Mark as wrong (no delete) | BR-16 |
| POST /appointments/{id}/attachments | doctor, staff | Start upload → `{ attachmentId, uploadUrl (pre-signed, ≤ 5 min) }` | BR-17 |
| POST /attachments/{id}/complete | uploader | Upload finished → scan starts (`PENDING`) | BR-17 |
| GET /attachments/{id}/download-url | allowed readers | Short-lived signed URL (`CLEAN` only); audited | BR-17 |
| PATCH /attachments/{id} | uploader, doctor | Change visibility | BR-17 |
| DELETE /attachments/{id} | uploader, management | Soft delete with reason | BR-17 |
| GET, PATCH /me/notification-preferences | any | Read or change push / e-mail / SMS per message type; locked types → `NOTIFICATION_PREFERENCE_LOCKED`; SMS without a verified phone → `PHONE_NOT_VERIFIED`; practice whose `appointmentChannels` exclude SMS (or e-mail) → `SMS_NOT_ENABLED` | BR-21 |
| GET, PATCH /settings/notifications | management (GET also team) | `appointmentChannels` (`EMAIL`, `SMS`, `EMAIL_AND_SMS`), reminder on/off and `reminderHoursBefore`, `smsSenderId`; read-only `smsProviderStatus` (`NOT_CONNECTED`, `ACTIVE`) | BR-13, BR-21 |
| POST /settings/notifications/test | management | Send a test reminder to the person's own e-mail and verified phone | BR-21 |
| POST /me/phone/verification, POST /me/phone/verification/confirm | patient | Send a one-time code by SMS (S05) / confirm it (`VERIFICATION_CODE_INVALID`); sets `phoneVerifiedAt` | BR-21 |
| POST /me/devices | patient | Register or refresh a push token `{ platform, token, appVersion, locale }` (idempotent per token) | BR-21 |
| DELETE /me/devices/{id} | patient | Remove a push token (the app also calls it on sign-out) | BR-21 |
| POST /auth/sessions/revoke-all | public: the single-use token of a security e-mail (E10, E11, E12), valid a week | "This was not me": end every session, stop the password, forget the browsers, send a reset link; the second factor stays; `INVALID_TOKEN` otherwise | ADR 0004 §8 |
| GET /me/sessions | any | The own sign-ins that still work, newest first: device, sign-in, last refresh, current, second factor | ADR 0004 §8 |
| DELETE /me/sessions/{sessionId} | any | End one own sign-in; `NOT_FOUND` for another account's | ADR 0004 §8 |
| POST /me/sessions/revoke-others | any | End every own sign-in but this one | ADR 0004 §8 |
| GET /public/practices?limit&cursor | public | Cursor list of the current slugs of published, active practices in a served market, from the registry alone, no `lastmod`; unused by the web since one installation serves one practice (ADR 0016) | BR-22 |
| GET /public/installation | public | The practice this installation serves, for the frame of every page: name, colours, `logo` or initials, languages, default language and `published`, nothing else; also while its page is not public. `Accept-Language` chooses the name's language, `Content-Language` says which; `no-store`; 300 a minute per address; 404 without `PRACTICE_SLUG` | BR-22, ADR 0016 |
| GET /public/practices/{slug} | public | Practice page: published profile fields with `tagline`, `about`, `highlights` and `visitNotes` in the language of the answer, opening hours, special days (next 60 days), online-bookable services with their icon, the described `pictures` in their order, doctors with consent (name, specialty, languages, `hasPage`, `photo` or null), `receptionTeam` (D14: whether there is one, never who), theme (preset, 11-step scale, `logo` or null, initials), locales. Unpublished → 404 | BR-22, BR-23, BR-24 |
| GET /public/practices/{slug}/team/{doctorId} | public | The page about a doctor (`PublicDoctorDto`), in the language of the answer. 404 for anyone the practice's page does not list, for everyone while it hides its team, and for a page the doctor has not agreed to as it is | BR-24 |
| GET /public/practices/{slug}/pictures/{pictureId}/{width} | public | One file of a picture on the page, `image/webp`, in one of its `widths`: a described picture, the logo, or the photo of a listed doctor who agreed to it; 404 for every other. `private, no-cache` with an `ETag` (304), `X-Robots-Tag: noindex` for a photo; 1,200 a minute per address | M01 part 3, BR-22, BR-24, ADR 0018 |
| GET /public/installation/logo/{pictureId}/{width} | public | The logo's file, also while the page is not public; as above | M01 part 3, BR-23 |
| GET /providers?serviceId | patient | Doctors for the doctor picker: `displayName`, `photo` (only with photo consent, else null → initials) | BR-24 |
| GET, PATCH /practices/{practiceId}/settings | read: team; change: management | W17: name and address per language, phone, e-mail, `supportedLocales` and `defaultLocale`, week start, weekend, digits, clock, the booking rules; the time zone read-only. A PATCH replaces a whole map of texts; an error names field and language (`name.de`); 30 changes a minute per address, as for the three below; audited | BR-02–04, BR-15 |
| GET, PATCH /practices/{practiceId}/settings/practice-page | read: team; change: management | W20: tagline, about and directions per language, the lists `highlights` (at most 4) and `visitNotes` (at most 6) as a whole, each entry `{ icon, title, text }` with its title at least in the default language (`highlights[1].title.ar`), the sections shown, the legal pages (`https` only); a public page cannot lose a legal page it needs. No slug: it belongs to the installation (ADR 0016) | BR-22 |
| GET /practices/{practiceId}/settings/practice-page/preview | team | W24: the answer of the public page (`PublicPracticeDto`) from what is saved, also while the page is not public | BR-22 |
| PUT /practices/{practiceId}/settings/publication { published } | management | Publish the page or take it offline, at once; `PRACTICE_PAGE_INCOMPLETE` (409) with `params.missingLinks` where the market's legal pages are missing (a privacy policy everywhere, a legal notice also in DE, AT and CH) | BR-22 |
| GET, PUT /practices/{practiceId}/opening-hours; GET, POST, DELETE …/special-days | read: team; change: planning | W20: the PUT replaces the whole week, an overlap is the field error `OVERLAPS_EXISTING` on `intervals[i]` (the EXCLUDE); a special day from today to two years ahead, one per date (`ALREADY_EXISTS` on `date`); audited | BR-22 |
| GET, PATCH /practices/{practiceId}/settings/theme | read: team; change: management | W19: a preset or a custom colour (a field error on `customColor` for anything else) and the initials; the answer holds the generated scale and `adjusted` | BR-23 |
| GET, PUT, DELETE /practices/{practiceId}/settings/logo | read: team; change: management | The logo. `PUT` takes the picture itself as the body (JPEG, PNG or WebP, at most 10 MB), encodes it anew and puts it in place of the one before; 30 changes a minute per address, as for the pictures below, and four uploads at a time, two of them from one account (429); 503 without a file storage; audited (`theme.logo.*`) | M01 part 3, BR-23, ADR 0018 |
| GET, POST /practices/{practiceId}/settings/pictures; PATCH, DELETE …/pictures/{pictureId}; PUT …/pictures/order { pictureIds } | read: team; change: management | The pictures of the page, at most 12 (`PICTURE_LIMIT_REACHED`). `POST` takes the picture itself as the body and adds it at the end; it is on the page once `PATCH { alt }` says what it shows in the default language. The order names every picture once (`CONFLICT` when one came or went). The answer says with `uploads` whether files can be kept at all. Audited (`practice_page.picture.*`) | M01 part 3, BR-22, ADR 0018 |
| GET /practices/{practiceId}/pictures/{pictureId}/{width} | team | One file for the team, also before the page is public; a photo that waits only for its doctor and practice management, 404 for the others | M01 part 3, BR-24 |
| GET, PATCH /practices/{practiceId}/me/public-profile { consent, textVersion, doctorId, pageRevision } | team, a doctor's own account (404 for any other) | One's own profile as the page shows it (with `doctorId`), and the consent to its listing with the version of the text (`PUBLIC_PROFILE_CONSENT_VERSION`); a decision names the doctor seen, and an agreement also the revision of the page about them that was read (`CONFLICT` for another); given and withdrawn only by the person, at once, its giver recorded; it also ends with the account's link and with a rename by management; 10 a minute; audited (`staff.consent.give|withdraw|end.*`); a withdrawal is journaled (`CONSENT_WITHDRAWN`, the doctor). The answer also has the `photo` and the version of the text about it | M03 part 2b, BR-24 |
| PUT /practices/{practiceId}/me/public-profile/page | team, a doctor's own account (404 for any other) | The page about oneself, as above; one's own words count as agreed once the consent to the present text stands, unless words of somebody else still wait on the page | M01 part 2, BR-24 |
| PUT, PATCH, DELETE /practices/{practiceId}/me/public-profile/photo | team, a doctor's own account (404 for any other) | One's own photo. `PUT` takes the picture itself as the body; it waits like any other. `PATCH { pictureId, textVersion }` agrees to exactly the photo that was seen (`CONFLICT` for another) and to the text about it (`DOCTOR_PHOTO_CONSENT_VERSION`), a consent of its own. `DELETE` takes the yes back and deletes the photo, at once. Audited (`staff.photo.*`); the end of a photo that was public is journaled (`PHOTO_WITHDRAWN`, the doctor) | M01 part 3, BR-24, ADR 0018 |

`POST /appointments` takes `patientId`; for patients it must be their `SELF` profile or an `ACTIVE` managed profile (`NOT_A_MANAGED_PATIENT` otherwise). Appointment responses include `patient` (id, display name, relation) and `bookedBy`.

## Realtime contract

Event names and payloads are listed in `medibooker-domain` → Realtime events. They are part of the contract: export their TypeScript types from `packages/api-client` and treat changes like API changes.
