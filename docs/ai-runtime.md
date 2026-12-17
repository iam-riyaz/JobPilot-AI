# Gemini runtime and evaluation

The [resume module](resume-intelligence.md) additionally processes filtered source lines with explicit per-document consent. The dictionary-only contract below applies to the original generic operations.

## Scope

The worker handles background processing. The authenticated API also needs a server-side credential when [semantic discovery](discovery.md) is enabled. Discovery uses filtered text and extractive question answering. The original dictionary-only contract applies to generic operations.

## Provider release gate

Reviewed Google's [SDK guidance](https://ai.google.dev/gemini-api/docs/libraries), [model retirement schedule](https://ai.google.dev/gemini-api/docs/deprecations), [Flash-Lite model card](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite), [GenerateContent and streaming API](https://ai.google.dev/api/generate-content), [structured outputs](https://ai.google.dev/gemini-api/docs/structured-output) and [embedding API](https://ai.google.dev/gemini-api/docs/embeddings). The lockfile selects @google/genai 3.9.0.

Google reports automatic routing of gemini-2.5-flash to gemini-3.5-flash-lite. The old ID fails validation. The reviewed configuration permits an explicit gemini-3.5-flash-lite or gemini-3.8-flash, with neither selected automatically. Unset AI_GENERATION_MODEL to disable generation. Gemini Embedding 2 uses 768 dimensions. Normalize locally and never mix embedding spaces across preprocessing, model or dimension changes.

1. Leave AI_ENABLED false for normal development. Inject GEMINI_API_KEY only into the worker or the opt-in test process. Never use VITE_ variables. Use a paid project with approved processing terms.
2. Supply the reviewed model ID explicitly. Configure monthly attempt limits and concurrency. Fill AI_INPUT_RATE, AI_OUTPUT_RATE and AI_EMBED_RATE with current USD per million tokens for the chosen project and model. Review [pricing](https://ai.google.dev/gemini-api/docs/pricing) including context tiers. Cost equals input and output tokens times their respective rates divided by one million. Missing usage or prices produce null, never a fictitious zero.
3. Run the synthetic real-provider test before enabling. It incurs API charges and checks metadata, real embeddings and, if configured, extraction and streaming. Review current routing advisories. An enabled worker checks model metadata and capabilities before consuming jobs. Generation fails closed on missing or mismatched modelVersion. Embedding responses may lack independent model identity and token counts.
4. Enable AI_ENABLED=true on the worker only. Use a dedicated Redis namespace per deployment. Provision MongoDB TTL indexes and ensure system clocks are synchronized. Monitor failures before allowing product traffic.

## Contracts and boundaries

A future trusted server caller derives owner from a validated session and submits an immutable, consented source UUID plus an operation UUID. Never accept owner, confirmed facts, consent, prices or model parameters from the browser. The job API in packages/ai/src/queue.ts uses the following private collections.

| Collection | Rules                                                                                                                                                                   |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| users      | Explicit aiEnabled true required. Optional monthlyCalls overrides worker default.                                                                                       |
| aiSources  | UUID _id, owner UUID, kind resume/job/document/message, text up to 24k characters, trusted confirmed skill labels and required expiry. New revisions require new UUIDs. |
| aiTasks    | Operation UUID, owner, source reference, fingerprint, state and validated result. One-hour maximum read lifetime.                                                       |
| aiBudget   | Atomic owner and UTC month counter. Each attempted dispatch consumes one reservation, including retries and ambiguous failures. Expires after 40 days.                  |
| aiMetrics  | Operation ID, model, versioned prompt, attempt, elapsed milliseconds, outcome, nullable token counts and estimated USD. Expires after 30 days.                          |

No prompt cache or cross-account semantic cache. Replays reuse the same operation result only after rechecking consent, ownership, source lifetime and the model, template and minimized-input fingerprint. Account deletion removes sources and results. TTL cleanup is asynchronous. Budget and telemetry records remain through their retention windows.

BullMQ carries only operation IDs. MongoDB conditional claims suppress repeat dispatch. Queue retries are disabled. The engine retries explicit 429, 502, 503 and 504 responses up to three total attempts with exponential jitter and a shared provider deadline. SDK retries are disabled. A timed-out request can still incur provider charges. No automatic replay after an ambiguous crash. A stranded running record requires operator review before a new operation ID is issued. Re-submit queued IDs if publication failed. No automatic outbox repair or project-wide spend reconciliation yet. Concurrency applies per worker process. Set provider-side billing alerts and restrict replica count.

## Guardrails and residual risk

The policy and operation instructions live in prompts.ts. Only canonical labels from a small skill dictionary and their IDs cross the provider boundary. Contact lines and common instruction patterns are dropped before matching. User text is never appended to the system instruction. No tools or external actions are registered. JSON Schema constrains the response. Strict Zod validation and a reference check reject additions, duplicates or nonexistent IDs. Streaming chunks are buffered until completion, authorization and validation. This intentionally sacrifices immediate token display.

Extraction returns unverified candidates only. Generation selects confirmed evidence and renders a fixed sentence locally. The model cannot supply free-form qualifications, numbers or hiring guarantees. Missing evidence yields an explicit unknown. Protected characteristics are outside the dictionary. No compatibility calculation runs here.

Prompt injection remains an open risk. A hostile source can manipulate which skills appear. The dictionary can miss synonyms, infer skills from ambiguous words or overlook negations. A unique combination of skills may identify a person. Confirm evidence before reuse. Do not extend this engine to raw resumes or unrestricted prose without renewed privacy, safety and evaluation review. Any future tools require explicit allowlisting, schema checks and resource authorization at execution time.

## Reproduction

- pnpm test:ai runs deterministic synthetic cases and the actual SDK with intercepted transport. No external traffic required.
- Start Compose, then run AI_QUEUE_TEST=1 pnpm test:ai to include real MongoDB, Redis database 13 and BullMQ. CI includes this test and excludes paid probes.
- With credentials injected, run AI_LIVE_TEST=1 pnpm test:ai to opt into synthetic provider calls. No user documents are used.

Tests cover malformed and missing inputs, direct and indirect instruction attempts, hallucinated qualifications, leakage, unauthorized reads, schema violations, deadline, cancellation, quota, consent, retries and replay. These tests measure contract behavior, not real-world extraction accuracy.
