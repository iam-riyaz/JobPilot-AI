# ADR 001 • Proposed foundations

Status is proposed pending planning review.

| Decision                                      | Alternative considered                           | Consequence and revisit trigger                                                                                           |
| --------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Modular monolith with separate worker process | Independently deployed domain services           | One release and simpler transactions. Shared release risk. Split only for measured isolation or scaling needs.            |
| Managed OIDC and opaque sessions              | Local password recovery or browser bearer tokens | Less credential custody and immediate revocation. Adds identity dependency and session reads. Revisit for native clients. |
| Atlas as primary and vector store             | Dedicated vector database                        | Fewer synchronization paths and vendors. Search competes for resources. Benchmark dedicated nodes if query targets fail.  |
| Transactional operation ledger with BullMQ    | Direct enqueue after database writes             | Extra polling and writes buy recovery across Redis outages. Revisit at sustained dispatch lag.                            |
| Transparent rubric and constrained drafting   | Model-only scoring and freeform generation       | Reproducible evidence and fewer invented claims at cost of language variety. Expand only after groundedness review.       |
| Private paste plus licensed catalog           | Automated web collection                         | Controlled provenance and reduced privacy exposure. Catalog breadth depends on commercial rights.                         |
| Single region pilot                           | Active-active regions                            | Lower fixed costs and simpler deletion. Regional downtime remains possible. Revisit against recovery objectives.          |

Record future decisions separately with evidence, owner, date, affected controls and rollback path.
