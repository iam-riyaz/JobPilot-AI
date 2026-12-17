# JobPilot AI

[Open live demo](https://jobpilot-ai-demo.vercel.app/) · [GitHub repository](https://github.com/iam-riyaz/JobPilot-AI) · [Architecture](docs/architecture.md) · [HTTP routes](docs/api-design.md) · [Test evidence](docs/testing-report.md) · [Deployment](docs/deployment.md) · [MIT](LICENSE)

JobPilot connects resume evidence to job discovery, application drafts and a revisioned application tracker. A candidate can check which source lines support a suggestion, review an edit and undo a saved version. The compatibility estimate comes from a [versioned scoring rubric](docs/compatibility.md). Employers use different criteria.

**Portfolio preview** — The screenshots below show synthetic records. Run `pnpm build:demo` and `pnpm --filter @jobpilot/web exec vite preview --outDir dist-demo` after installing dependencies. Open the printed local URL. This build has no account routes or AI backend. Its samples reset on reload. The full service still needs live provider and deployment verification.

![Dashboard with synthetic applications, activity and upcoming tasks](docs/screenshots/demo.png)

| Explore example roles                                      | Review application stages                                         |
| ---------------------------------------------------------- | ----------------------------------------------------------------- |
| ![Synthetic job discovery](docs/screenshots/demo-jobs.png) | ![Synthetic application table](docs/screenshots/demo-tracker.png) |

## System design

```mermaid
flowchart LR
  Demo["Vercel · static demo"] --> Samples["In-memory synthetic data"]
  Web["Full React app · separate project"] -->|same-origin HTTPS| API["Express API"]
  API --> DB[("Atlas · records and vector index")]
  API --> Cache[("Redis · limits and BullMQ")]
  Cache --> Worker["Node worker"]
  Worker --> DB
  API --> Files[("Private R2 originals")]
  Worker --> Files
  API -->|authorized retrieval| AI["Gemini provider"]
  Worker -->|consented extraction| AI
```

React, TypeScript, Vite, Tailwind, shared UI primitives, TanStack Query and Zustand power the frontend. Node, Express, Zod, Mongoose and Pino form the API. BullMQ workers share validated contracts and the Google Gen AI SDK adapter.

- [Resume pipeline](docs/resume-intelligence.md) handles PDF, DOCX and paste, evidence review, cancellation and versions.
- [Semantic discovery](docs/discovery.md) combines keyword rank and cosine retrieval through reciprocal rank fusion. Owner filters apply before private vector retrieval. Search relevance and compatibility are separate.
- [AI design](docs/ai-architecture.md) and [runtime guardrails](docs/ai-runtime.md) describe consent, prompt boundaries, claim validation, quotas and residual injection risk.
- [Tracking and analytics](docs/tracker.md) covers optimistic updates, conflict handling, keyboard alternatives and real-record metrics.

## Measurements and limits

[Local baseline](docs/performance-report.md) with 250 owned records and 100 sequential measured requests per endpoint — tracker p50/p95 **43.91/101.58 ms**, analytics **39.01/100.27 ms**. Ten synthetic keyword queries produced MRR@3 **0.80**. These measurements predate the production R2 adapter. Live vector latency, AI quality and hosted capacity remain unmeasured.

Review the [security findings](docs/security-review.md), [configuration template](.env.example), [activation steps](docs/activation.md) and [operations runbook](docs/operations-runbook.md). Hosted OAuth, mail, storage, restore and live model access require independent validation. Demo screens illustrate the product and do not measure a real user's outcomes.

## Local development

Use Node 24.12+ within the 24 LTS line, pnpm 11.25.0 and Docker Compose v2. Run from the repository root. Copy the example only on first setup.

```sh
pnpm install --frozen-lockfile
cp .env.example .env
pnpm deps:up
pnpm dev
```

Open http://localhost:5173. Vite proxies /api to http://127.0.0.1:3000. Set API_ORIGIN in apps/web/.env if changing the API address. Never place secrets in VITE_ variables. Only use the unauthenticated loopback Compose services on a trusted development machine. MongoDB initializes a single-member replica set. Redis uses append-only persistence. Stop the processes with Ctrl+C and run pnpm deps:down to preserve named volumes.

## Commands

| Command                            | Purpose                                                            |
| ---------------------------------- | ------------------------------------------------------------------ |
| pnpm typecheck                     | Build project references and check browser and tests               |
| pnpm lint / pnpm format            | Check ESLint and formatting / rewrite formatting                   |
| pnpm test                          | Vitest unit and Supertest HTTP tests with no live infrastructure   |
| pnpm test:e2e                      | Build and run Chromium against the local stack, including shutdown |
| pnpm build                         | Compile ESM packages, API and worker and build Vite assets         |
| pnpm start                         | Run built API and worker together                                  |
| pnpm start:api / pnpm start:worker | Start a single process                                             |
| pnpm hooks                         | Enable repository-local Git hooks after cloning                    |

For browser tests start Compose, then run pnpm exec playwright install --with-deps chromium if system Chromium is unavailable. Reserve ports 3199 and 4199. The live test uses only local MongoDB and Redis. GitHub Actions repeats the checks on pushes and pull requests. The pre-commit hook checks types and lint. Use Conventional Commits such as `fix(api): bound readiness checks`.

## Runtime

Serve apps/web/dist behind a static HTTPS host with /api forwarded to Express. The start command runs backend processes only. Inject NODE_ENV=production, a TLS-enabled Atlas SRV URI and a rediss URI and private R2 settings through the runtime secret manager. Never ship a local .env. Set HOST appropriately for container networking.

- [Liveness](http://127.0.0.1:3000/api/v1/health/live) checks the process.
- [Readiness](http://127.0.0.1:3000/api/v1/health/ready) checks both dependencies with bounded pings. Concurrent probes share in-flight work.
- [OpenAPI](http://127.0.0.1:3000/api/v1/openapi.json) documents the public health routes.

Startup failure exits nonzero. Run each service under a supervisor with restart backoff. Readiness probes retry exhausted Redis connections on a cooldown. SIGTERM and SIGINT stop HTTP intake and close clients with a 15-second hard limit. Logs contain structured request metadata. Never log raw request objects, URLs, exception strings or arbitrary user input. Field redaction is defense in depth.

See the [architecture](docs/architecture.md), [runtime decisions](docs/decisions/002-foundation.md), [HTTP specification](docs/api-design.md) and [roadmap](docs/implementation-roadmap.md). Product features in planning documents remain future work.

## Account access

Set PUBLIC_ORIGIN to the exact browser origin without a trailing slash. Local defaults use http://localhost:5173 and the Vite /api proxy. Use HTTPS in production and route /api to Express on the same host. Do not expose Express directly. Set TRUSTED_PROXY_IP only to the direct ingress IP after it is configured to overwrite forwarded headers. Otherwise rate limits use the socket peer.

Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET for a Google web client. Register the exact PUBLIC_ORIGIN followed by /api/v1/auth/google/callback as a redirect URI. Set RESEND_API_KEY and MAIL_FROM for a verified sender with tracking disabled. Production requires both providers. Local development shows available methods only. Never place these secrets in frontend variables.

Visit /register, follow the emailed link to set a password and sign in at /login. Manage sessions, uploads and deletion at /account. The /demo workspace remains isolated. Run pnpm deps:up then pnpm test:auth with Chromium installed. Tests use disposable databases, loopback Redis database 14 and an in-memory mail recipient. See docs/security-threat-model.md for deployment limits.

## AI infrastructure

See the [Gemini runtime and evaluation guide](docs/ai-runtime.md). The worker defaults to disabled AI. Run pnpm test:ai for deterministic checks.

## Resume Intelligence

Open /resumes after signing in. See the [pipeline, controls and verification guide](docs/resume-intelligence.md).

## Job discovery

See [setup, ingestion rights, index provisioning and evaluation](docs/discovery.md). Open Account → Discover jobs.

See the [credential handoff and activation guide](docs/activation.md). Run `pnpm setup:check` without external credentials.

## Compatibility and tailored applications

Open Discover jobs → Analyze resume. See [rubric, evidence review, versioning and exports](docs/compatibility.md). Run `pnpm test:match` for deterministic checks.

## Applications and analytics

Open Account → Application tracker. See [tracking, analytics formulas, privacy and operations](docs/tracker.md).

## Operational validation

See the [testing report](docs/testing-report.md), [performance report](docs/performance-report.md), [security review](docs/security-review.md) and [operations runbook](docs/operations-runbook.md). After starting local dependencies, run `pnpm test:recovery` for connection fault injection and `pnpm benchmark` for the local synthetic HTTP baseline. Use an isolated development environment.
