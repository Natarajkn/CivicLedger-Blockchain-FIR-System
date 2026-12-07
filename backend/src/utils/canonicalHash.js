const { ethers } = require("ethers");

/**
 * Recursively serializes a value into deterministic canonical JSON:
 * - Object keys are sorted lexicographically (UTF-16 code unit order).
 * - Undefined object properties are omitted; undefined array elements become null.
 * - Dates are normalized to ISO-8601 UTC strings.
 * - No whitespace is inserted between tokens.
 */
function canonicalizeValue(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : canonicalizeValue(item)));
  }
  if (typeof value === "object") {
    const sorted = {};
    const keys = Object.keys(value).sort();
    for (const key of keys) {
      if (value[key] !== undefined) {
        sorted[key] = canonicalizeValue(value[key]);
      }
    }
    return sorted;
  }
  return value;
}

function canonicalStringify(value) {
  return JSON.stringify(canonicalizeValue(value));
}

function computeSha256Hex(value) {
  const serialized = typeof value === "string" ? value : canonicalStringify(value);
  return ethers.sha256(ethers.toUtf8Bytes(serialized));
}

/**
 * Computes a one-way SHA-256 commitment for sensitive complainant PII so
 * complainant details remain off-chain while still being tamper-evident.
 */
function computeComplainantCommitment(fir) {
  return computeSha256Hex({
    complainantAddress: String(fir.complainantAddress || "").trim(),
    complainantEmail: fir.complainantEmail
      ? String(fir.complainantEmail).trim().toLowerCase()
      : null,
    complainantIdNumber: fir.complainantIdNumber
      ? String(fir.complainantIdNumber).trim()
      : null,
    complainantName: String(fir.complainantName || "").trim(),
    complainantPhone: String(fir.complainantPhone || "").trim(),
  });
}

/**
 * Builds the deterministic canonical FIR payload (FIR_CANONICAL_V1).
 * Excludes volatile DB timestamps and transaction hashes so the hash can be
 * computed prior to MetaMask signing and reproduced identically during audits.
 */
function buildCanonicalFirPayload({
  fir,
  status,
  isClosed,
  registeringOfficerWallet,
  investigationTrail = [],
}) {
  return {
    schemaVersion: "FIR_CANONICAL_V1",
    firId: fir.firId,
    stationCode: String(fir.stationCode).trim().toUpperCase(),
    incidentCategory: String(fir.incidentCategory).trim(),
    incidentTitle: String(fir.incidentTitle).trim(),
    incidentDescription: String(fir.incidentDescription).trim(),
    incidentLocation: String(fir.incidentLocation).trim(),
    incidentDate: new Date(fir.incidentDate).toISOString(),
    complainantRefHash: computeComplainantCommitment(fir),
    accusedDetails: fir.accusedDetails ? String(fir.accusedDetails).trim() : null,
    witnessDetails: fir.witnessDetails ? String(fir.witnessDetails).trim() : null,
    status,
    isClosed: Boolean(isClosed),
    registeringOfficerWallet: ethers.getAddress(registeringOfficerWallet),
    investigationTrail: investigationTrail.map((entry) => ({
      previousStatus: entry.previousStatus || null,
      newStatus: entry.newStatus,
      notes: String(entry.notes).trim(),
      evidenceSummary: entry.evidenceSummary
        ? String(entry.evidenceSummary).trim()
        : null,
      evidenceRefs: entry.evidenceRefs ?? null,
      officerWallet: ethers.getAddress(entry.officerWallet),
    })),
  };
}

function computeCanonicalFirHash(params) {
  const payload = buildCanonicalFirPayload(params);
  return {
    canonicalPayload: canonicalizeValue(payload),
    canonicalJson: canonicalStringify(payload),
    dataHash: computeSha256Hex(payload),
  };
}

module.exports = {
  canonicalizeValue,
  canonicalStringify,
  computeSha256Hex,
  computeComplainantCommitment,
  buildCanonicalFirPayload,
  computeCanonicalFirHash,
};
