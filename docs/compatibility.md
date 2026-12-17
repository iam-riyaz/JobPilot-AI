# Compatibility, tailoring and letters

Sign in, open Discover jobs, select Analyze resume on a listing and choose a processed version. Readable text remains usable after a provider failure. Confirm only accurate evidence. Assign a priority to ambiguous job terms after inspecting the original listing. Expand the calculation details to see the description. All examples and tests use synthetic records.

## Rubric compatibility-1.0

This is a heuristic estimate for candidate review. No employer system, ranking cutoff or hiring probability is represented. It cannot measure every requirement or establish whether a person is qualified.

| Category                  | Weight | Calculation                                                                          |
| ------------------------- | -----: | ------------------------------------------------------------------------------------ |
| Required skills           |     35 | Mean credit across distinct recognized mandatory terms                               |
| Experience                |     25 | Confirmed overall years divided by required years, capped at one                     |
| Semantic relevance        |     20 | Nonnegative cosine between Gemini embeddings of confirmed and requested skill labels |
| Preferred qualifications  |     10 | Same evidence rule applied only to preferred terms                                   |
| Structure and readability |     10 | Fraction of three plain-text checks passed                                           |

The API accepts MATCH_WEIGHTS as a strict JSON object with integer percentages summing to 100. See .env.example. The same pure function in packages/contracts/src/match.ts runs in the browser and API. Identical inputs, priorities, vectors, weights and scoring version yield the same result. Model outputs can change between calls. Neither provider-generated numbers nor free-form model conclusions enter the rubric.

Confirmed direct evidence earns 1, confirmed introductory exposure earns 0.5 and missing or unverified evidence earns 0. Resume claims do not verify themselves. Confirmation means user attestation, not third-party verification. Job and resume references are one-based normalized lines. Repeated requirements count once and explicit mandatory terms take precedence. JS is distinct from Java and the suffix in Node.js. Unclassified terms are displayed and excluded from the mandatory and preferred averages until the reader assigns a priority. Semantics can still include such terms.

The minimum comes from listing metadata or a recognized mandatory overall-duration phrase. Exactly one confirmed overall-duration statement is required for credit. No tenure is inferred from dates. Ambiguous or missing candidate duration earns zero against a known threshold. An unspecified or zero threshold removes the category. Unsupported categories and unavailable embeddings are labeled and excluded. Divide each remaining weight by their sum, apply the category fractions and round the final percentage once. If there is no weighted job criterion the result is withheld. For example, a 50% required match, 100% experience and 100% structure with no preferred terms or vectors yields round(100 × 52.5 / 70) = 75.

The layout checks look for two standard headings, at least two lines of skill evidence and evidence lines up to 220 characters. They cannot assess visual hierarchy or PDF rendering. Confidence is an evidence completeness label, not a statistical interval. Low denotes unresolved priorities, unconfirmed matches, unresolved tenure or an unavailable estimate. Limited flags excluded weights or gaps. Higher requires full coverage and confirmed matches.

## Data, authorization and AI

Authenticated same-origin POST /api/v1/match/{job}/{resume}/{action} requires the existing session and CSRF header. The server scopes both records to the session owner, checks freshness and uses the original normalized resume. Each response uses the API data and request ID envelope.

- open takes an empty object and returns source material, weights, revision and the matching history.
- score takes revision, confirmed line numbers and optional priorities for unclassified terms. It returns the deterministic offline breakdown. Similarity cannot be submitted by a client.
- assist takes revision, confirmed and consent=true. It requires discovery AI configuration. Two embedding calls compare only normalized labels, with optional structured Gemini review of raw matched terms, priority cues and line numbers. The model proposes normalized requirements, evidence and explanation codes. The API validates these against source terms, tiers and references. Explanations are rendered from checked codes. The UI computes the enhanced score locally using the returned cosine. Unavailable generation and embedding services degrade independently. Each operation shares the monthly quota and may use up to three transport attempts. Use a deadline suitable for sequential embedding and generation stages.
- save requires revision, confirmed, accepted skill labels, optional priorities, sequence and confirm=true. The server recomputes eligibility and rejects stale or unsupported selections.

The scoring path uses allowlisted professional terms and structural checks. No protected characteristics are scoring variables. Sensitive-line, negation and ambiguity filters are conservative and incomplete. Aliases, job headings, employer-specific qualifications, compound requirements, alternatives and nuanced context can be missed or misclassified. Confirm the exact text and context before accepting. No unrestricted tools or model prose are used. Review private exports before sharing.

## Tailoring and export

Each checkbox adds a confirmed job-specific qualification to a new highlights line. The source text stays intact. The letter uses the employer and role, accepted qualifications and up to two short verbatim work examples where eligible. No invented accomplishments, names, employers, dates or numbers are introduced. This conservative template limits stylistic variety. No free-form rewriting is performed.

Compare the normalized resume before and after, review the letter and confirm before exporting. Undo or restore loads an editable selection. Save again to persist it. Up to 50 selection snapshots per resume version are embedded in the private resume record, filtered by job, source revision and rubric. Deleting the resume deletes its snapshots. Expired or deleted jobs cannot be reopened. Snapshots preserve selections rather than provider responses or historical numeric scores. Export uses the current job and normalized source. PDF and DOCX files are generated locally on demand with selectable text. PDF uses Helvetica with a limited character set. Use DOCX for unsupported scripts. Existing PDF typography and columns are not reproduced.

## Verification

Run pnpm test:match for scoring, aliases, missing evidence, boundary cases, 30 duration ratios, grounding and PDF/DOCX readback. With Compose running, pnpm test:auth covers private access, tampered input, optimistic concurrency, browser confirmation, undo and downloads. pnpm test:ai includes a deterministic rejection of provider-supplied scores. These tests do not establish real-provider accuracy. The larger human review across 50 pairs and a representative multi-category benchmark remain open.
