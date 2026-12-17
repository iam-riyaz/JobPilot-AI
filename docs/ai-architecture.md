# AI processing and evaluation

See [implemented Gemini runtime](ai-runtime.md) for current capabilities, release gates and limitations. Later product pipelines below remain proposed.

## Model release gate

Google's [deprecation schedule](https://ai.google.dev/gemini-api/docs/deprecations) inspected on 2026-12-16 says requests to gemini-2.5-flash automatically route to gemini-3.5-flash-lite. Block that deprecated ID even if a probe succeeds. No replacement is approved. Keep generation disabled. No authenticated project probe was possible. Recheck the schedule before every release.

Use Google's [supported JavaScript SDK](https://ai.google.dev/gemini-api/docs/libraries) @google/genai behind separate generateStructured and embedBatch ports. Propose [gemini-embedding-2](https://ai.google.dev/gemini-api/docs/embeddings) for text. Validate exact configured IDs against reviewed allowlist, model metadata, supported actions and a synthetic canary in the target paid project. Verify returned modelVersion when provided, expected dimension and finite values. Reject mismatches, alert and disable affected capability. Monitor routing advisories where identity is absent. No automatic fallback. Revalidate SDK compatibility, price and evaluation gates on change.

## Evidence and scoring

Scan and extract text locally with page or paragraph offsets. Treat all text as untrusted data. With consent send minimized sections for schema-constrained fact extraction. Require source quotes matching stored offsets and user confirmation. Manual editing creates user-attested evidence. Keep inferred requirements editable.

Use rubric v1 with required skills 50, preferred skills 15, relevant experience 25 and explicit credentials 10. Each component earns its weight times the proportion of criteria supported by confirmed evidence. Match canonical aliases, count overlapping employment intervals once and require explicit credential evidence. Deduplicate criteria. Exclude absent categories and normalize by remaining weight. Round once. Empty rubric yields insufficient information. For example two of four required skills and one of one preferred yield 100 × 40/65 = 62 when other categories are absent. Show each calculation, evidence, uncertain items and missing mandatory criteria. Never treat similarity as proof. Exclude names, protected traits and school prestige. This measures evidence coverage only.

## Search and recommendations

- Split job and confirmed profile sections into roughly 400-token chunks with 50-token overlap and stable source offsets. Embed one text per vector with model-specific retrieval instructions. Record space as model, dimension, normalization and preprocessing version. Normalize to unit length. Reject zero vectors.
- Run separate public catalog and owner-private queries. Pre-filter scope, active, source type, space, requested filters and exact owner for private data inside $vectorSearch. Retrieve 30 neighbors per scope starting at 600 candidates. Reauthorize canonical records and revisions before use. Collapse by job, combine lexical and vector ranks via reciprocal rank fusion with k=60. Label lexical-only degradation.
- Recommendations embed confirmed skills and target preferences, enforce explicit location constraints and exclude tracked or dismissed jobs. Rank by fused retrieval then explain via rubric coverage where available. Keep similarity and coverage separate. Evaluate using human relevance judgments.
- Build new spaces side by side, backfill with bounded batches, compare relevance and index coverage, switch readers atomically and retain prior space briefly for rollback. Never compare across spaces.

## Copilot and writing

Retrieve only selected job, current confirmed facts and explicitly attached owned records. Select at most six distinct evidence passages within a 4k-token retrieval budget. Include at most four recent turns as context only. Delimit sources, prohibit tool calls and require structured citation IDs. Resolve each ID server-side and abstain on insufficient evidence. Invalidate history on source removal.

For tailoring and letters let the model select and order approved fact spans and approved sentence templates. Render qualification clauses deterministically from evidence. Reject unknown IDs and new numbers, titles or employers. Permit free prose only for non-factual transitions from a reviewed library. Show diff and require approval before export. This constrains style but reduces unsupported claims. Interview prompts link to job criteria and distinguish hypothetical questions from candidate history.

## Usage

Atomically reserve estimated maximum input, output including thinking and embedding cost before dispatch against user and project UTC monthly caps. Record rate version and actual provider usage per attempt, release unused funds and reconcile unknown charges against billing reports. Block unpaid overages. Limit input size, output tokens and per-user parallelism. Measure latency, refusal, citation validity and cost by operation without retaining prompts in telemetry. Evaluate with synthetic and consented labeled examples, including contradictory evidence, prompt injection and empty retrieval.
