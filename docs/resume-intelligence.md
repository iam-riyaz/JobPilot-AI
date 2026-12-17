# Resume Intelligence

Sign in at /login and open /resumes from /account. Use the API and worker together with the local replica set and Redis. Set the worker's AI_ENABLED, GEMINI_API_KEY and explicitly approved AI_GENERATION_MODEL as described in [AI runtime](ai-runtime.md). No model is substituted. The workspace requires affirmative consent for analysis. Older account files stay private and are never automatically sent to Google. Re-upload a legacy file to analyze it.

## Data and evidence

Each document version is an owner-scoped privateResources record. A family UUID links uploads. Identical bytes within one account return the existing version. SHA-256 deduplication never crosses accounts. At most 100 stored files per user. Version labels reflect the remaining versions in creation order. Stored source text is normalized with NFKC, blank lines removed and whitespace collapsed. The preview shows numbered normalized text rather than the original page layout.

The provider returns up to 100 category, line and quote triples. The nine categories cover the summary, skills, employment, education, projects, certifications, explicit experience duration, technologies and achievements. Every quote must occur on the specified allowed source line. Missing or ambiguous durations stay unknown. No date arithmetic or tenure estimates are used. Select a line and add it under a category, shorten an excerpt to a matching substring, or remove an incorrect claim. Change original wording by uploading a new version. Each save checks the previous revision and retains a snapshot. The limit is 20 manual saves. Embeddings describe source text and remain unchanged by review.

A quote check proves provenance, not truth, interpretation or completeness. Review context including negations. No ATS guarantees. Resume processing extends the original dictionary-only boundary. The provider receives filtered lines, with common contact, sensitive and instruction-bearing lines excluded. This filter can miss names, obfuscated contact information and indirect instructions. Do not submit sensitive content without reviewing the provider terms.

## Asynchronous behavior

MongoDB pending records serve as the durable dispatch list. The worker scans once per second. BullMQ carries an opaque run UUID, never document text. A conditional claim and fresh fencing token guard every worker write. A two-minute expired lease fails closed. Failed or cancelled versions without manual edits can be explicitly retried with consent. Cancellation blocks final writes and interrupts outstanding model requests where supported. A parser already running may finish locally. In-flight provider requests cannot be recalled.

Each provider operation shares the per-user monthly attempt counter. Normally a successful run uses one structured generation and one 768-dimensional embedding. Each can consume up to three transport attempts. Transient unavailability permits up to three queue deliveries with exponential backoff and jitter. Ambiguous timeouts require user review. Reprocessing can incur additional charges. A completed vector and extracted claims are committed together. With AI unavailable, the workspace reports failure and keeps readable local evidence available for manual classification. No simulated profile is substituted.

## Limits and residual risks

- Maximum file size 5 MiB. Pasted text is subject to the API JSON byte limit too. At most 24,000 normalized characters, 500 lines and 800 characters per line.
- PDF.js checks actual PDF page count against 20. DOCX has no canonical page layout. Reject counts above 20 using stored page metadata, explicit breaks and rendered breaks. Missing or stale metadata can undercount visual pages. Exact visual enforcement requires a controlled rendering service.
- DOCX inspection limits declared expansion to 20 million bytes, 500 entries and 4 million bytes of main XML. Reject embedded file paths, macro projects and XML document types. Only main document paragraphs are parsed. Headers, footers, images and complex layouts may lose information.
- A separate Node process with restricted filesystem permissions, empty environment, 160 MiB V8 old-space limit and 15-second deadline handles parsing. This is not a hardened OS sandbox or malware scan. Enforce container memory and network restrictions and add malware quarantine before broad public uploads.
- Very little readable text prompts OCR or paste instructions. Mixed image and text pages may still omit material. Password-protected and malformed files may require a fresh export.
- Deleting one version removes original bytes, normalized text, vector, extracted profile and review history in one owner-filtered deletion. Delete each version to remove a family, or erase the account. Jobs cannot recreate removed records. Retention of backups, provider records and minimized usage telemetry follows separate policies.

## API under /api/v1

| Method and route         | Contract                                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| POST /resumes            | Raw octet stream or JSON with text. Optional percent-encoded X-Resume-Title, consent=yes and family query parameter for a new version |
| GET /resumes             | Owner's version summaries, newest first                                                                                               |
| GET /resumes/:id         | Private attachment                                                                                                                    |
| GET /resumes/:id/profile | Processing state, source lines, evidence and history. Excludes vector and original bytes                                              |
| POST /resumes/:id/review | Current revision and corrected claims                                                                                                 |
| POST /resumes/:id/cancel | Stop pending or processing work                                                                                                       |
| POST /resumes/:id/retry  | Explicit consent true for fresh run                                                                                                   |
| DELETE /resumes/:id      | Permanently remove this version                                                                                                       |

All mutations require the authenticated session, exact Origin and X-JobPilot header. Upload and retry each have a separate ten-request window per account per 15 minutes.

## Verification

Run pnpm test:resumes for synthetic parser checks. Run pnpm deps:up then pnpm test:auth for ownership, real queue and browser workflows. The queue test injects a provider double to exercise failures, retries, validation and persistence. The browser test uses disabled AI and local review. The 20 generated samples exercise file extraction only. They do not establish the roadmap's real-model skill precision target.
