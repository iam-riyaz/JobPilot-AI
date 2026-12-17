# 004 • Private search and cited extraction

Accepted for the discovery slice, pending live system validation.

Keep one owner's searchable records in one Atlas collection. Duplicating approved listings per user increases storage and embedding costs but avoids mixing public and private visibility rules. A separate vector service adds a second deletion path. Each imported job can be saved or deleted independently. Indexing remains an explicit, quota-bearing action.

Use MongoDB text ranking and Atlas vector retrieval with application-level reciprocal rank fusion. This avoids assuming scores share a scale. Indexed text works in local development and during provider degradation. Approximate nearest neighbors may miss relevant records and Atlas synchronization can lag. Search results are bounded and reranking cannot restore missed candidates. No relevance metric represents a hiring decision.

The API needs a server-managed Gemini key for interactive calls. Keep expensive indexing on the worker. This widens credential scope compared with worker-only inference. Prefer independently revocable, restricted credentials with shared usage limits. The copilot generates cited excerpts instead of open prose to keep evidence checks deterministic. Quote provenance alone does not establish correctness.

Release checks include tenant denial on read and write, duplicate imports, filtered search, deleted-context abstention, review of approved feed rights, successful live index and provider tests, and the larger evaluation in the roadmap.
