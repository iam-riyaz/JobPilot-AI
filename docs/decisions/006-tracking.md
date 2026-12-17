# 006 • Revisioned application records

Use one private MongoDB document per application. A conditional revision update commits the new stage and transition history together. A separate event stream would support unlimited history but adds reconciliation and deletion work. The current limits favor bounded reads for an individual portfolio. For larger tenants migrate to paginated lanes and a transactionally written event collection before raising limits.

Use indexed owner-scoped aggregates on demand. These avoid stale rollups and incremental counter repair at the cost of reading the bounded cohort. Keep historical match snapshots separate from semantic search. No AI is called for dashboard rendering. Runtime cost is MongoDB reads, index storage and Redis throttling. No additional vendor is required.

Release checks and privacy implications are in [the tracker guide](../tracker.md). Roll back by disabling the new routes and retaining private application records. Never restore older clients with unguarded replacement writes.
