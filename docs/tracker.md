# Applications, analytics and privacy

Open Account → Application tracker. Create a record directly, or choose Track application on a listing. Saving a discovery listing alone does not create a tracker record. This keeps the shortlist independent from applications. A tracked role remains available when a listing expires.

## Workflow

Move a card between any two stages by dragging it or using its stage selector. On a small screen, scroll horizontally or use Table. Open a role to change details, review timestamped transitions or delete it. Search uses case-insensitive substring matching on role and company and optionally notes. Sort by update time, company, application date or next follow-up. CSV exports the current filtered order and includes private notes even when hidden. Quoted fields and formula prefixes are escaped. Treat downloaded files as private.

Entering Applied for the first time defaults an omitted application date to the current UTC date. Historical applications should supply their real date. Each record has one current interview date and follow-up date. The tracker checks due reminders on load and refreshes the UTC day every minute while open. Rejected and Withdrawn records are excluded. Clear or reschedule the date to dismiss. Reminders are in-app only. No messages are sent.

Resume IDs identify uploaded versions. A saved cover letter is identified by the listing, resume version and timestamp of a confirmed tailoring edit. The selector excludes unrelated drafts. At attachment time the server recomputes the offline rubric from the saved confirmed lines and priorities. Semantic similarity is unavailable for this snapshot. A historical title, identifiers and derived compatibility stay with the application when its source is removed. Deleting an application removes the snapshot, notes, history and its indexed passages. An account deletion covers all of these records.

## Calculations

The API aggregates current owner-scoped records with a MongoDB facet pipeline. Search and view filters do not affect analytics. Deleting a record removes it from all cohorts.

| Measure              | Definition                                                                                                                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tracked              | All application records including Saved and Preparing                                                                                                                                                                          |
| Stage totals         | Count grouped by current stage, including zero for unused stages                                                                                                                                                               |
| Submitted            | Explicit application date or at least one transition into Applied, Screening, Interview or Offer, including initial stage                                                                                                      |
| Interview conversion | Distinct records ever in Interview divided by submitted records. Repeat visits count once. An interview date or an offer alone does not imply an Interview transition. No denominator displays a dash.                         |
| Trend                | Count grouped by application date YYYY-MM, latest twelve populated months, undated records excluded                                                                                                                            |
| Mean compatibility   | Arithmetic mean of numeric saved application snapshots, including zero. No linked reports displays a dash.                                                                                                                     |
| Missing skills       | Ten most frequent distinct missing terms across linked assessments, one occurrence per role, alphabetical tie break                                                                                                            |
| AI usage             | Reserved provider attempts this UTC month including retries, across background and interactive processing. No reservation means zero. The limit is the lesser of personal and server limits.                                   |
| Admin                | Current MongoDB and Redis probes, stored listing count and latest import, persisted processing states including failures, and last 24 hours of recorded AI attempts and failures. Token totals cover only fully metered calls. |

The operations view reports durable processing states, not every transient Redis retry. A datastore outage may prevent login or loading the view. Use infrastructure monitoring and health probes independently. There is no live provider polling or external ingestion just to render this dashboard.

## API and persistence

Use the existing authenticated /api/v1 session. All mutations require same-origin JSON and X-JobPilot. Runtime contracts are in packages/contracts/src/tracker.ts. All records use privateResources with kind applications. Compound indexes cover owner, kind, updated time, stage and date. A 500-record limit per owner and 200 transitions per record bound the board and its history. Reaching either write limit returns 429. Notes are limited to 4,000 characters.

- GET /tracker returns the bounded board. GET /tracker/options accepts an optional job UUID and returns authorized document choices.
- POST /tracker/{uuid} accepts expected and fields. Create with an unused client UUID and null expected. Replace with the current revision. The server derives owner, history, counters and score. DELETE /tracker/{uuid} requires expected. Foreign records cannot be read or modified. A stale write returns 409. The client rolls back optimistic changes, refreshes the board and tells the user to reopen the record. Duplicate submissions cannot append a transition twice.
- GET /analytics returns the calculations above. GET and POST /settings read and update display name, note visibility, reminder preference and monthly attempt limit. A zero quota blocks new reservations. It cannot recall an in-flight request.
- GET /settings/export streams private NDJSON with preferences, application records, private documents including original bytes, and jobs. Vectors, session credentials and password hashes are excluded. Original binary buffers are serialized as byte arrays. Verify the final complete marker before trusting the file. Large downloads can be interrupted. Exports are rate limited and are not point-in-time backups.
- DELETE /me uses the existing explicit confirmation and five-minute fresh-login requirement. Local account records and usage counters are removed transactionally. Aggregate telemetry, audit records, backups and provider retention follow separate policies.
- GET /admin/operations checks the current database role before aggregation. No raw notes, conversation content, resumes, credentials, user identities or queue payloads are included. Assign admin roles only via restricted database administration. There is no self-promotion endpoint.

Notes are excluded from retrieval by default. A user must opt in on the application and separately initiate discovery indexing. Editing or revoking notes invalidates indexed excerpts. Hiding notes on the board only changes presentation and search. The account download and CSV still contain notes.

## Verification

Run pnpm deps:up and pnpm test:auth. The suite exercises authorization, stale writes, 25 transitions and duplicate retries, linked evidence, independently expected metrics, quota validation, account export and erasure, admin restrictions, drag and keyboard alternatives, browser conflict recovery and CSV downloads. Additional AI queue and retrieval checks run with AI_QUEUE_TEST=1 pnpm test:ai and pnpm test:discovery. Use synthetic records. Production load, backup restoration and live provider checks require a separate environment.
