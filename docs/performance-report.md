# Local performance baseline

Node 24.22.3, Linux 6.18.64 x64, two available CPUs, 8 GiB cgroup memory limit, local Docker MongoDB 8.0.40 replica set and Redis 7.4.12. These are single-client observations on a shared machine. No pre-change measurements or production capacity claims.

## HTTP

Run `pnpm deps:up` and `pnpm benchmark`. The script creates a randomly named local database, initializes actual application indexes, inserts a synthetic session and 1,000 small application records, then drops the test database. Each endpoint receives ten warmups and 100 measured sequential loopback Supertest requests. Values are nearest-rank milliseconds measured through response parsing, including temporary listener overhead. Logging is silent. No TLS, proxy, WAN, external AI or concurrent browser suite was part of this baseline.

| GET under /api/v1 | p50 ms | p95 ms |
| ----------------- | -----: | -----: |
| /health/live      |   2.63 |   9.14 |
| /health/ready     |   6.35 |  13.72 |
| /tracker          |  43.91 | 101.58 |
| /analytics        |  39.01 | 100.27 |

The tracker query returned 250 records of 1,000. MongoDB executionStats reported 250 examined index keys and 250 examined documents using ownerId_1_kind_1_updated_-1 with FETCH and LIMIT and no blocking sort. This explains the filter and sort only. Analytics uses an owner-scoped match before a facet. Its full plan and the admin aggregation need larger datasets before sizing. Every protected request now checks dependencies, with concurrent probes coalesced. Measure that cost under realistic network latency before deciding whether to cache success briefly.

## Retrieval

Run `pnpm test:discovery`. Ten labeled searches over ten synthetic jobs using real local MongoDB text search produced Precision@3 0.433, Recall@3 0.750 and MRR@3 0.800. End-to-end discovery function p50 was 6.51 ms and p95 was 25.27 ms. With ten observations p95 is the maximum. This measures a different boundary from HTTP. No independent relevance review or statistical confidence interval.

Vector and hybrid timing and relevance remain unknown. The opt-in provider test reports the same metrics by strategy and includes the provider query embedding. Collect additional warm and cold runs, Atlas index and tier details, model, dimensions, region and provider cost before comparing. Hybrid fusion adds retrieval work. Whether it helps recall here remains unmeasured.

## Frontend and bounds

Built JavaScript sizes in bytes from Node gzipSync. Each line describes one chunk and excludes shared dependencies, fonts and CSS.

| Chunk           |    Raw |   Gzip |
| --------------- | -----: | -----: |
| Entry           | 340079 | 107076 |
| Jobs            |   9755 |   3297 |
| Workspace       |   9496 |   3850 |
| Report          |  10938 |   4002 |
| Tracker         |  18419 |   6137 |
| Document export | 430354 | 179520 |

Route components use React.lazy. PDF and DOCX code loads on export. Tracker, analytics and settings share a module. The tracker filters and sorts on render and scans visible rows by lane. Its 500-record cap keeps work finite but large notes and optimistic list replacement can still be expensive. Profile typing and drag interactions before memoizing or virtualizing. No React commit timings were collected.

Search ranks a bounded candidate window and slices pages. The tracker loads a capped list without server cursors. Add stable cursor pagination before expanding its limit. Jobs use per-mount query keys and no inactive retention. Infinite stale time avoids implicit repeat searches but can leave an active tab stale. Active resume polling can refetch both list and detail. Keep private responses out of shared caches. Test multi-user concurrency, large histories, cold starts, queue saturation and long-duration memory usage before setting service objectives.
