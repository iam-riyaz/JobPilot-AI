# JobPilot AI architecture proposal

A single product codebase ships a browser bundle and one server image with API and worker entry points. The API owns request deadlines and transactions. Workers own slow operations. Each module exports application services and owns its collections. Cross-module calls use those services, including inside workers.

## Proposed workspace

    AGENTS.md
    apps/web/src/
      app/                 routing, providers, error boundaries
      features/            account, profile, discovery, match, studio, copilot, tracker, privacy
      components/ui/       accessible shadcn primitives
    apps/worker/src/       worker lifecycle, future queue consumers
    apps/api/src/          HTTP entrypoint and application factory
      modules/             identity, documents, profiles, jobs, matching, search,
                           writing, conversations, applications, usage, privacy
      platform/            config, HTTP, mongo, queue, storage, Gemini adapters, telemetry
    packages/config/       environment, logging, shared connection lifecycle
    packages/ai/           generation and embedding ports
    packages/ui/           shared React primitives
    packages/contracts/    Zod DTOs, error codes, OpenAPI generation
    tests/                 browser journeys, ingestion fixtures, retrieval evaluations
    ops/                   container definitions, indexes, migrations, runbooks
    docs/decisions/
    .github/workflows/

Modules start with routes, use cases and repositories. Keep scoring pure. Share wire contracts only. The browser imports no server code. Query keys include account and resource revision. Clear caches on logout. Poll active operations with backoff and stop on terminal status.

## Dependency plan

| Area         | Selection                                                                                            |
| ------------ | ---------------------------------------------------------------------------------------------------- |
| Toolchain    | Supported Node LTS, pnpm pinned via packageManager, TypeScript strict, ESLint, Prettier              |
| Browser      | React, React Router, Vite, Tailwind CSS, shadcn/ui, @tanstack/react-query, Zustand, React Hook Form  |
| HTTP         | Express, Zod, helmet, openid-client, pino, pino-http                                                 |
| Persistence  | Mongoose, BullMQ, ioredis, S3 SDK with signed URLs                                                   |
| Processing   | pdfjs-dist, mammoth raw text, isolated malware scanner, @google/genai                                |
| Verification | Vitest, Testing Library, Supertest, Testcontainers, Playwright, axe-core, dedicated Atlas test index |

Resolve compatible supported releases and commit a frozen lockfile in phase 1. Review parser advisories and transitive licenses.

## Durable work

1. In one Atlas transaction persist source revision, usage reservation if needed and queued operation. The operation doubles as an outbox record.
2. Dispatcher leases due records atomically and enqueues opaque operation IDs as BullMQ job IDs. Reconcile stale queued or expired leases every minute. Redis loss must be recoverable from Atlas.
3. Worker claims via conditional update with fencing token. Recheck owner, consent, source version and deletion flag before external calls and before committing. Commit result, usage settlement and terminal state together only for current token. Unique result key suppresses duplicates.
4. Bound provider calls to 30 seconds and processing to 120 seconds per attempt. Retry known transient safe failures up to three total attempts with jitter and Retry-After. Invalid files and rejected content fail immediately. Quarantine ambiguous billable timeouts for reconciliation. External billing cannot be guaranteed exactly once.
5. Cap worker concurrency initially at two per process. Separate interactive and bulk queues. Surface failure reason and permitted retry. Stop claiming on shutdown and drain within lease.

See [requirements](product-requirements.md), [data](data-model.md), [HTTP](api-design.md), [AI](ai-architecture.md), [threats](security-threat-model.md), [operations](deployment.md), [trade-offs](decisions/001-foundations.md) and [delivery gates](implementation-roadmap.md).
