# Threat model

The [resume processing update](resume-intelligence.md) supersedes the storage-only upload description below. Parser isolation, document consent, private erasure and remaining risks are detailed there.
Protect resumes, profile claims, application history, derived vectors, provider budgets and credentials. Trust boundaries cross browser, API, storage quarantine, worker, Atlas, Redis, identity provider and Gemini. Assume hostile uploads, malicious listings and authenticated users seeking another account's data.

## Implemented identity boundary

See ADR 003. Passwords use Argon2id with 64 MiB, three iterations and one lane. Unknown accounts use a dummy digest. Verification and recovery challenges use a single atomic consume operation on a SHA-256 digest with a 15-minute deadline. Mail fragments are removed from browser history after routing. Keep third-party scripts and link tracking off these pages.

The host-only production cookie uses the __Host- prefix, Secure, HttpOnly, SameSite=Lax and Path=/. MongoDB stores digests of random 256-bit session secrets. Idle expiry is 30 minutes and absolute expiry seven days, independently checked before TTL cleanup. Exact Origin plus a mandatory non-simple request header and restrictive CORS protect mutations. The header is a preflight requirement, not a secret. OAuth callbacks require server-side state and PKCE. No arbitrary return URLs are accepted.

Redis fixed windows of 15 minutes allow 40 authentication requests per IP, eight login attempts per address, three email requests per address and ten uploads per user. Redis failures block rate-limited operations. MongoDB loads the role and account version on each request. Only trusted operators provision admin roles. Admin status never overrides ownership. Authentication events and uploads are recorded with correlation IDs and pseudonymous subject IDs where available, with 90-day TTL.

## Residual risks and planned controls

The table below includes future controls. Signatures identify likely formats only. Files can contain harmful content. Current downloads use opaque names, attachment disposition and nosniff. No scanner, safe parser or content disarm service is active. Keep uploads restricted to trusted evaluation until scanning and cumulative quotas are available. Existing private reads use a single owner-scoped collection. Future feature collections, workers and retrieval require equivalent checks and tests. Do not mount private handlers before authentication.

Origin policy cannot stop same-origin script execution. Serve the SPA with restrictive script CSP, frame-ancestors none, no-referrer and HSTS at ingress. Exclude query strings, credentials, request bodies and mail links from proxy and telemetry logs. Limit request sizes and Argon2 concurrency at ingress. Fixed windows allow bursts, shared-IP throttling and targeted denial of service. MFA, breached-password screening, distributed abuse detection and independent audit retention remain pending. Audit writes are separate from mutations. Mailbox compromise and fresh stolen sessions remain risks. Erasure covers live records. Provider logs and backups follow separate retention schedules.

| Risk                            | Control and verification                                                                                                                                                                                                                                              |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cross-account reads             | Owner in every private query, object policy, cache key and worker check. Two-account tests cover IDs, cursors, citations, exports and vector hits.                                                                                                                    |
| Malicious uploads               | Five-minute signed policy with random key and size cap. Pin immutable object version. Check signatures, archive expansion, malware and parser limits in isolated no-network process. Reject macros, encrypted files and unsupported content. Test malformed fixtures. |
| Injection and browser execution | Typed allowlisted filters, no raw operators, plain text rendering, restrictive CSP and no arbitrary URL fetching. Treat model output as hostile. Test malicious listings and links.                                                                                   |
| Budget abuse or service loss    | Per-IP and per-account limits, bounded queues, transactional quotas and project spend alerts. Fail closed on missing controls. Test parallel requests and Redis loss.                                                                                                 |
| Sensitive disclosure            | TLS, managed encryption, separate least-privilege identities, restricted DB networking, secret rotation, redacted logs and no personal data in queue payloads. Inspect traces using synthetic markers.                                                                |
| Supply chain                    | Frozen installs, reviewed dependency updates, pinned CI actions, image scan and short-lived deployment credentials. Block unresolved critical findings.                                                                                                               |

## Proposed retention and incident handling

Require explicit consent before provider transfer including private embeddings. Strip contact details unless strictly needed. Review paid provider processing terms, residency and deletion guarantees before accepting real data. Revocation stops future calls and discards pending results. Already transmitted data follows provider terms.

Purge rejected uploads within 24h, exports after 24h, messages after 30 days and operational logs after 14 days. Keep confirmed records until removed. On deletion immediately deny access, invalidate sessions for account deletion and enqueue idempotent purge of objects, facts, chunks, dependent drafts, history and caches within 24h. Verify purge by inventory. Retain minimal pseudonymous deletion markers through a proposed 30-day backup window and replay before restoring access. Explain backup and provider limits in privacy notice.

For suspected disclosure isolate affected path, revoke credentials, preserve restricted audit evidence, determine scope, assess notification duties and verify containment before recovery. Residual risks include provider retention, compromised devices, extraction errors and imperfect semantic relevance.

## Discovery

[Retrieval controls and residual risks](discovery.md) cover consent, source authorization, provider transfer and prompt injection. Restrict feed configuration to operators and enforce an outbound network allowlist. Treat pasted links as unverified.

## Application data

Tracker notes, source links, historical scores and portable downloads are private. See [tracker controls](tracker.md) for opt-in retrieval, spreadsheet injection precautions, owner isolation, stale write rejection, deletion and aggregate-only operational access.
