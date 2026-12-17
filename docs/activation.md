# JobPilot activation guide

## Available without credentials

Run `pnpm install --frozen-lockfile` with Node 24 and the pinned pnpm version. Run `pnpm setup:check` to compile the server, validate the checked-in local template and test the activation safeguards. This command makes no provider calls. CI runs it too. The template leaves AI and third-party sources disabled.

For integration checks use `pnpm deps:up` and `pnpm test:discovery` with live flags unset. For the guided UI without provider accounts use /demo. Local authenticated browser checks use test-only mail interception. Never deploy test mail interception.

## Secret handoff

Use the hosting platform’s secret manager. Keep credentials out of chat, repository files, frontend builds, screenshots and command arguments. Scope runtime accounts to one environment and rotate any exposed keys. Production configuration uses injected variables. Only use a gitignored .env locally. The setup and provisioning commands read process variables directly.

| Purpose            | Required configuration                                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Production storage | Both services need R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY for a private bucket.                                      |
| Production API     | NODE_ENV=production, PUBLIC_ORIGIN as an HTTPS origin without a trailing slash, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, RESEND_API_KEY, MAIL_FROM |
| Runtime data       | MONGO_URL using a named Atlas SRV database and REDIS_URL using rediss with certificate verification. API and worker share these services.         |
| Background AI      | AI_ENABLED=true on the worker, GEMINI_API_KEY, explicit AI_GENERATION_MODEL for generation. Leave the model unset for embeddings alone.           |
| Semantic discovery | DISCOVERY_AI=true on both services, Gemini credentials on each, REQUEST_TIMEOUT_MS=45000, an approved usage budget and a ready index              |
| Evaluation only    | TEST_ATLAS_URL for a dedicated disposable test cluster, test GEMINI_API_KEY and AI_GENERATION_MODEL                                               |
| Optional feed      | APPROVED_JOB_FEED and its separately managed bearer secret when applicable. Complete the rights review in docs/discovery.md first.                |

Register the exact Google redirect URI formed by appending /api/v1/auth/google/callback to PUBLIC_ORIGIN. Verify the sending domain with Resend. Use a same-origin reverse proxy. Keep the browser free of server-only keys. Use a Redis service configured for no eviction.

## Activation order

1. Run `pnpm setup:production` in a trusted release environment with the combined deployment settings. It checks configuration shape only. A successful check cannot establish that credentials or provider permissions work. Give each deployed process only its own secrets.
2. With local Compose dependencies available and isolated test credentials injected, run `pnpm test:providers` only after approving provider spend. It checks inputs first, enables the existing Gemini smoke tests and runs the live search comparison. It creates and drops a random evaluation database. Keep test roles isolated from production. Inspect the actual metrics before release.
3. Provision with a temporary index-management principal and MONGO_URL. Run `pnpm atlas:index`. Existing incompatible definitions fail without replacement. The command polls for readiness at three-second intervals for up to 60 retries. A slow build can continue after timeout. Use `pnpm atlas:verify` for a read-only recheck. Inspect the portable definition in docs/atlas-discovery.json. Revoke setup privileges.
4. Start the API and worker, check /api/v1/health/ready, verify Google sign-in and mail delivery, and index only synthetic data with consent. Verify saved jobs, foreign-owner denial, grounded citations, empty-evidence abstention and erasure. Record outcomes before accepting private data.
5. If discovery fails, disable DISCOVERY_AI on both services and restart. Disable AI_ENABLED as well to stop other worker AI processing. Preserve the prior index for investigation. Disabling a feature does not erase stored vectors or recall in-flight provider requests. Use the discovery privacy controls to remove indexed excerpts.

Live access, model routing, email delivery, provider terms, cluster capacity, spend and deployment remain unverified until tested in the target environment.
