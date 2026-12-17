# JobPilot AI

The responsive UI includes a public site, an interactive sample workspace at /demo and live service readiness at /status. See the [design system and review guide](docs/design-system.md). No job data, identity provider, AI credentials or user accounts are required.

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

Serve apps/web/dist behind a static HTTPS host with /api forwarded to Express. The start command runs backend processes only. Inject NODE_ENV=production, a TLS-enabled Atlas SRV URI and a rediss URI through the runtime secret manager. Never ship a local .env. Set HOST appropriately for container networking.

- [Liveness](http://127.0.0.1:3000/api/v1/health/live) checks the process.
- [Readiness](http://127.0.0.1:3000/api/v1/health/ready) checks both dependencies with bounded pings. Concurrent probes share in-flight work.
- [OpenAPI](http://127.0.0.1:3000/api/v1/openapi.json) documents shipped routes.

Startup failure exits nonzero. Run each service under a supervisor with restart backoff. After Redis retry exhaustion restart the API process. SIGTERM and SIGINT stop HTTP intake and close clients with a 15-second hard limit. Logs contain structured request metadata. Never log raw request objects, URLs, exception strings or arbitrary user input. Field redaction is defense in depth.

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
