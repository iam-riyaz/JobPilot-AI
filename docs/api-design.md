# REST boundary

## Current route map

All paths below use /api/v1. Use the exact configured browser Origin, the session cookie and X-JobPilot set to 1 on writes. Errors use error.code, error.message and meta.requestId. Read the matching contract in packages/contracts/src before sending a write.

| Scope                             | Methods and routes                                                                                                                                                                 |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity                          | GET /auth/options, /auth/google, /auth/google/callback and /me. POST /auth/register, /auth/complete, /auth/login, /auth/forgot and /sessions/rotate. DELETE /sessions/:id and /me. |
| [Resumes](resume-intelligence.md) | GET or POST /resumes. GET or DELETE /resumes/:id. GET /resumes/:id/profile. POST /resumes/:id/{review,cancel,retry}.                                                               |
| [Discovery](discovery.md)         | GET /jobs. POST /jobs/search, /jobs/import, /jobs/index, /jobs/ask and /jobs/:id/save. DELETE /jobs/:id.                                                                           |
| [Analysis](compatibility.md)      | POST /match/:job/:resume/{open,assist,score,save}.                                                                                                                                 |
| [Applications](tracker.md)        | GET /tracker, /tracker/options and /analytics. POST or DELETE /tracker/:id. GET or POST /settings. GET /settings/export.                                                           |
| Operations                        | Admin GET /admin/audit and /admin/operations. Public GET /health/live, /health/ready and /openapi.json. OpenAPI coverage is limited to operational endpoints.                      |

## Original design proposal

The following planning table includes future routes. Use the current map above for integrations.

Same-origin /api/v1. JSON responses use {data, meta:{requestId,nextCursor?}} or {error:{code,message,fields?},meta:{requestId}}. Redirects, binary transfers and empty 204 responses are exceptions. Return X-Request-ID throughout. Reject unknown fields, unexpected media, oversized input and invalid identifiers. Use scoped opaque cursors with stable _id tie-breaker, default 20 and maximum 50. Private responses use no-store.

| Routes relative to prefix                                 | Behavior                                                                                                             |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| GET /auth/start, GET /auth/callback                       | OIDC redirects described in [security](security-threat-model.md)                                                     |
| GET, PATCH, DELETE /me                                    | Account, preferences and consent, asynchronous erasure                                                               |
| GET /sessions, DELETE /sessions/:id                       | List devices and revoke, including current logout                                                                    |
| POST /uploads, POST /uploads/:id/completion               | Issue restricted upload policy then verify and queue parsing                                                         |
| GET, DELETE /documents/:id                                | Inspect state or start cascading deletion                                                                            |
| GET /profile, PUT /profile                                | Read and confirm a new fact revision                                                                                 |
| POST /jobs, GET /jobs, GET /jobs/:scope/:id               | Private creation, paged lexical browsing and authorized detail                                                       |
| POST /searches, POST /recommendations                     | Queue semantic query or profile retrieval with filters                                                               |
| POST /matches                                             | Score confirmed requirements against confirmed profile revision                                                      |
| POST /extractions                                         | Queue structured extraction for owned document or accessible job                                                     |
| POST /artifacts, GET /artifacts/:id, PATCH /artifacts/:id | Request tailoring, letter or interview kit, inspect, approve edits                                                   |
| POST /threads/:id/messages, GET /threads/:id/messages     | Queue scoped question or page history. First write creates owned thread atomically using client UUID scoped by owner |
| GET, POST /applications, PATCH /applications/:id          | Filter list, create, transition with version check                                                                   |
| GET /analytics, GET /usage                                | Bounded UTC cohort summary and metering                                                                              |
| POST /exports, GET /operations/:id                        | Queue archive, poll state and authorized result link                                                                 |

Use 201 for created resources. Async writes return 202 with Location and operation ID. States are queued, running, succeeded, failed, cancelled or needs_review. Require Idempotency-Key on creation and queued requests. Same owner, action and key replay original result for 24h. Changed canonical body returns 409. Use If-Match on mutable versioned resources with 412 for stale writes. Deletion remains idempotent.

For example POST /matches takes jobRef, jobRevision, profileRevision and confirmed requirements with source spans. Return score, rubricVersion and component rows with weight, earned, evidenceIds and gaps. Reject stale sources with 409. Map validation to 422, auth to 401, CSRF to 403, missing or foreign resources to 404, size to 413, quota to 429 with Retry-After and unavailable dependencies to 503. Central middleware strips stack traces and provider payloads. Generate OpenAPI from contract schemas and test real responses against it.

## Implemented operational surface

Only the following GET endpoints are available. All other product routes above are planned.

| URL                  | Response                                                                  |
| -------------------- | ------------------------------------------------------------------------- |
| /api/v1/health/live  | 200 with alive while the HTTP process responds                            |
| /api/v1/health/ready | 200 with ready only after both live pings. 503 with UNAVAILABLE otherwise |
| /api/v1/openapi.json | Raw OpenAPI 3.1 document with JSON Schemas generated from Zod             |

Each response carries a fresh X-Request-ID. Client IDs are ignored. Failed probes never identify individual services. JSON payloads default to 64 KiB with compression disabled. Malformed JSON returns 400, oversized requests 413, unsupported types 415 and application deadline expiry 504. Transport failures before Express may close the socket or return native HTTP errors.

## Identity routes shipped in phase 1b

All paths use /api/v1. Supply the exact browser Origin and X-JobPilot header with value 1 on every mutation. Unknown request properties are rejected on account forms. No bearer credentials are returned to JavaScript.

| Method and path                         | Input or behavior                                                                        |
| --------------------------------------- | ---------------------------------------------------------------------------------------- |
| GET /auth/options                       | Available sign-in methods                                                                |
| POST /auth/register, /auth/forgot       | Email only. Generic confirmation. Follow the emailed fragment link                       |
| POST /auth/complete                     | Token and password, 15–128 characters. Sets first password or replaces it                |
| POST /auth/login                        | Email and password. Creates cookie                                                       |
| GET /auth/google, /auth/google/callback | Google redirects and verified callback                                                   |
| GET /me                                 | Email, role, current session ID, up to 50 sessions and 100 private resume references     |
| POST /sessions/rotate                   | Replace current credential                                                               |
| DELETE /sessions/:id                    | Revoke owned session. Current ID logs out                                                |
| DELETE /me                              | Send confirm equal to DELETE within five minutes of login                                |
| POST /resumes                           | Raw application/octet-stream up to 5 MiB. Server detects PDF or DOCX                     |
| GET /:kind/:id                          | Owned resume, conversation, application or document by UUID. Use plural collection names |
| GET /admin/audit                        | Last 50 security events. Admin only                                                      |

The original route catalog is a plan. These routes supersede conflicting identity proposals. The generated OpenAPI endpoint still covers operational probes only.

See [implemented private discovery endpoints](discovery.md#api-and-ranking) for the current jobs contract. These supersede the proposed jobs routes above.

See [compatibility actions](compatibility.md#data-authorization-and-ai) for authenticated analysis, AI review and saved selections.

See [application, analytics, privacy and operations APIs](tracker.md#api-and-persistence) for the implemented tracker contract.

## Implemented operational telemetry

GET /api/v1/admin/operations requires an active admin session. The response adds http counters (requests, errors, aborted), depths (name, waiting, active, delayed, failed) and 24-hour usage (attempts, failures, metered, tokens, priced, estimatedUsd, meanMs, failureRate). A null rate or mean means no samples. A null depths field indicates unavailable telemetry. Treat estimatedUsd as unavailable when priced is zero. See [operations](operations-runbook.md) for scope and reset semantics. Dependency-gated routes can return the standard UNAVAILABLE envelope with HTTP 503. Liveness remains independent.
