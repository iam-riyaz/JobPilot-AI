# ADR 003 • Identity and private storage

The password requirement revises ADR 001. Email ownership is checked before a password can be established. A one-time email challenge avoids binding an unverified password to a mailbox. Recovery invalidates all prior sessions by replacing the account version. Google uses authorization code flow through openid-client, Google discovery, S256 PKCE, nonce and a five-minute Redis transaction bound to a second opaque browser cookie. The fixed issuer and Google subject identify users. A conflicting address cannot link accounts. No provider refresh token is retained.

Opaque credentials allow immediate revocation at the cost of database access on every request. Each login replaces the current browser credential for this account. Active sessions can also rotate without extending their lifetime. The production topology requires a same-origin HTTPS reverse proxy. Cross-site cookie deployment is unsupported.

The current small-file implementation stores bounded private binary data in MongoDB, allowing transactional account erasure. This increases Atlas storage and backup costs. Before enabling document parsing, move bytes to a quarantined object store with scanning, lifecycle controls and deletion reconciliation. Choose a verified Resend domain and budget for transactional mail. No new paid services were provisioned.
