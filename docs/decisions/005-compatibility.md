# 005 • Deterministic compatibility and constrained editing

The shared versioned rubric and the evidence rules are documented in [compatibility](../compatibility.md). A model-only score would be difficult to reproduce. A lexical-only score would omit semantic alignment. A controlled skill vocabulary bounds sensitive inputs and hallucinations at the cost of recall. Unavailable categories redistribute weight visibly. This can raise a score when a difficult category is absent, so always show the breakdown.

Store a bounded selection history on the owned source and generate files in the browser. This avoids extra private file copies and orphaned exports. It sacrifices exact historical rendering after a template change. Require a new version identifier for rubric or eligibility changes. Keep earlier code and weights for rollback. Disable discovery AI to retain offline scoring during outages. Validate with synthetic pairs before enabling real model calls.
