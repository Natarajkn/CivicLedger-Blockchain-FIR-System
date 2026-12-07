# FIR Canonical SHA-256 Hashing Specification (`FIR_CANONICAL_V1`)

This document specifies how the backend generates deterministic `bytes32` SHA-256 hashes anchored to `FIRManagement.sol`, ensuring sensitive complainant information stays off-chain in PostgreSQL while remaining cryptographically tamper-evident.

## 1. Canonical JSON Rules

1. Every object's own enumerable keys are sorted recursively in ascending lexicographical order (`Array.prototype.sort()`).
2. Properties with `undefined` values are omitted from objects; `undefined` items in arrays are normalized to `null`.
3. `Date` instances are converted to ISO-8601 UTC strings via `.toISOString()`.
4. Strings are UTF-8 encoded and serialized with `JSON.stringify` without extra whitespace.
5. The UTF-8 byte sequence of the canonical JSON string is hashed with SHA-256 (`ethers.sha256(ethers.toUtf8Bytes(canonicalJson))`) to produce a `0x`-prefixed 32-byte (`bytes32`) digest.

## 2. Privacy-Preserving Complainant Commitment

Raw complainant PII is never included directly on-chain and is isolated into a sub-commitment (`complainantRefHash`):

```json
{
  "complainantAddress": "<trimmed string>",
  "complainantEmail": "<trimmed lowercase string or null>",
  "complainantIdNumber": "<trimmed string or null>",
  "complainantName": "<trimmed string>",
  "complainantPhone": "<trimmed string>"
}
```

`complainantRefHash = sha256(canonicalJson(complainantSubObject))`

## 3. Canonical FIR Record Structure (`FIR_CANONICAL_V1`)

Volatile database fields (`id`, `createdAt`, `updatedAt`, `txHash`, `blockNumber`) are intentionally excluded so the digest is deterministic **before** MetaMask signs the blockchain transaction and remains reproducible during audits:

```json
{
  "accusedDetails": "<trimmed string or null>",
  "complainantRefHash": "0x...",
  "firId": "FIR-2026-XXXXXXXX",
  "incidentCategory": "...",
  "incidentDate": "2026-12-01T10:00:00.000Z",
  "incidentDescription": "...",
  "incidentLocation": "...",
  "incidentTitle": "...",
  "investigationTrail": [
    {
      "evidenceRefs": null,
      "evidenceSummary": null,
      "newStatus": "REGISTERED",
      "notes": "...",
      "officerWallet": "0xChecksummedAddress",
      "previousStatus": null
    }
  ],
  "isClosed": false,
  "registeringOfficerWallet": "0xChecksummedAddress",
  "schemaVersion": "FIR_CANONICAL_V1",
  "stationCode": "STN-101",
  "status": "REGISTERED",
  "witnessDetails": "<trimmed string or null>"
}
```

## 4. Verification Workflow

To verify record integrity (`GET /api/firs/:firId/verify`):
1. Load the off-chain `FIR` record and its `InvestigationRecord` history ordered chronologically (`createdAt ASC`, `id ASC`).
2. Recompute `offChainHash` using `computeCanonicalFirHash(...)`.
3. Query `FIRManagement.getFIR(firId)` and `FIRManagement.verifyRecordHash(firId, offChainHash)` from the read-only JSON-RPC provider.
4. Confirm `offChainHash === onChainRecord.dataHash`, `verifyRecordHash === true`, and off-chain status matches on-chain status.
