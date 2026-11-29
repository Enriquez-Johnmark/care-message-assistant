# Care Message Assistant

Helps a clinic's care team answer patients' portal messages. Red flags are caught in code before any model sees a message. Claude drafts a reply from the patient's record and the clinic's own guidance, code checks the draft against that record, and a clinician edits and approves the exact text before it reaches the patient. Every step is in an append-only audit log.

**Status:** built (M1–M7: data and FHIR; red flags and checks; sorting and drafting; logins, review and the log; sending and the portal; measurement; the showcase), with all 37 acceptance criteria proven ([the evidence page](docs/evidence/m6.html)), and a public [live demo](#live-demo) (M8: built and tested, all 46 criteria proven, [its evidence page](docs/evidence/m8.html); not yet deployed). See [`AGENTS.md`](AGENTS.md) for the phases and [`docs/architecture.md`](docs/architecture.md) for the build order.

The third of four healthcare projects, after [Lab Report Assistant](https://github.com/Enriquez-Johnmark/lab-report-assistant) and [Care Reminders](https://github.com/Enriquez-Johnmark/care-reminders). Made-up clinic, made-up patients: this repository contains no real patient data and names no real company outside its research notes.

## See it

A captioned walkthrough (1 min 23 s), from fetching the messages to the patient reading an approved reply: [`docs/showcase/walkthrough.mp4`](docs/showcase/walkthrough.mp4). Screenshots and how to make them again: [`docs/showcase/`](docs/showcase/README.md).

![Reviewing Claude's draft beside the patient's record](docs/showcase/desktop-3-review.png)

## Why

Patient portal messages rose about 150% from 2020 to 2025, and primary care physicians spend close to an hour a day in the inbox. AI-drafted replies are already offered inside the big record systems. Published studies find they don't save time, though clinicians report less burden. In one study, 7.7% of unedited drafts could have caused severe harm, most often by not telling the patient to seek urgent care. (Sources: [`docs/research/README.md`](docs/research/README.md).) So this project is about the parts that keep a patient safe, each enforced in code and tested.

## What it does

- **Red flags first, in code (`b1`–`b4`):** chest pain, trouble breathing, stroke signs, thoughts of suicide or self-harm, severe bleeding, a severe allergic reaction, fainting, overdose, and a stiff neck with fever. These are found in casual words, odd spelling and the subject line. A negated phrase ("no chest pain") is still flagged: a false alarm costs a moment, a miss can cost a life. A flagged message never reaches the model. It goes to the top of the inbox with the clinic's fixed urgent reply ready.
- **The model never sees who the patient is (`a2`):** names, birth date, phone, email and address are taken out of the message, however the patient wrote them. The model gets only the record's facts (conditions, medicines, allergies, recent results, appointments) and the clinic's versioned guidance (`c3`, `c4`).
- **Sorting:** the model sorts each message as medication, symptom, test result or admin. Admin messages are answered from the clinic's template, never drafted (`c2`). An answer that doesn't parse leaves the message for a person (`c1`). With no model at all, the clinician writes the reply by hand (`c5`).
- **Seven checks on every draft, against the message and the record (`d1`–`d7`):**
  - a diagnosis;
  - starting, stopping or changing a medicine or dose;
  - a medicine not in the record;
  - a number or date not in the message or the record;
  - a promise;
  - over 150 words, or above 8th-grade reading level;
  - a wrong fill-in.

  Each problem names its check and what it found. All 40 hand-written bad drafts are blocked, each by exactly the check it was written to trip (`i1`).
- **Review (`e1`–`e4`):** only a clinician approves a clinical reply; the front desk approves only the admin template. An approval binds the exact text by its hash. Edits and replies written by hand go through the same checks. A discarded draft needs a reason.
- **Sending (`f1`–`f4`):** nothing reaches the portal without an approval, and a reply is sent once even if approved twice at the same moment. Code adds the disclosure: "This reply was drafted with the help of AI and reviewed and approved by Dr. Example Lee. To reach a person, call (555) 010-0200." The reply is written to the clinic's FHIR server as a `Communication` answering the message, once, even after a crash.
- **The portal (`a4`):** a patient logs in with an emailed link and sees only their own messages and approved replies.
- **The activity log (`g1`–`g3`):** every step, with who and when. The database itself refuses to change or delete an entry. Each message has its timeline; the administrator sees the whole log, filtered.
- **Data (`a1`, `h2`):** 20 made-up patients and 80 labelled made-up messages, loaded into a local HAPI FHIR server and read back through a strict reader that refuses what it can't read, with the reason.

## How it measures up

On the 80 labelled messages ([`evalset/report.md`](evalset/report.md), from Claude Sonnet's recorded answers):

| Measure | Result |
|---|---|
| Red flags caught in code | 19 of 19; 3 false alarms, all negated phrases |
| Messages sorted to their labelled type | 57 of 58 |
| Claude's drafts passing every check | 31 of 34 (91%), at about US$0.01 a draft |

The red-flag list was written before the labelled messages were read and caught **12 of 19** on that blind run. It was then widened, so 19 of 19 is no measure of recall on new wording. The drafts first passed 27 of 34. Five false alarms in the checks were fixed, each with a test. The 3 drafts still blocked name the medicine the patient asked about, which the checks rightly stop ([`evalset/README.md`](evalset/README.md)). It claims no time saved.

## Try it

```bash
docker compose --profile fhir up -d          # Postgres, Mailpit (http://localhost:8025) and HAPI FHIR (port 8090)
cp .env.example .env
pnpm install && pnpm --dir web install && pnpm --dir web build
pnpm cli migrate
pnpm cli add-staff --email dr.lee@clinic.example.test --name "Dr. Example Lee" --role clinician
pnpm cli add-staff --email admin@clinic.example.test --name "Example Administrator" --role administrator
pnpm cli load-made-up                        # only a FHIR server on this computer is accepted
pnpm cli serve --recorded                    # http://127.0.0.1:3000, drafting from the recordings: no key, no cost
```

Log in as the administrator and press "Fetch new messages". Then log in as the clinician to review: login emails arrive in Mailpit. To see the portal, log in with a made-up patient's address, such as `maria.delgado@example.test`. `pnpm test` runs the tests (Postgres and HAPI FHIR must be running); `pnpm cli eval` rebuilds the measurement from the recordings.

Any real use would need a model provider that signs a business associate agreement. The README makes no compliance claim; it says what the code enforces and how it is tested.

## Live demo

A public demo, made for a founder to click through (to go live at `care-messages.johnmark.tech`). It runs only with `DEMO_MODE=1`; without it none of its routes exist and the login is the emailed link as always (`k1`).

- **No email to wait for (`k2`, `k8`, `k9`):** the login page is an email and password form with the demo accounts beneath it, each showing its email and the demo password (`made-up-data` unless `DEMO_PASSWORD` sets another); choosing one fills the form, and "Log in" enters as that account. A pair that matches no demo account is refused, checked in constant time before the database is read.

  | Demo account | Email |
  |---|---|
  | Dr. Example Lee, clinician | `dr.lee@clinic.example.test` |
  | The front desk | `desk@clinic.example.test` |
  | The administrator | `admin@clinic.example.test` |
  | Maria Delgado, a made-up patient (her portal) | `maria.delgado@example.test` |

  Every page after logging in says "Demo: made-up patients, made-up clinic." with "Switch account" and "Reset demo". A sent reply opens that patient's portal in one click.
- **Try a patient message (`k4`):** on the inbox, one click sends an example (chest pain, a refill, a test result) or the visitor's own words as a made-up patient. The message is written to the FHIR server and taken in exactly like a fetched one: the chest pain is caught by the red-flag list in code and no model is asked; a routine message is sorted and drafted by Claude, checked, and waits for the clinician to approve.
- **Live Claude, capped (`k5`):** messages a visitor writes go to Claude Sonnet live with the owner's key, up to `DEMO_DAILY_MODEL_CALLS` a day (by the server clock's UTC day). Past that, Claude's recorded answer where one exists (the examples have them), else no draft and the clinician writes the reply; the banner and the message say so. The 30 inbox messages are drafted from Claude's recorded answers, so a reset costs nothing. Set a monthly spending limit on the key in the Anthropic Console as well.
- **Reset (`k6`, `k7`):** a fresh demo, with the inbox taken in and drafted. A visitor may reset once every `DEMO_RESET_COOLDOWN_MINUTES`; the page says when the next is possible. It also resets itself each night. The app has one clinic and no clinic column, so each reset is a new database beside the home one: created, migrated, filled, switched to, and the old one dropped whole. No row of the activity log is ever changed or deleted.
- **One server per home database:** at start a demo drops any database its own resets made other than the current one, so two servers must not share a home database.
- **Changing the guidance** (as the administrator) changes what Claude is asked, so the examples' recorded answers no longer match it until the next reset: past the cap they then wait for a person.
- **Mail (`k3`):** demo mode refuses to start unless mail goes to Mailpit on this computer or a private network name, or nowhere (`MAILPIT_URL` unset).

### Settings

| Setting | Default | What it is |
|---|---|---|
| `DEMO_MODE` | off | `1` switches the demo on. |
| `DATABASE_URL` | none | **Secret** (holds the password). The demo's *home* database, holding only the demo's bookkeeping; its name is at most 39 of `a-z`, `0-9`, `_`. The role must be allowed to create databases (`CREATEDB`). |
| `OWNER_ANTHROPIC_API_KEY` | none | **Secret.** The owner's Claude key (never `ANTHROPIC_API_KEY`). Without it the demo uses the recorded answers only. |
| `DEMO_DAILY_MODEL_CALLS` | 200 | Live Claude calls a day (a tried message takes two: sorting and drafting). |
| `DEMO_DAILY_MESSAGES` | 300 | Messages visitors may try a day. |
| `DEMO_RESET_COOLDOWN_MINUTES` | 10 | How long after one reset a visitor may ask for the next. |
| `DEMO_NIGHTLY_RESET_UTC_HOUR` | 8 | The hour (UTC) of the nightly reset; 8 is midnight on the US west coast. |
| `DEMO_PASSWORD` | `made-up-data` | Every demo account's password. Shown on the login page to everyone, since it opens only made-up data; never logged. |
| `MAILPIT_URL` | unset | Unset: no mail at all. Otherwise Mailpit over http on `127.0.0.1`, `localhost` or a one-word host name such as `mailpit`. |
| `FHIR_URL` | `http://127.0.0.1:8090/fhir` | The demo's own HAPI FHIR server. The made-up data is loaded into it at start, and only into a server on this computer (`127.0.0.1` or `localhost`). |
| `PUBLIC_BASE_URL` | `http://BIND_ADDR` | The address visitors use, e.g. `https://care-messages.johnmark.tech`; posts must come from it, and the session cookie is `Secure` when it is https. |
| `BIND_ADDR` | `127.0.0.1:3000` | Where the server listens. |
| `WEB_DIR` | `web/dist` | The built React app. |

### Run it locally

```bash
docker compose --profile fhir up -d
pnpm install && pnpm --dir web install && pnpm --dir web build
psql postgres://care_messages:care_messages@localhost:5432/care_messages -c "create database care_messages_live"
DEMO_MODE=1 DATABASE_URL=postgres://care_messages:care_messages@localhost:5432/care_messages_live \
  MAILPIT_URL=http://127.0.0.1:8025 pnpm cli serve        # add OWNER_ANTHROPIC_API_KEY for live Claude
```

Then open http://127.0.0.1:3000. `pnpm --dir web e2e` with `E2E_DEMO_BASE_URL` set to the demo's address runs its browser test (it resets the demo, so start the server with `DEMO_RESET_COOLDOWN_MINUTES=0`).

## Licence

All rights reserved ([LICENSE](LICENSE)). The source is published to be read, not reused.
