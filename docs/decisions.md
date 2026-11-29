# Decisions

Approved by the owner, newest last.

## 2026-11-10 (recorded in Lab Report Assistant's `docs/decisions.md`)

- **A healthcare series:** four portfolio projects, each in its own repository, built one at a time, each finished before the next: lab reports, care follow-up reminders, a care-team message assistant (this one) and a record-access audit.
- **Language:** TypeScript, with React pages.

## 2026-11-11

- **Repository:** created by the owner; work starts once Care Reminders is finished.
- **Wording of the real-company rule:** research documents may name real companies as cited sources.

## 2026-11-11 (later): standing approval

- **Standing approval:** the owner approved in advance every recommendation put to them ("approved if it's your recommendation, yes to all"; recorded first in Care Reminders' `docs/decisions.md`). Each decision below was taken under it, as recommended in `docs/research/README.md` (Open decisions).
- **Research:** done; started once Care Reminders was finished.
- **Brief, Round 1** (all eleven as recommended; `docs/product/brief.md`):
  1. Scope: replies to portal messages for one made-up primary care clinic, inside the clinic's queue; no patient chat, no auto-replies, no other channels.
  2. Four message types (medication/refill, symptom, test result, scheduling/admin), each tagged; scheduling and admin answered from fixed templates, not the model.
  3. The model sees only the message plus active conditions, current medications, allergies, the last 12 months of observations and upcoming appointments; never a name, date of birth, address, record number or contact details.
  4. The clinic's own written guidance goes to the model as versioned text; each draft records the version.
  5. A fixed, tested red-flag list runs in code before any model call; a flagged message gets no AI draft, goes to the top of the queue with a fixed "call 911 / 988 / the clinic now" reply; the model may raise urgency, never lower it.
  6. Blocking checks: no diagnosis; no starting, stopping or changing a medicine or dose; no medicine, value or date not in the record; no promise; within a length and about grade 8.
  7. Only a clinician approves, bound to the text's hash; any edit needs a new approval and is checked again.
  8. Every sent reply ends with the disclosure "This reply was drafted with the help of AI and reviewed and approved by [clinician]. To reach a person, call [clinic phone]."
  9. Replies go back into the made-up portal; messages are FHIR `Communication` linked by `inResponseTo`, from a pinned local HAPI FHIR server; no email or SMS.
  10. Measurement on about 80 labelled made-up messages: red-flag recall (target 100%), check pass/fail rates, unedited/edited/discarded shares, approval time; no claim of time saved.
  11. Claude Sonnet through `OWNER_ANTHROPIC_API_KEY`; the README states real use needs a provider that signs a BAA.
- **Spec** (as recommended; `docs/product/spec.md`): Example Community Clinic with an administrator, a clinician and front desk; 20 made-up patients and 80 labelled messages; a fixed red-flag list matched in code before any model, negations still flagged; admin messages from templates; seven blocking checks; only clinicians approve clinical replies; replies sent once into the portal with a disclosure added by code and written back as FHIR `Communication`; an append-only log; measurement on the labelled set, 40 bad drafts and Claude's recorded drafts; 37 acceptance criteria (A1–J1).
- **Architecture** (as recommended; `docs/architecture.md`): one TypeScript package (Fastify, `pg`, zod, the Anthropic SDK) with the React app in `web/`; the rules in `src/core/`; red flags run before the model client is built; recorded answers; approval and sending in one transaction, the FHIR write by conditional create; emailed-link logins; an append-only log enforced by a trigger; build order M1–M7.
- **Build:** approved; M1 starts.

## 2026-11-28

- **Each product gets its own look, at the owner's request; method: Impeccable's playbooks** (github.com/pbakaus/impeccable, Apache-2.0, followed by hand). The four healthcare apps had shared one look (IBM Plex Sans, a teal accent on a warm off-white ground). Care Message Assistant's look is now the nurse's handoff, urgent first, then routine, read fast; only the visual layer changed, never a page, a rule, an API call or an accessible name:
  - **Type:** Public Sans, one family, self-hosted from `@fontsource-variable/public-sans` (5.3.0); a fixed scale of about 1.15 a step, dense 14px rows and 15px reading text for messages, drafts and guidance; tabular numerals in tables and times.
  - **Palette (light only, as before):** a dark slate-blue rail (`oklch(0.28 0.04 235)`) holding the places and the account, a light cool ground with white panels, slate-blue primary actions. Triage has three colours of its own (red flag, today, routine), used for urgency and nowhere else; a failed check is raspberry, never the red-flag red. All text pairs were measured at 4.5:1 or more.
  - **Signature move:** the inbox in triage lanes, one row group per priority with the lane named down its first column, flagged messages first with the rule that caught them and the words it found. On a message, each sentence of the draft that names something in the record is dotted underneath; pointing at it or focusing it lights the record line it rests on, and the reverse. The trace matches words and is a reading aid only; the checks that block a draft stay in the API.
- **A public live demo** (approved by the owner): the four healthcare apps go live as public demos on one server, each on its own subdomain of johnmark.tech; this one at `care-messages.johnmark.tech`, so a healthcare founder can click in and try it. The owner's words: use their own Claude API key (live AI), demo credentials, made-up data, and a "Reset demo". Quality over breadth. Built as M8 (K1–K8):
  - **Demo mode** only with `DEMO_MODE=1`: one-click demo accounts for the clinician, the front desk, the administrator and one made-up patient; a banner on every page; the patient's portal reachable from a sent reply; refused unless mail goes to Mailpit or nowhere.
  - **Try a patient message:** a labelled form with examples, one urgent (chest pain), entering a message through the FHIR server and the same intake as a fetched one, so the red flag is caught in code before any model.
  - **Live Claude** with `OWNER_ANTHROPIC_API_KEY`, the app's model (Claude Sonnet), capped at 200 live calls a day (a setting); past the cap, recorded answers where they exist, else a person writes the reply; the page says so. The inbox is drafted from the recorded answers, so resets cost nothing.
  - **Reset:** a fresh database per reset, since the app has one clinic and no tenant column; a 10-minute cooldown (a setting) and a nightly reset; the activity log is never changed or deleted row by row, and its trigger is never turned off.

## 2026-11-29

- **The demo logs in with an email and password, as Lab Report Assistant's does** (owner: give the other three demos "the same email-and-password login, so all four match", and "make it fast"). In demo mode the login page is an email and password form with the four demo accounts beneath it: Dr. Example Lee, clinician (`dr.lee@clinic.example.test`); the front desk (`desk@clinic.example.test`); the administrator (`admin@clinic.example.test`); and Maria Delgado, a made-up patient (`maria.delgado@example.test`), whose account opens her portal. Each card shows its role, email and the demo password; choosing one fills both fields and moves to "Log in", never logging in by itself. The password is a setting, `DEMO_PASSWORD`, by default `made-up-data` (the same as Lab Report Assistant's), published on the page because it opens only made-up data; it is checked in constant time before anything is read from the database, and never logged. The one-click "Enter" is gone; a sent reply still opens its patient's portal in one click, now on its own demo route. The banner leaves the login page and stays on every page after it. Outside demo mode nothing changes. K2 amended and K9 added in `docs/product/spec.md`.
