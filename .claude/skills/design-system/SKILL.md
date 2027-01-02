---
name: design-system
description: The MediBooker v2 design system — Figma file structure, design tokens (colour Light/Dark, practice brand themes, typography English/Arabic, spacing, radius, border width, elevation) with their Figma variable names and CSS / React Native mappings, responsive breakpoints (phone, tablet, desktop), RTL rules and the Direction variant property, the component inventory with variants and properties, icons, appointment-status colours, UX writing for Arabic and English, accessibility rules, and the token export pipeline. Use when designing in Figma, implementing UI in the React web app or the React Native app, reviewing UI, or adding or changing tokens or components.
---

# MediBooker design system

Figma: https://www.figma.com/design/8Ww6QyOO2Ni9kSfN6E5hNK/Mediboocker (fileKey `8Ww6QyOO2Ni9kSfN6E5hNK`)

Figma variables and styles are the single source of truth. They are exported to `packages/design-tokens` and consumed as CSS variables on the web and as a typed theme in React Native. Never hard-code a colour, spacing, radius or font size in app code. If a value is missing, the `ui-designer` adds a token in Figma first, then it is exported.

- **Languages:** Arabic (default, right-to-left) and English; more later. Every screen exists in Arabic RTL first, then English LTR.
- **Brand status:** working brand "MediBooker" (teal; Inter + Noto Sans Arabic). Every practice can choose a colour theme (presets or a checked custom colour, see "Practice themes"); the MediBooker logo always stays teal. With a client corporate design only the primitive values change; semantic tokens and components stay.

## Figma file structure

| Page | Content |
|---|---|
| Cover | Title, version, status |
| Foundations | Colour primitives, semantic colours (Light / Dark), typography (English and Arabic specimens), spacing, radius, elevation |
| Icons | `Icon/<lucide-name>` components (84; `Icon/log-in` and `Icon/log-out` have Direction = LTR, RTL mirrored), 24×24, 2 px stroke; Logo (Type = Mark, Full) |
| Buttons | Button, Icon Button |
| Form Controls | Text Field, Text Area, Checkbox, Radio, Radio Tile, Switch, Theme Swatch, Save Bar |
| Badges & Avatars | Badge, Avatar, Photo Button, Doctor Option, Practice Mark, Team Card |
| Booking | Time Slot, Calendar Day, Service Card, Step, Appointment Card, Calendar Event |
| Navigation | Menu Item, Menu, System/Status Bar, System/Home Indicator, System/Push Notification, System/SMS Bubble, Top App Bar, Tab Bar Item, Tab Bar, Segment, Segmented Control, Tab, Sidebar Item, Sidebar, Portal Header, Compact Bar, Compact Menu, Practice Header, Practice Footer |
| Feedback | Alert, Toast, Dialog, Empty State, Support Bar |
| Data Display | List Item, Stat Card, Appointment Row, Page Entry, Column Chart, Bar List, Chart Tooltip |
| Pictures | Picture, Sample logo, Picture Tile, Picture Entry, Lightbox (M01 part 3) |
| Records & Family | Note Card, Attachment Tile, Upload Dropzone, Person Card, Timeline Item, Patient Row |
| Patient App (Mobile) | 33 screens (390×844), see "Screens" below |
| Clinic Dashboard (Web) | 26 screens W1–W26 (1440×1024) + theme examples + the compact frame on a phone + a section for frames taller than 1024 px, see "Screens" below |
| Patient Portal (Web) | 12 screens PW1–PW12 (1440×1024) + the public pages PW13–PW18 in a section of their own, with theme examples |
| Email Templates | 11 e-mails E01–E10 and E16 (600 px), see "E-mail templates" below; the security e-mails E11–E15 are built like E10 and have no frame of their own |
| Tablet Layouts | T1–T8: app and portal portrait 834×1194, dashboard landscape 1194×834 |

Every component page has a header, the component sets and an examples frame with light, dark and Arabic RTL rows.

## Screens

Every screens page (app, dashboard, portal, e-mails) has four rows: **Arabic RTL · Light** (top), **Arabic RTL · Dark**, **English LTR · Light**, **English LTR · Dark**. Frame names: `<number> <name> · EN`, `… · AR`, `… · AR · Dark`, `… · EN · Dark`. The column (x position) is the same for one screen in all four rows. The screen list with features is in `docs/product/feature-catalog.md` (section 5).

- **Patient App:** 01 Sign in · 02 Home · 03–06 Book (service, date & time, review, booked) · 07/07b/08 My appointments (list, empty, cancel dialog) · 09–11 Sign up · 12 Verify email · 13 Forgot password · 14 Book – who is it for? · 15 Review – time taken · 16 Appointment details · 17 Reschedule · 18 Past appointments · 19 Health record · 20 Visit details · 21 Document viewer · 22 Profile · 23 Personal details · 24 Family members · 25 Add family member · 26 Privacy & data · 27 Language · 28 Allow notifications · 29 Notification settings · 30 Push – lock screen (iOS) · 31 Push – notification shade (Android) · 32 SMS – Messages.
- **Clinic Dashboard:** W1 Today · W2 Calendar · W3 Sign in · W4 Two-factor · W5 Appointments · W6 Appointment details (drawer) · W7 Book for patient (modal) · W8 Patients · W9–W11 Patient record (Overview, Notes, Files) · W12 Services · W13 Edit service (modal) · W14 Working hours · W15 Team · W16 Invite staff (modal) · W17 Settings · W18 Audit log · W19 Settings – Appearance · W20 Settings – Practice page · W21 Settings – Notifications. W22 Settings – Opening hours (M01) · W23 My public profile and W24 Preview of the practice page (M01 part 2) · W25 Grant support access (modal) and W26 Invitation, the page behind the link of E09 and E16 (M03 part 3b). W17, W22, W20 and W19 share the tab row General · Opening hours · Practice page · Appearance, in this order; Notifications (W21) joins with N01. W17, W19 and W20 end in the Save Bar. States in frames of their own: W19 "Own colour", W20 "Not public", "Publish", "Take offline", "Edit picture" and "Remove picture", W15 "Photo", "Row menu", "Support access" and "Support access, empty", W18 "Empty", "Loading", "Export refused" and "Failed", W26 "Signed out", "Accept", "Support access" and "Cannot be used"; W1 and W12 also as someone from support sees them; boards beside the rows show the states of the pictures (W20), of a doctor's photo (W23, W15), the questions and messages about pictures (M01 part 3), and the questions and messages about support access (M03 part 3b). The overview above the audit log (W18) has a board of its states in English and in Arabic beside the rows (M03 part 3c). Section "Compact frame: phone (M01)": W17, the menu and W18 at 390 px. A frame that needs more than 1024 px stands in the section "Taller than 1024" below the rows (W20, W13, W15 "Page about a doctor", W23 waiting and agreed, W18), with a note at its place in the rows; a dialog over such a page is a frame of 1024 px in the rows ("W20 … · Edit strength").
- **Patient Portal:** PW1 Sign in · PW2 Home · PW3–PW6 Book (person & service, date & time, review, booked) · PW7 My appointments · PW8 Appointment details · PW9 Cancel (modal) · PW10 Health record · PW11 Family · PW12 Settings – Notifications. Layout: Portal Header (72) + centred 1120 px container; side columns 320–420 px. Section "Compact frame and page not found (M01)": PW2, the menu and the page "not found" on a phone.
- **Public pages (no sign-in), section of their own (reworked in M01 part 2):** the practice page PW13 desktop (1440) and PW14 phone (390), the page about a doctor PW15 and PW16, the pictures PW17 and PW18 (M01 part 3; "Picture open" shows the Lightbox). In this order: Practice Header (mark and name, section links, language switch, Sign in = Secondary, Book appointment = Primary; below 1280 px a menu holds the links, signing in and signing up), hero (the name in `Display/Large`, one sentence, open-now Badge, Book appointment and Call us, and the practice's first picture, or without one a calm mosaic of the brand's tints with service icons, never a stock photo), facts, "About us" with up to four highlights, "A look around the practice" with up to five more pictures, three steps to an appointment, services (Service Card with icon, note and referral, information only: neither a link nor a selection), team (Team Card; a doctor with a page is a link to it, the reception one card without names), contact with the opening hours, the way there and "Good to know", Practice Footer. A section without content is left out, with its link in the header. On a phone Book appointment and the call stay at the bottom of the window. Free times only on the signed-in booking page (B07, D19).
- **Tablet Layouts:** T1–T3 app (two panes, tab bar stays), T4–T6 dashboard (sidebar + list/detail panel instead of the drawer), T7–T8 portal (Portal Header `Size=Compact` with menu). Code breakpoints for the web: below 744 px phone layout (one column, compact header), 744–1279 px tablet (compact header, two columns), from 1280 px desktop (full header, 1120 container). As built (M01): the dashboard has the Compact Bar below 1280 px and the portal below 744 px, both with the Compact Menu. React Native: two-pane layouts from 600 dp width.
- **Theme examples:** extra frames named `… · Theme <Preset>` (W19 · Theme Ocean, PW13 · EN · Theme Violet, PW14 · AR · Dark · Theme Ocean) show a practice theme; they are not part of the four rows.
- The signed-in user in the sidebar matches the role the screen needs: reception (Nour Khalil) for booking screens, doctor (Dr. Lina Mansour) for clinical screens (W6, W9–W11), practice management (Rania Saad) for W12–W18. Its list matches too: "Team" only for practice management, "My public profile" only for a doctor (W6, W9–W11, W23).
- Mock clinic calendar: week starts on Sunday, weekend Friday and Saturday, 19 Nov 2026 closed (team training). Use the same in every calendar.

## Clickable prototype

- Every screens page is a prototype. Flow starting points per page and row: `App · العربية (فاتح)`, `App · English (light)`, `… (داكن)`, `… (dark)`, `Push · …`, `SMS · …`, `Dashboard · …`, `Portal · …`, `Practice page · …`, `Practice page (mobile) · …`, `Tablet app · …`, `Tablet dashboard · …`, `Tablet portal · …`.
- Section links on the long public page use the Scroll-to action (Scroll animate 0.4 s) to the section frame. "Sign in" and "Book appointment" open PW1 Sign in of the same language and mode; "Create account" opens the app's 09 Sign up – Account of the same language and mode through an Open link action; a doctor's card opens PW15 or PW16, which leads back; service cards have no link.
- Interactions are set directly on component instances, also nested ones (tab bar items, sidebar items, header tabs, dialog actions, the Top App Bar `Back`). Back buttons and modal close buttons use the BACK action.
- Transitions: forward on mobile = Push from the reading direction (Left in English, Right in Arabic), 0.3 s ease-out; tabs, web pages and modals = Dissolve 0.2 s; dashboard drawer = Move in from the end edge.
- Language switches (27 Language "Apply", web language buttons) navigate to the same screen in the other language row; dark rows link to dark rows.
- Push previews (30, 31) open the matching app screen. Push permission (28) comes after the first booking (06 → 28 → 02).
- Prototypes work per page: links between app, portal and e-mails are documented, not wired, except "Create account" on PW13/PW14, an Open link to the app prototype at 09.

## E-mail templates

- 600 px content on a canvas background; header with the clinic's initials (Practice Mark, never its logo: an e-mail loads no pictures) and name; body with title (H2), text (Body/Default), optional details box (`bg/subtle`, label + value rows), optional Alert, one primary button (Danger only for security actions), optional link and small print; footer (`bg/subtle`) with address, reason for the e-mail, settings and privacy links, "Sent with MediBooker".
- Subject and preview text sit above each e-mail in Figma ("Subject: …" / "الموضوع: …").
- Code: table-based HTML (React Email or MJML), `dir="rtl"` and `lang="ar"` for Arabic, bulletproof buttons, plain-text part, font stack "Noto Sans Arabic", Tahoma, Arial / Inter, Arial; light colours as the default, dark rows show the client dark-mode check. Content rules: `docs/product/notifications.md`.

## Tokens

### Collections

| Collection | Modes | Content |
|---|---|---|
| `Primitives` | Value | Raw palette, hidden from pickers; never used directly |
| `Brand` | Teal (default), Ocean, Indigo, Violet, Graphite | `brand/50 … brand/950`, aliases to the preset's primitive scale; hidden from pickers; WEB code syntax `var(--brand-600)` |
| `Color` | Light, Dark | Semantic colours: brand tokens alias `brand/*`, all others alias primitives |
| `Typography` | English, Arabic | `font/family/sans`, `font/style/*`, `font/line-height/*` — bound to every text style |
| `Dimension` | Value | `spacing/*`, `radius/*`, `border-width/*` |

Naming: Figma `color/bg/canvas` → CSS `--color-bg-canvas` → React Native `theme.color.bg.canvas`. The WEB code syntax of every variable is `var(--…)`, so Dev Mode shows the CSS variable. A frame shows Arabic typography by setting its `Typography` mode to Arabic, dark mode by setting its `Color` mode to Dark, and a practice theme by setting its `Brand` mode.

### Primitive palette

`teal` (default brand) 50–950, theme scales `ocean`, `indigo`, `violet`, `graphite` 50–950, `gray` 0 (white) and 50–950, `red`, `amber`, `green`, `blue` 50–950, plus `alpha/scrim`. Anchors: `teal/600` #0B7A6E (primary), `gray/900` #171C22 (text), `gray/50` #F7F8FA (canvas), `gray/500` #657080. Step 600 of every theme scale: ocean #0A6699, indigo #4049C2, violet #6E3DB8, graphite #4F5C70.

### Semantic colours (Light → Dark)

| Token | Light | Dark | Use |
|---|---|---|---|
| `color/bg/canvas` | gray/50 | gray/950 | App background |
| `color/bg/surface` | gray/0 | gray/900 | Cards, sheets, inputs |
| `color/bg/surface-raised` | gray/0 | gray/800 | Menus, dialogs, popovers |
| `color/bg/subtle` | gray/100 | gray/800 | Hover rows, secondary areas |
| `color/bg/muted` | gray/200 | gray/700 | Tracks, skeletons |
| `color/bg/brand` | brand/600 | brand/400 | Primary buttons, selected items |
| `color/bg/brand-hover` / `-pressed` | brand/700 / brand/800 | brand/300 / brand/200 | Interaction states |
| `color/bg/brand-subtle` / `-muted` | brand/50 / brand/100 | brand/950 / brand/900 | Selected cards, chips, avatars |
| `color/bg/danger` / `-hover` / `-subtle` | red/600 / red/700 / red/50 | red/400 / red/300 / red/950 | Destructive, errors |
| `color/bg/success`, `-subtle` | green/600, green/50 | green/400, green/950 | |
| `color/bg/warning`, `-subtle` | amber/500, amber/50 | amber/400, amber/950 | |
| `color/bg/info`, `-subtle` | blue/600, blue/50 | blue/400, blue/950 | |
| `color/bg/disabled` | gray/100 | gray/800 | Disabled controls |
| `color/bg/inverse` | gray/900 | gray/50 | Toasts, tooltips |
| `color/bg/overlay` | alpha/scrim | alpha/scrim | Modal backdrop |
| `color/text/primary` / `secondary` / `tertiary` / `disabled` | gray/900 / 600 / 500 / 400 | gray/50 / 300 / 400 / 600 | Text hierarchy |
| `color/text/brand` | brand/700 | brand/300 | Links, brand text |
| `color/text/on-brand`, `on-danger` | gray/0 | gray/950 | Text on filled brand/danger |
| `color/text/danger`, `success`, `warning`, `info` | red/700, green/700, amber/700, blue/700 | red/300, green/300, amber/300, blue/300 | Status text on subtle backgrounds |
| `color/text/inverse` | gray/50 | gray/900 | Text on `bg/inverse` |
| `color/border/default` / `subtle` | gray/200 / gray/100 | gray/700 / gray/800 | Decorative borders |
| `color/border/strong` | gray/500 | gray/400 | Inputs, checkboxes (≥ 3:1) |
| `color/border/brand`, `danger`, `focus` | brand/600, red/600, brand/600 | brand/400, red/400, brand/400 | Selected, error, focus ring |
| `color/icon/primary`, `secondary` | gray/700, gray/500 | gray/200, gray/400 | Icons |
| `color/icon/brand`, `on-brand`, `on-danger` | brand/600, gray/0, gray/0 | brand/400, gray/950, gray/950 | |
| `color/icon/danger`, `success`, `warning`, `info` | red/600, green/600, amber/600, blue/600 | red/400, green/400, amber/400, blue/400 | |
| `color/icon/disabled`, `inverse` | gray/400, gray/50 | gray/600, gray/900 | |

All text/background pairs meet WCAG 2.2 AA (4.5:1) in both modes; borders and icons meet 3:1 against every surface (tests in `packages/design-tokens`). One exception: `text/tertiary` on `bg/subtle` is 4.43:1 in light, so meta text on a hover row uses `text/secondary`. The tests re-run the check whenever a primitive changes. Disabled states are exempt and use `text/disabled`.

### Practice themes (ADR 0002, BR-23)

- Only the nine brand tokens above follow the theme. Neutrals and status colours (danger, warning, success, info) never change, so red, amber and green keep their meaning.
- Presets = modes of the `Brand` collection. Measured contrast (light: button text on brand/600, links brand/700 on canvas, focus brand/600 on canvas; dark: button text gray/950 on brand/400, links brand/300 on surface):

| Preset | Button light | Link light | Focus light | Button dark | Link dark | Focus dark |
|---|---|---|---|---|---|---|
| Teal (default) | 5.22 | 6.72 | 4.91 | 7.59 | 9.49 | 7.59 |
| Ocean | 6.23 | 7.76 | 5.86 | 6.42 | 8.28 | 6.42 |
| Indigo | 7.12 | 8.75 | 6.70 | 5.38 | 7.33 | 5.38 |
| Violet | 6.95 | 8.50 | 6.54 | 5.62 | 7.54 | 5.62 |
| Graphite | 6.78 | 8.44 | 6.38 | 6.08 | 8.16 | 6.08 |

- Custom colour: `generateBrandScale` makes the 11 steps on the presets' curve (OKLCH) and runs the same pairs. The colour itself is the button; if a text on it cannot be read, the nearest darker one that can takes its place and `adjusted` says so. W19 shows the contrast of button text and links, the weaker of light and dark. Never let a custom value bypass this check.
- Graphite is close to the neutral greys: selection must never rely on the tint alone (selected cards also get the 2 px `border/brand`).
- Pinned to Teal (explicit `Brand` mode on the component): the MediBooker `Logo` (teal/600, on a dark page teal/400; `--logo` in `theme.css`) and `System/Push Notification`. Practice-owned elements (Practice Mark, buttons, links, selections) follow the theme.
- Figma: preview a theme by setting the `Brand` mode on a frame or instance; Theme Swatch instances carry their preset as an explicit mode.
- Code: web sets `--brand-50 … --brand-950` on `:root` (server-rendered, no flash); React Native gets the scale in the theme provider; e-mails get the values as inline styles. Unit tests check the contrast pairs for every preset and for sample custom colours.

### Dimensions

`spacing/0` 0 · `spacing/1` 4 · `/2` 8 · `/3` 12 · `/4` 16 · `/5` 20 · `/6` 24 · `/8` 32 · `/10` 40 · `/12` 48 · `/16` 64. `radius/none` 0 · `sm` 6 · `md` 10 · `lg` 16 · `xl` 24 · `full` 9999. `border-width/default` 1 · `strong` 2. In code use logical properties (start/end) so spacing mirrors in RTL.

### Typography

Twelve text styles. Each binds font family, weight and line height to the `Typography` collection, so the same style renders Inter (English) or Noto Sans Arabic (Arabic). Letter spacing is 0 everywhere (Arabic must not be tracked).

| Style | Size | Line height en / ar | Weight | Use |
|---|---|---|---|---|
| `Display/Large` | 48 | 56 / 72 | Bold | The name of the practice or of a doctor at the head of a public page, on a desktop |
| `Display` | 32 | 40 / 48 | Bold | Success screens; the same name on a phone and a tablet |
| `Heading/H1` | 28 | 36 / 44 | Bold | Page titles |
| `Heading/H2` | 22 | 28 / 36 | Semi Bold | Section titles |
| `Heading/H3` | 18 | 24 / 30 | Semi Bold | Card titles |
| `Body/Large` | 18 | 28 / 32 | Regular | Emphasized body (mobile) |
| `Body/Default` | 16 | 24 / 28 | Regular | Default body text |
| `Body/Small` | 14 | 20 / 24 | Regular | Secondary text, tables |
| `Label/Large` | 16 | 24 / 28 | Semi Bold | Large buttons, tabs |
| `Label/Default` | 14 | 20 / 24 | Semi Bold | Buttons, form labels |
| `Label/Small` | 12 | 16 / 20 | Medium | Badges, emphasized captions |
| `Caption` | 12 | 16 / 20 | Regular | Meta information |

Code: font stack `"Noto Sans Arabic", "Inter", sans-serif` for `ar` (Latin snippets fall back to Inter) and `"Inter", "Noto Sans Arabic", sans-serif` for `en` and `de` (Arabic names on their pages); self-host the fonts, without a size-adjusted fallback between the two families (03 §9). Mobile body text never below 16. Times use tabular figures.

### Elevation (effect styles)

`Elevation/1` (cards), `Elevation/2` (menus), `Elevation/3` (dialogs, toasts), `Focus ring` (2 px `border/focus` with a 2 px gap). Clip content must be on for the focus ring spread to render in Figma. In code: `outline: 2px solid var(--color-border-focus); outline-offset: 2px`.

### Motion (ADR 0008)

To be added in Figma as a `Motion` collection; until then `packages/design-tokens/tokens/motion.json` is the source: `motion/duration/instant` 0 · `fast` 120 · `base` 200 · `slow` 320 (ms) and `motion/ease/standard` (0.2, 0, 0, 1) · `enter` (0.05, 0.7, 0.1, 1) · `exit` (0.3, 0, 1, 1) as cubic-bezier control points. These starting values are confirmed by the ui-designer in X05. Code uses them as CSS variables (transitions), a TypeScript object for GSAP (`CustomEase`) and Reanimated (`Easing.bezier`). Reduced motion: end state at once, or an opacity fade of at most `fast`.

### Web components (ADR 0007)

The web components are shadcn/ui on React Aria, restyled to the Figma components. shadcn's CSS variables are mapped to the semantic tokens in `apps/web/src/styles/theme.css` (`--primary` → `--color-bg-brand`, `--ring` → `--color-border-focus`, `--radius` → `--radius-md`, and so on); dark mode uses `[data-theme='dark']`; practice themes change only `--brand-*`. Component sizes follow the Figma variants, not shadcn's defaults.

## RTL (Arabic) rules

- Figma has no native RTL auto layout. Direction-dependent components therefore have a variant property **`Direction = LTR | RTL`**: child order reversed, start alignment on the right, text right-aligned, start-edge accents and borders moved, directional icons swapped.
- Components with `Direction`: Button, Text Field, Text Area, Checkbox, Radio, Switch, Badge, Time Slot, Service Card, Step, Appointment Card, Calendar Event, Menu Item, Menu, Support Bar, Top App Bar, Tab Bar, Segmented Control, Tab, Sidebar Item, Sidebar, Portal Header, Compact Bar, Compact Menu, Practice Header, Practice Footer, System/Push Notification, System/SMS Bubble, Alert, Toast, Dialog, List Item, Stat Card, Column Chart, Bar List, Appointment Row, Page Entry, Picture Tile, Picture Entry, Lightbox, Photo Button, Team Card, Note Card, Attachment Tile, Person Card, Timeline Item, Patient Row. Symmetric components have none: Icon Button, Avatar, Calendar Day, Tab Bar Item, Segment, Radio Tile, Empty State, Upload Dropzone, Logo, System bars, Doctor Option, Practice Mark, Picture, Theme Swatch (centred content).
- An Arabic screen = Typography mode Arabic + `Direction=RTL` on every instance + mirrored screen layout. Switch Direction first, then set texts: overrides of nested exposed instances do not survive a variant switch.
- Directional icons flip: chevron-left ↔ chevron-right, arrow-left ↔ arrow-right ("Continue" points left in Arabic; "back" points right); log-in uses `Icon/log-in` Direction=RTL (code `rtl:rotate-180`). Never mirror clocks, check marks, media controls or the logo.
- Week strips and time grids run right-to-left; the week start and weekend days come from the clinic settings.
- Latin snippets (e-mail, phone, IDs) stay left-to-right inside Arabic text (`<bdi>` in code). Digits: Western (0–9) by default; Arabic-Indic digits are a clinic setting (`numberingSystem`).

### Bidirectional text (checked in Figma, same rules in code)

The paragraph direction comes from the first strong character. In code the container has `dir="rtl"`; in Figma we simulate it with invisible marks.

| Case | Rule | Code | Figma |
|---|---|---|---|
| Arabic string with a Latin token (PDF, JPG, CSV, file name) | Never start with the Latin token — put it last: `240 كيلوبايت · PDF`, `سارة أحمد · Blood-test-results.pdf` | Translator orders the ICU message this way | Same text |
| Phone number inside Arabic text | Keep `012 345 6789` in its LTR group order | `<bdi dir="ltr">` or U+2066 … U+2069 | Prefix U+200E (LRM) |
| Number-only strings in Arabic UI (time ranges `08:00 – 12:00`) | Start time on the right | Inherits `dir="rtl"` | Prefix U+200F (RLM) |
| Security code (OTP) boxes | Always LTR, also in Arabic | `dir="ltr"` on the group | Row named `Code (LTR)` is not mirrored |
| "from → to" | Arrow points left in Arabic: `12 ساعة ← 24 ساعة` | In the translation | Same text |
| Language names | Never translated (English, العربية, Deutsch); the language switch (2026-12-01) shows the globe and the *current* code (AR, EN, DE) in Latin capitals with `dir="ltr"`, and its menu each language by flag and code | The switch's accessible name holds the code it shows ("EN – English, change language"); a menu item is named by the language in itself and its code ("العربية AR") with `lang` on the name | Language Switch `Code` = `AR` on Arabic screens |
| Texts in several languages on one screen (W23) | Each language is a block of its own, named by the language in itself and read from its own side; the titles in it stay in the screen's language | `dir` of the language on the block, `lang` on each text and on the name | A frame `Words · <language>` with the language's `Typography` mode; the titles keep the screen's |
| Phone number, e-mail, IDs alone in a cell or field | Rendered LTR, aligned to the start (right) | `<bdi>` / `dir="ltr"` on the input | No mark needed |

### Arabic wording for roles and people

- Column headers and field labels use the definite article: `الطبيب`, `المريض`, `الخدمة`.
- Role labels are generic (`الطبيب`, `الاستقبال`, `المدير`); next to a known person use the gendered form (`الطبيبة` under Dr. Lina Mansour, `المديرة` under Rania Saad, `وليّة الأمر` for Sara Ahmed).
- Avatars show one Arabic initial (`س` for سارة أحمد).

## Icons

Lucide icons (ISC licence), 24×24, 2 px stroke, round caps. Figma components `Icon/<lucide-name>`, coloured with `color/icon/*`; in code `lucide-react` / `lucide-react-native` with the same names. Icons inside components are instance-swap properties. Icon-only buttons always need an accessible label. Sizes: 16 in a button, 20 in an Icon Button, an Alert and the Save Bar, 24 alone. A copy button (`Icon/copy`) shows `Icon/check` for two seconds and says "Copied" to a screen reader; a link that opens another page carries `Icon/external-link`.

## Components

Variant properties use `Property=Value`; code props use the same names in camelCase. Hover, pressed and focus are runtime states in code.

| Component | Variant properties | Other properties |
|---|---|---|
| Logo | Type = Mark, Full | – |
| Button | Variant = Primary, Secondary, Ghost, Danger · Size = Large (48), Medium (40) · State = Default, Hover, Disabled · Direction | Label, Leading icon (bool + swap), Trailing icon (bool + swap), Loading |
| Icon Button | Variant = Primary, Secondary, Ghost · Size = Large, Medium, Small | Icon (swap) |
| Text Field | State = Default, Filled, Focused, Error, Disabled · Direction | Label, Value, Helper text, Show helper, Show label, Leading/Trailing icon (bool + swap) |
| Text Area | State = Default, Filled, Focused, Error, Disabled · Direction | Label, Value, Helper text, Counter, Show helper, Show label. An error takes the helper text's place, in both fields; the counter stays |
| Checkbox | Checked = False, True, Indeterminate · State = Default, Disabled · Direction | Label (wraps; width 320 or Fill) |
| Radio | Selected = False, True · State = Default, Disabled · Direction | Label (wraps; width 320 or Fill) |
| Radio Tile | Selected = False, True · State = Default, Hover, Focus | Icon. One choice among pictures, 44 × 44 at least: the icon of a service (W13) or of an entry of the practice page (W20); selected with the 2 px `border/brand` on `bg/brand-subtle`. Each has a name for a screen reader |
| Switch | On = False, True · State = Default, Disabled · Direction | – |
| Badge | Tone = Neutral, Brand, Success, Warning, Danger, Info · Direction | Label, Dot (for a state such as "Public"; `dot` in code) |
| Language Switch | State = Default, Hover, Pressed, Focus, Open · Direction | Code (text). A ghost button of at least 44 × 44: `Icon/globe` 20, the code in Label/Default, `Icon/chevron-down` 16 (turned 180° when open); padding 8 / 12, gap 8, radius md |
| Language Menu Item | State = Default, Hover, Focus · Selected = False, True · Direction | Code (text), Flag (swap of `Flag/sa`, `Flag/de`, `Flag/gb`). At least 44 high, padding 8 / 12, gap 12, radius sm; selected on `bg/brand-subtle` with `Icon/check` at the end; focus as an inset ring |
| Language Menu | Direction | 160 wide, `bg/surface-raised`, border default, Elevation/2, padding 4; items AR, DE, EN in this order, only the practice's languages; 4 below the trigger, aligned to its start edge. A practice with one language has no switch |
| Menu Item | State = Default, Hover, Focus · Tone = Default, Danger · Direction | Label, Icon. One action in a Menu, at least 44 high; Danger for what takes something away |
| Menu | Direction | The actions of one row (W15): 288 wide, `bg/surface-raised`, border default, Elevation/2, padding 4, below its "…" button and aligned to its end edge. In code `RowMenu` |
| Support Bar | Size = Desktop, Phone · Direction | Until, Note. On top of the main column of every page that someone from support opens: `Icon/life-buoy`, until when the access runs and what is recorded, on `bg/warning-subtle`; on a phone below the Compact Bar |
| Compact Bar | Direction | Show language switch. The frame's bar where the sidebar or the full header has no room: Practice Mark and name (which wraps, never cut off), Language Switch, `Icon/menu` as Icon Button; `bg/surface`, line `border/subtle` below |
| Compact Menu | Area = Dashboard, Portal, Practice page · Direction | The drawer it opens: 320 wide from the end edge, over `bg/overlay`, Elevation/3; the same head with `Icon/x`, then the items of the sidebar, the account and signing out |
| Save Bar | Size = Desktop, Phone · State = Unsaved, Saved, Failed · Direction | The end of a page of settings: what is the case ("You have unsaved changes", "Everything is saved" with `Icon/circle-check`, or why it failed with `Icon/triangle-alert`), then "Discard changes" (Ghost, only with changes) and "Save changes" (Primary, always enabled). It stays at the bottom of the window; on a phone the message stands above the buttons. Leaving the page with unsaved changes opens a Dialog first ("Leave without saving?": Keep editing, Primary, above Leave without saving, Secondary) |
| Flag/* | – | `sa` (Arabic), `de` (German), `gb` (English): 20 × 15 artwork with fixed colours like the logo, radius 2, a 1 px `border/subtle` outline; in code `public/flag-<country>.svg` and the `Flag` component |
| Avatar | Size = Small (32), Medium (40), Large (56), Extra large (96) | Initials, Show photo (a doctor's, public only with the doctor's consent, BR-24; never a patient's) |
| Photo Button | Direction | The avatar (48) with a small camera on its edge: opens the dialog about a doctor's photo (W15) |
| Time Slot | State = Available, Selected, Unavailable · Direction | Time |
| Calendar Day | State = Default, Today, Selected, Disabled | Day, Has slots |
| Service Card | State = Default, Selected · Direction | Title, Meta, Icon, Description, Show description, Referral, Show referral |
| Step | State = Upcoming, Current, Complete · Direction | Number, Label |
| Appointment Card | Status = Booked, Cancelled · Direction | Service, Date & time, Doctor, Day, Month, Show actions, Patient, Show patient (family bookings) |
| Calendar Event | State = Booked, Checked in, Available, Blocked · Direction | Title, Meta |
| Top App Bar | Type = Default, Large · Direction | Title, Show back, Show action |
| Tab Bar / Tab Bar Item | Direction / Active = True, False | Label, Icon |
| Segmented Control / Segment | Direction / Selected = True, False | Label |
| Sidebar / Sidebar Item | Direction / State = Default, Active · Direction | Label, Icon. The head is the Practice Mark with the practice's name (ADR 0016), the foot a small "Powered by MediBooker" |
| Alert | Tone = Info, Success, Warning, Danger · Direction | Title, Description, Show description. `ToneAlert` in code; `role="note"`, and `alert` only for what just went wrong |
| Toast | Tone = Info, Success, Danger · Direction | Message, Action label, Show action |
| Dialog | Direction | Title, Body, Show icon. In code 480 wide for a question, with Large buttons; 640 and 896 for a form |
| Empty State | – | Title, Text, Show button, Icon |
| List Item | Leading = Icon, Avatar, None · Trailing = Chevron, Switch, None · Direction | Title, Subtitle, Show subtitle, Icon |
| Stat Card | Size = Default, Compact · State = Default, Selected · Direction | Label, Value, Hint, Icon. Default: a number on "Today", which leads nowhere. Compact: a button above a list (W18); selected with the 2 px `border/brand` on `bg/brand-subtle` and a check in place of its icon, and no button while it counts nothing |
| Column Chart | View = Days, Month, Year, Time of day, One hour, One day, Few, Numbers · Direction | Show back (the way back from a pressed week or month). How much there was of one thing (W18): one series in `bg/brand`, never a colour per column. Columns at most 24 wide; up to 14 carry their number (7 on a phone), more have a scale and only the highest its number. Each column is a button as high as the chart; the opening hours stand behind the columns as one band of `bg/subtle` or several (a break closes the practice in between). "Numbers" is the same as a table |
| Bar List | Selection = None, One · Direction | How much of each kind, the most first; each row filters by its kind |
| Chart Tooltip | – | Value, When. On `bg/inverse`, the number first; on hover and on keyboard focus. Nothing stands only there |
| Appointment Row | Type = Header, Row · Direction | Time, Patient, Patient meta, Service, Doctor (+ exposed Status badge, Check-in button, Avatar) |
| Tab | State = Default, Selected · Direction | Label, Count, Show count |
| Note Card | Visibility = Internal, Shared · Direction | Initials, Author, Meta, Body, Edited, Show edited |
| Attachment Tile | Type = Image, Document · State = Default, Uploading · Direction | File name, Meta, Progress |
| Upload Dropzone | State = Default, Dragging | Title, Hint |
| Person Card | State = Default, Selected, Link · Direction | Initials, Name, Relation |
| Timeline Item | Direction | Month, Day, Title, Meta, Notes, Files |
| Patient Row | Type = Header, Row · Direction | Initials, Patient, Patient meta, Phone, Insurance, Family, Last visit, Next appointment |
| Portal Header | Size = Desktop, Compact · Direction | User name (+ exposed nav tabs `Nav Home`, `Nav Appointments`, `Nav Book`, `Nav Record`, `Nav Family`, `Language switch`, `Avatar`; Compact = tablet with menu button) |
| Practice Header | Direction | The head of the public pages: Practice Mark and name, section links, Language Switch, Sign in (Secondary), Book appointment (Primary); without what the practice does not have |
| Practice Footer | Size = Desktop, Phone · Direction | Name and address, the legal pages, "Online booking with" + Logo |
| Page Entry | Position = First, Middle, Last, Only · Direction | Icon, Title, Text, Show text, Note, Show note (for example "Not translated yet: Deutsch"). One entry of a list of the practice page in W20, with Edit, up, down and remove; `Position` decides which arrows there are |
| System/Push Notification | Platform = iOS, Android · Direction | App, Title, Body, Time (OS mock for push previews; texts follow BR-13/BR-20; pinned to Teal) |
| System/SMS Bubble | Direction | Text (OS messages-app mock for SMS previews; texts follow BR-21) |
| Doctor Option | State = Default, Selected | Name, Meta, Show meta, Show placeholder, Placeholder icon (round photo = image fill on the layer `Photo`, only with consent; "Any doctor" uses the placeholder) |
| Practice Mark | Size = Medium (40), Large (64) · Content = Initials, Logo | Initials: the one or two letters of W19, or those of the practice's name, on `bg/brand`. Logo: the practice's own on a light plate in both modes, as high as the mark and at most 120 wide. In the frame of every page, beside the name; in e-mails always the initials |
| Team Card | Direction | Initials, Name, Role, Languages, Show languages, Link ("About Dr. …"), Show link, Show initials, Show icon (the reception's card), Show photo (fills the circle, only with the person's consent) |
| Picture | Scene (drawn samples: no real room, no real person) | A picture of the practice: cover, never stretched, radius `lg`. Its description is its alternative text or stands below it |
| Picture Tile | Direction | Description. On PW17 and PW18: the whole tile is a button that opens the Lightbox |
| Picture Entry | Position = First, Middle, Last, Only · Direction | Title, Text, Note, Show text, Show note. A picture in W20: preview, description, its place or what is missing, arrows and edit |
| Lightbox | Size = Desktop, Phone · Direction | Description, Counter. One picture as large as the window allows, always dark; swipe, arrow keys (turned around in Arabic), Escape |
| Theme Swatch | Type = Preset, Custom · State = Default, Selected | Name, Caption, Show caption (preset = explicit `Brand` mode on the instance) |

Button has 48 variants (24 × Direction); the Direction axis is a mirror, not a design dimension.

Records & Family components map to the domain (`medibooker-domain`): Note Card = `ClinicalNote` (append-only; "Edited …" shows the latest version), Attachment Tile = `Attachment` (Uploading = before the scan finished), Person Card = a `Patient` profile in a family (Selected = booking target, Link = opens the profile), Timeline Item = one past visit in the record, Patient Row = staff patient list.

### Appointment status → Badge

| Status | Tone | English | Arabic |
|---|---|---|---|
| `BOOKED` | Brand | Booked | محجوز |
| `CHECKED_IN` | Info | Checked in | تم الحضور |
| `COMPLETED` | Success | Completed | مكتمل |
| `NO_SHOW` | Warning | No-show | لم يحضر |
| `CANCELLED` | Danger | Cancelled | ملغى |
| Slot `BLOCKED` | Neutral | Blocked | غير متاح |

## UX writing

- **Arabic:** Modern Standard Arabic, short and polite; address the patient directly; avoid colloquial forms and medical jargon. Gendered forms per patient where known, otherwise neutral phrasing.
- **English:** plain, sentence case, active verbs on buttons ("Book appointment", "Cancel appointment", "Continue"). Never "OK" or "Submit".
- Errors say what happened and what to do: "This time was just booked by someone else. Please choose another time." / "تم حجز هذا الموعد للتو. يرجى اختيار وقت آخر."
- Dates and times through `Intl` for the locale and clinic time zone ("Wed, 4 Nov 2026 · 09:30" / "الأربعاء، 4 نوفمبر 2026 · 09:30"). Check that weekday and date match in mock data.
- Sample data is always synthetic ("Sara Ahmed" / "سارة أحمد"). Never real patient data.

## Accessibility

- Contrast only from the semantic pairs above.
- Touch targets ≥ 44×44 pt on mobile (Large buttons are 48); on the web at least 24×24 with spacing.
- Visible focus on every interactive element.
- Never colour alone: statuses have text, selected slots have a check icon.
- Layouts reflow at 200 % text and with longer Arabic or English strings; no fixed heights on text containers.
- Respect reduced motion. Screen readers in both languages (VoiceOver/TalkBack in Arabic).

## Figma build notes (for `use_figma` scripts)

- Bind every fill, stroke, padding, gap and radius to a variable. Run the audit (SOLID paints without `boundVariables.color`, outside instances) after building; it must return 0.
- Spacers: an empty auto-layout frame defaults to 100 × 100 px. Use a plain 1 px high frame with Fill width.
- Set `layoutSizingHorizontal = 'FILL'` again after changing `layoutMode` of an appended frame.
- Arabic screens are generated from the English frame: clone → Typography mode Arabic → mirror (Direction = RTL, reverse horizontal rows, flip alignment, swap directional icons, move absolute children) → translate texts and TEXT properties → restore nested instance properties. Use symmetric padding (asymmetric padding is not mirrored).
- Dark rows are clones with Color mode Dark; nothing else changes. Theme examples are clones with a `Brand` mode.
- Load fallback fonts (Noto Sans Arabic, Noto Sans, Noto Sans Symbols 1/2) before touching text.
- A card moved from a horizontal row into a vertical column keeps `layoutGrow = 1` and collapses; set `layoutSizingVertical = 'HUG'` after moving it.
- Set `flowStartingPoints` in its own call and append flows one by one; combining it with many `setReactionsAsync` calls in one script failed with "duplicate input nodeIds".
- Inline SMS texts and placeholders in Figma use the same characters as production: straight apostrophes in English SMS (GSM-7).
- Before relying on a new screen, check the mock data against the other screens (same doctor not booked twice at one time; free slots in pickers must not collide with visible appointments; a patient's phone is not the clinic's phone).

## Token export pipeline

1. The `ui-designer` changes variables in Figma.
2. A read-only `use_figma` script dumps the variables (names, types, per-mode values, alias targets) into `packages/design-tokens/tokens/*.json`: W3C DTCG, aliases kept, one file per collection and mode (`primitives`, `brand.<preset>`, `color.<mode>`, `typography.<mode>`, `dimension`). `text-styles`, `elevation`, `layout` and `motion` have no Figma variables and are edited with the Figma styles or this skill.
3. `pnpm generate` runs `scripts/build-tokens.ts` and writes `css/tokens.css` (the Tailwind theme: Light in `@theme`, Dark in `[data-theme='dark']` and for `[data-theme='system']`, typography per `:lang()`, brand presets as `[data-brand='ocean']` etc. setting `--brand-50 … --brand-950`) and `src/generated/tokens.ts` (`BRAND_PRESETS`, `createColorTheme`, typography per locale, spacing, radius, motion) for React Native and e-mails. Set `data-theme` and `data-brand` on `<html>`; `data-theme="light"` or `"dark"` on a part of a page shows that theme there (the preview of W19). A custom practice colour overrides the `--brand-*` values at runtime.
4. `pnpm check:drift` and CI fail if the generated files are out of date.
