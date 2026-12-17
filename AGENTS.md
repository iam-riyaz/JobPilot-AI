# JobPilot AI — Intelligent Job Application Copilot

Build a production SaaS and an honest public engineering portfolio. Read docs/implementation-roadmap.md and relevant decisions before changes. Inspect existing files and preserve working behavior and user edits. Work within the approved phase. Planning ends at review. Keep requirements, decision records, threats, API contracts, costs and measurable acceptance checks current.

- Use pnpm workspaces and strict TypeScript throughout. Apply SOLID and separation of concerns in a modular monolith. Add abstractions only for concrete boundaries.
- Organize React and Vite by feature. Use Tailwind CSS and shadcn/ui, TanStack Query for server state and Zustand for ephemeral UI. Provide responsive, accessible flows, keyboard support and recovery states. Ship only working controls and complete features.
- Use Node.js, Express.js, Mongoose and MongoDB Atlas with Atlas Vector Search. Use indexed, bounded queries. Version REST APIs, validate environment and runtime boundaries with Zod, centralize errors and return consistent contracts.
- Authenticate securely and enforce resource ownership on every access including workers and retrieval. Protect secrets with managed injection. Never hardcode credentials or log sensitive inputs. Use structured logging with correlation IDs.
- Use Redis and BullMQ with idempotent jobs, deadlines, bounded retries and explicit degraded states. Design for duplicate delivery and deletion during processing.
- Isolate Gemini generation and embedding APIs behind provider interfaces. Prefer configurable Gemini 2.5 Flash only if genuinely available. Verify current SDK, model identity, routing and support before enabling. Never silently substitute models. Use real embeddings. Respect consent and budgets. Ground claims in user evidence. Never invent qualifications.
- Require unit, integration and end-to-end tests with negative authorization and failure cases. Keep doubles inside tests. Never present fake AI, fabricated results, benchmarks or deployment claims. Report what ran, what failed and what remains unverified. Keep public GitHub examples synthetic and free of personal data.
