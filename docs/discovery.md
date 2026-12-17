# Private discovery and extractive copilot

Sign in, open Account → Discover jobs and paste a description or choose Load synthetic demo. The ten fictional roles have no application destinations. All listings, including feed copies, belong to the importing account. Local replica-set MongoDB supports genuine text search. The ordinary MongoDB Docker image does not supply Atlas Vector Search.

## Provisioning

1. Use Node 24 and the locked pnpm workspace. Run `pnpm install --frozen-lockfile`, `pnpm build` and `pnpm deps:up` for local dependencies. Follow the identity setup in the README. Keep credentials out of the Vite process, browser and Git.
2. In a restricted provisioning shell inject MONGO_URL with an Atlas SRV URI including a database name. Grant collection and search index management rights temporarily. Run `pnpm atlas:index`. This invokes createSearchIndex for discovery_v1 on discovery, with a cosine vector of 768 dimensions and typed prefilter paths. Inspect the definition in packages/ai/src/discovery.ts. Wait for READY and queryable in Atlas. Existing names are left untouched. Run `pnpm atlas:verify` to check readiness and drift. Revoke provisioning privileges. See [Atlas index management](https://www.mongodb.com/docs/atlas/atlas-vector-search/create-index/) and [query syntax](https://www.mongodb.com/docs/atlas/atlas-vector-search/vector-search-stage/).
3. Configure DISCOVERY_AI=true and GEMINI_API_KEY on API and worker, AI_ENABLED=true on worker, and matching model and quota settings. Set REQUEST_TIMEOUT_MS=45000 for synchronous retrieval and generation. Explicitly select an approved AI_GENERATION_MODEL for generation. Both services check model metadata before enabling. No automatic generation model fallback. See [runtime](ai-runtime.md). Start API and worker and serve the web build through the same HTTPS origin. Leave discovery disabled for keyword-only operation.
4. Open Discovery privacy → Consent and index. The action covers existing jobs, completed resume skill summaries, filtered lines and specifically permitted application text. Importing alone never dispatches a model call. Repeat after edits or new imports. Refresh to see job status. Clearing removes discovery excerpts and vectors, preserving original jobs and the independent resume analysis. Existing in-flight provider requests cannot be recalled.
5. Test with the synthetic set. A semantic query should yield Atlas similarity when relevant candidates clear the threshold. No results may indicate incomplete indexing. Validate against the opt-in runner before enabling real users.

## Data rights

No external provider is bundled or approved. Verify the specific contract, attribution, regional restrictions, rights to store, embed, transfer to Google, display and refresh, deletion duties and expiration with the provider before configuration. Record the terms URL, review date, reviewer, evidence and renewal deadline in the operator's approval register. Disable access and delete copies before rights expire. Software cannot confirm a legal approval from a URL.

The JobProvider boundary supports a fixed HTTPS JSON feed or API returning an array of up to 100 listings under 500,000 decoded characters. Set APPROVED_JOB_FEED to a server-only JSON object with source, endpoint, terms, approvedUntil (UTC ISO timestamp), hosts (exact approved destination hostnames), and optional keyEnv naming a JOB_FEED_KEY_ prefixed bearer secret. No browser-provided endpoints, crawling, redirects or access-control bypass. Restrict outbound traffic to approved destinations. For other schemas implement load() with a reviewed transform. Feed fields are title, company, description, location, mode (remote, hybrid or onsite), employment (full-time, part-time, contract or internship), optional years, HTTPS url and UTC expires. Feed destinations are host-checked, not probed for availability. Pasted links are user-provided and explicitly labeled. Private pastes without an expiry and demo jobs expire in 30 days. Filtered immediately on expiry and purged asynchronously by TTL, including saves. Refresh is manual. Changed descriptions create distinct listings until the old entry expires or is removed.

## API and ranking

All routes below are relative to /api/v1/jobs and require an active session. Send X-JobPilot 1, same origin and JSON for writes. Contracts live in packages/contracts. Each success carries data and meta.requestId.

- GET / returns capabilities. POST /import accepts type demo, feed or paste (with job). The transaction serializes imports against account deletion. Maximum 1,000 jobs per owner. A normalized SHA-256 fingerprint deduplicates across sources within the account. First source wins.
- POST /search accepts q, strategy (keyword, vector or hybrid), location, mode, employment, years, saved, rerank and page. Exact case-normalized location. English work mode, employment and numeric or one-through-ten year phrases can become validated filters. Explicit filters take priority. Unknown minimum years are excluded by a years filter. This parser cannot resolve every negation or ambiguous intent.
- POST /:id/save accepts saved. DELETE /:id removes the job. POST /index accepts consent. POST /ask accepts question and optional jobId.
- Each branch returns up to 50 hits. Atlas requests 1,000 candidates with ownership, status, version, freshness and user filters inside the search stage and reapplies them after retrieval. RRF adds 1/(60 + one-based rank) per branch. Optional reranking adds 0.001 per distinct explicit term. Pages contain ten results, capped at five pages. Refresh and page changes can incur query charges. A hybrid outage is labeled. Explicit vector requests fail closed. Blank queries browse recent jobs. Atlas similarity is a retrieval score, never ATS compatibility.
- Gemini Embedding 2 uses the [official asymmetric search prefixes](https://ai.google.dev/gemini-api/docs/embeddings), not legacy taskType. Job text is bounded at 10,000 characters for indexing. Each record stores source fingerprint, input digest, model, dimensions, preprocessing version and normalized vector. Private evidence is capped at 100 resources and 200 passages per sync. Applications require ownerId, kind applications, allowRetrieval true and plain content in privateResources. There is no application authoring workflow in this phase.
- The copilot prefilters owner and eligible resource IDs, revalidates source access and revision, and admits at most eight passages with a 3,600 UTF-8 byte ceiling on serialized passages as a conservative token budget. Search and evidence thresholds are provisional 0.55 and 0.68. The generated answer consists of exact validated quotes linked to record and line or listing. Missing evidence leads to abstention. Only the first 1,200 filtered characters per candidate are considered. Excerpts can miss nuance or negation. Redaction and prompt isolation reduce risk but cannot guarantee removal of all personal data or hostile instructions. No generated code, tools or HTML are executed.

## Operations and migration

BullMQ uses opaque row IDs, two deliveries with exponential backoff and jitter and conditional pending-state writes. The engine allows at most three attempts per operation. Monthly reservations are shared with resume processing. Expect one embedding per changed record and each semantic query, plus one generation for a grounded question. Budget for retries, Atlas vector memory and storage, Redis, replicas and model token rates. Configure current prices through AI_EMBED_RATE, AI_INPUT_RATE and AI_OUTPUT_RATE. Missing provider token counts leave cost unknown.

For a model, dimension or preprocessing change, disable semantic traffic and drain workers. Bump version and index name, update provider checks, dimensions and prompt versions together, provision the new index and re-enable indexing with renewed consent. The version guard excludes incompatible vectors. Re-evaluate, verify coverage and then resume semantic traffic. Rollback requires the prior configuration and re-embedding overwritten records. This approach trades downtime for a single vector copy.

## Evaluation

Run `pnpm test:discovery` with local Docker services. The local test uses actual MongoDB text queries. A separate section uses deterministic provider and Atlas doubles for authorization, malicious context, deduplication and revocation. Those doubles never supply ranking metrics.

To compare all three modes set LIVE_DISCOVERY=1, TEST_ATLAS_URL to a dedicated test cluster SRV URI and GEMINI_API_KEY in a private test shell. Keep local Redis and MongoDB running. The runner creates and drops a randomly named eval database, requires index-management rights and incurs Gemini and Atlas charges. It checks foreign-owner exclusion and reports JSON per strategy. No live run was performed in this workspace.

The ten binary relevance sets in tests/discovery.ts cover technology queries and paraphrases. Unlisted jobs are irrelevant. Precision divides by three even if fewer results are returned. MRR is truncated at three. Latency includes query processing and database calls, excludes setup and ingestion. Initial local MongoDB 8 replica-set run on ten synthetic listings, ten sequential queries, no reranker, one pass:

| Strategy | Precision@3 | Recall@3   | MRR@3      | Mean latency |
| -------- | ----------- | ---------- | ---------- | ------------ |
| Keyword  | 0.433       | 0.750      | 0.800      | 6.85 ms      |
| Vector   | Unmeasured  | Unmeasured | Unmeasured | Unmeasured   |
| Hybrid   | Unmeasured  | Unmeasured | Unmeasured | Unmeasured   |

The small sample and shared machine make latency illustrative only. Exact terms work well on this corpus. Queries such as “stockroom supervisor” miss “Warehouse lead”. Embeddings could recover paraphrases at added cost and latency. Fusion may preserve exact terms but can also displace relevant hits. No improvement has been demonstrated. The larger roadmap benchmark, ANN recall comparison, production load tests and citation accuracy review remain release gates.

[Three local runs](discovery-runs.json) had the same relevance metrics. Mean latency varied from 6.85 to 27.33 ms, including runs with other checks in progress.
