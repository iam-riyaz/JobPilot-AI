# Atlas data model

All records carry _id and UTC timestamps. Private records carry ownerId derived from the session. U means unique compound index. Use ObjectIds except provider identifiers. Enforce shape in Zod and Mongoose, plus database constraints for uniqueness. Avoid unbounded embedded arrays.

| Collection   | Core fields                                                                                      | Indexes in order                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| users        | issuer, subject, displayName, status, consentVersion, aiEnabled                                  | U(issuer,subject)                                                                |
| sessions     | digest, ownerId, idleUntil, expiresAt                                                            | U(digest), ownerId, TTL(expiresAt)                                               |
| documents    | ownerId, random objectKey, sha256, scanState, revision, deletionState                            | U(ownerId,sha256), (ownerId,createdAt desc)                                      |
| profiles     | ownerId, revision, bounded facts with factId, value, sourceId, offsets, confirmation             | U(ownerId,revision desc)                                                         |
| catalogJobs  | feed, externalId, title, body, location, active, expiresAt, revision                             | U(feed,externalId), (active,location,updatedAt desc,_id desc)                    |
| privateJobs  | ownerId, title, body, active, revision                                                           | (ownerId,updatedAt desc,_id desc)                                                |
| chunks       | scope, ownerId for private, sourceType, sourceId, revision, ordinal, text, vector, space, active | U(scope,sourceId,revision,ordinal,space), (ownerId,sourceId), vector index below |
| artifacts    | ownerId, kind, operationId, profileRevision, jobRef, sourceIds, payload, provenance              | U(operationId), (ownerId,sourceIds), (ownerId,jobRef,kind)                       |
| messages     | ownerId, threadId, sequence, role, text, citations, expiresAt                                    | U(ownerId,threadId,sequence), TTL(expiresAt)                                     |
| applications | ownerId, jobRef, stage, version, nextActionAt, appliedAt, firstInterviewAt                       | U(ownerId,jobRef), (ownerId,stage,nextActionAt), (ownerId,appliedAt)             |
| stageEvents  | ownerId, applicationId, version, from, to, occurredAt                                            | U(ownerId,applicationId,version)                                                 |
| operations   | ownerId, kind, key, requestHash, state, attempts, leaseToken, dueAt, correlationId, resultRef    | U(ownerId,kind,key), (state,dueAt), (ownerId,createdAt desc)                     |
| usage        | ownerId, monthUTC, reserved, consumed, limit                                                     | U(ownerId,monthUTC)                                                              |
| charges      | ownerId, operationId, attempt, model, tokens, estimatedMicros, status                            | U(operationId,attempt), (ownerId,createdAt desc)                                 |

Use tagged job references including scope. Store approved job snapshots only where licensing permits. Update application and append event in one transaction. Count distinct applications first submitted in range that ever reached interview divided by submitted applications in range. Show unavailable for zero denominator. Preserve milestones on rejection.

Use separate Atlas Search text indexes for job title and body with owner and active filters. Atlas Vector Search on chunks.vector uses 768 dimensions, cosine and filter fields scope, ownerId, sourceType, sourceId, active, space and location for jobs. Provision indexes via reviewed migrations with autoIndex disabled in production. Validate query plans and index readiness before switching reads. TTL cleanup is asynchronous. Enforce expiry on reads. See [AI](ai-architecture.md) for revision checks.
