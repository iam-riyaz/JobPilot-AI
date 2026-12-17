# ADR 002 • Runtime foundation

Accepted for phase 1a. Separate API and worker workspace entrypoints share runtime configuration and one lockfile. Compiled ESM and TypeScript project references keep production startup independent of TypeScript loaders. This requires an initial build before consumers can import packages. Root commands handle build ordering.

The worker connects and checks dependencies only. Add BullMQ when a durable operation exists. This avoids inventing a processor and leaves job semantics open to integration tests. Use separate Redis settings for future blocking BullMQ clients. The API client uses bounded retries and command deadlines.

A static Vite bundle expects a same-origin reverse proxy. The local Vite proxy avoids enabling broad CORS. The only page exercises real readiness. Status endpoints reveal aggregate availability, so limit probe traffic at ingress. Authentication, product data, AI calls and external deployment remain outside this slice.
