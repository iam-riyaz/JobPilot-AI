# Deployment and operating envelope

Proposed single-region pilot. Serve Vite assets via CDN and proxy /api to a long-running Express container on the same TLS origin. Run a private BullMQ worker from the same immutable image with separate credentials and an isolated parser sandbox. Only worker processes need Gemini access. Use private versioned object storage with lifecycle rules, Atlas replica set with transactions, Search and Vector Search, and managed Redis with TLS, persistence and noeviction. Verify BullMQ command compatibility and Atlas tier limits before procurement. Use a managed OIDC tenant, DNS, certificate automation and centralized logs, metrics and alerting. Job ingestion requires a permitted feed with explicit storage, embedding and display rights.

Separate development, staging and production identities, databases, queues, buckets and budgets. Local integration uses disposable Mongo replica set and Redis. Validate vector behavior on isolated Atlas. Validate origin, issuer, audience, database URIs, storage, limits and enabled model configuration using Zod at startup. Inject secrets at runtime. Expose only public settings to Vite.

## Monthly planning estimate in USD

Illustrative allowances for 100 active users and a small catalog. These are assumptions pending regional quotes. No free credits assumed.

| Component                                   | Low | High |
| ------------------------------------------- | --: | ---: |
| Web delivery, DNS and TLS                   |   1 |   10 |
| API and worker compute                      |  25 |   80 |
| Atlas including search capacity and backups |  60 |  180 |
| Redis                                       |  10 |   40 |
| Storage, scanning and transfer              |   5 |   25 |
| Identity and observability                  |   0 |   40 |
| Infrastructure subtotal                     | 101 |  375 |
| Illustrative AI usage                       |  12 |   12 |
| Total before feed                           | 113 |  387 |

Sensitivity example only. At 2,000 requests × 3,000 input and 800 billed output tokens, assume $0.50 and $4 per million respectively. Add 10M embedding tokens at $0.20 per million. Total $11.40 rounded up to $12. Replace these hypothetical rates with [published pricing](https://ai.google.dev/gemini-api/docs/pricing) for approved models including thinking, retries and reindexing. Feed licensing, taxes, staging, dedicated search nodes and multi-region redundancy are excluded. Check [Atlas pricing](https://www.mongodb.com/pricing) against actual vector memory. 100k × 768 float32 values require about 293 MiB before index overhead and replicas. Alert at 70% and 90% of monthly budget.

## Delivery and recovery

GitHub Actions runs frozen install, lint, strict typecheck, tests, secret and dependency scans, image build and staging smoke tests. Apply additive migrations and wait for indexes before enabling reads. Verify model gate separately. Promote the tested digest after review. Roll back traffic to prior digest and index alias on regression. Delay destructive migrations until rollback window closes.

Expose minimal liveness and readiness endpoints. Alert on 5xx above 2% for five minutes, oldest interactive job over two minutes, failed purges, index lag and model drift. Scale workers within provider limits. During Redis loss pause dispatch and reconcile operations after recovery. During Atlas loss reject protected requests. Target RPO 1h and RTO 4h subject to backup tier. Test point-in-time restore quarterly including erasure replay.

Public GitHub release needs a README with setup, architecture diagram, synthetic walkthrough, screenshots, limitations, API reference, measured evaluation method, cost assumptions and verified deployment link. Include SECURITY.md, contribution guide, license decision and sanitized environment template. Review history for secrets and personal data before publication.
