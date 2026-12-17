# Test evidence and remaining gates

Local Linux x64, Node 24.22.3, Chromium, MongoDB 8.0.40 with a single replica-set member and Redis 7.4.12. All identities, documents, roles and applications were synthetic.

## Reproduction

Use an isolated checkout with Node 24, pnpm and Docker. Use the repository Chromium version or install the Playwright browser. Run one preview suite at a time.

```sh
pnpm install --frozen-lockfile
pnpm deps:up
pnpm build
pnpm typecheck
pnpm lint
pnpm test
AI_QUEUE_TEST=1 node --test --test-concurrency=1 tests/{ai.test,auth.test,discovery,setup,match,resumes.test,live.test,recovery}.ts
pnpm audit
```

The brace expansion requires Bash. For accessibility start the built web preview on 127.0.0.1 port 4280 and run `UI_ORIGIN=http://127.0.0.1:4280 pnpm test:design`. Stop that preview before the process-level test. CI encodes the order. Run `pnpm deps:down` after benchmarks.

## Coverage

| Suite                | What the checks establish                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Foundation           | Nine Vitest cases cover response contracts, pagination, config, TLS, redaction, request limits, deadline and public health behavior.                                                                                                                                                                                                                                                                                        |
| Auth and tracker     | Supertest exercises real Express routes, password hashes, mailbox callback, single-use challenges, rotation, revocation, expiry, rate limits, ownership, stale revisions, analytics, export, member denial and account deletion. The injected mail callback never contacts a mailbox.                                                                                                                                       |
| Browser              | Playwright uses built assets, local API, MongoDB and Redis. Registration leads through verification, login, synthetic keyword search, save, pasted resume, provider-disabled manual review, match, confirmed tailoring, export, undo, stage movement, conflict recovery, CSV, analytics, settings and logout. A separate process test starts API, worker and Vite, checks mobile readiness, SIGTERM and unavailable UI.     |
| Accessibility        | 20 public and demo routes at 1440, 820 and 390 pixels plus 1280 dark mode passed axe WCAG A/AA tag checks and horizontal overflow assertions. Authenticated saved report, tracker and analytics have additional axe checks. Keyboard smoke covers the command palette and mobile menu. Manual assistive technology review remains open.                                                                                     |
| Documents and queues | Real parser subprocesses handle synthetic PDF and DOCX, malformed files, pages, text limits, blank PDF and export round trips. Redis-backed BullMQ processes real deliveries and replay. Resume tests exercise duplicate content, cancellation, retry, failure and successful extraction with a controlled provider.                                                                                                        |
| AI and retrieval     | Provider doubles exercise timeouts, concurrency, cancellation, attempt budget, repeated 429, transient 503, invalid shapes, unsupported evidence, injection and tenant denial. Mocked SDK transport checks schema, dimensions, complete streams and a truncated stream without STOP. Real MongoDB performs keyword retrieval, expiry and deduplication. Local vector tests cover contracts and isolation with doubles only. |
| Recovery             | A loopback TCP bridge cuts one dependency at a time. Both outages return 503 for readiness and /me and 200 for liveness. Restoring sockets returns readiness to 200 and /me to 401. Redis is explicitly disconnected to exercise its terminal state. A failed model probe leaves auth options reachable. Origin tests use local synthetic production settings.                                                              |

The live Gemini and Atlas comparisons are skipped without credentials. Run `pnpm test:providers` only with a disposable test cluster and budget. It creates and drops a random evaluation database. Validate real embedding dimensions, model availability, authorization prefilters and retrieval quality there. The browser test and AI contract tests cover separate parts of the workflow. A continuous real-provider journey, real OAuth and mail, external TLS, distributed failover, long soak and backup restoration remain unverified.

## Run accounting

Across the final suite-level runs, 34 Node cases and 9 Vitest cases passed. Two live cases were skipped. The design sweep ran separately with Chromium 156.0.8078.79. Initial concurrent preview runs conflicted over the Vite lock. The process test passed with exclusive preview access. A login wait timed out under concurrent load. The test now waits explicitly for account navigation and the entire auth file passed on rerun. Vitest previously discovered an unrelated packaging copy under work. The root test command now scopes discovery to tests. The final serial Node run completed in 74.97 seconds with 34 passes, two skips and zero failures. The production build, type checks, scoped Vitest run, lint, formatting and offline configuration template check passed locally. The updated hosted CI workflow has not run.

## Portfolio release check

The storage revision passed 34 Node checks with two live skips, nine Vitest checks and a separate Chromium portfolio test. The latter loads the built static files under the configured headers and rejects fetch, XHR and unexpected origins. MongoDB and BullMQ are real local services. The ownership test uses an in-memory object adapter and verifies upload, authenticated download and eventual deletion. No cloud storage request was made. Run pnpm build:demo followed by node tests/portfolio.ts.

## Public portfolio smoke check

The [Vercel demo](https://jobpilot-ai-demo.vercel.app/) serves the static output built from 8ac8c8a. HTTPS requests to the root and /demo/tracker returned 200 with the expected index document. The root CSP specifies connect-src 'none'. Chromium loaded the landing page, dashboard, tracker and job discovery through their public URLs with zero cookies, API requests or HTTP errors observed. The browser used the environment's trusted proxy CA in a temporary profile. No production API or provider verification was performed. Deployment used prebuilt files without a Git integration. A Git push alone will not redeploy this project.
