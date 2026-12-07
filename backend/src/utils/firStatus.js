const crypto = require("crypto");

const FIR_STATUS = {
  REGISTERED: "REGISTERED",
  UNDER_REVIEW: "UNDER_REVIEW",
  INVESTIGATION_IN_PROGRESS: "INVESTIGATION_IN_PROGRESS",
  EVIDENCE_COLLECTED: "EVIDENCE_COLLECTED",
  CHARGESHEET_FILED: "CHARGESHEET_FILED",
  CLOSED: "CLOSED",
};

const FIR_STATUS_TO_INDEX = {
  REGISTERED: 0,
  UNDER_REVIEW: 1,
  INVESTIGATION_IN_PROGRESS: 2,
  EVIDENCE_COLLECTED: 3,
  CHARGESHEET_FILED: 4,
  CLOSED: 5,
};

const INDEX_TO_FIR_STATUS = [
  "REGISTERED",
  "UNDER_REVIEW",
  "INVESTIGATION_IN_PROGRESS",
  "EVIDENCE_COLLECTED",
  "CHARGESHEET_FILED",
  "CLOSED",
];

const ACTIVE_TRANSITIONS = {
  REGISTERED: "UNDER_REVIEW",
  UNDER_REVIEW: "INVESTIGATION_IN_PROGRESS",
  INVESTIGATION_IN_PROGRESS: "EVIDENCE_COLLECTED",
  EVIDENCE_COLLECTED: "CHARGESHEET_FILED",
};

/**
 * Validates active FIR lifecycle transitions matching FIRManagement.sol `_isValidTransition`.
 * Transitioning to CLOSED must use the dedicated closure workflow (`closeFIR`).
 */
function isValidActiveStatusTransition(currentStatus, nextStatus) {
  return ACTIVE_TRANSITIONS[currentStatus] === nextStatus;
}

function getNextAllowedStatus(currentStatus) {
  return ACTIVE_TRANSITIONS[currentStatus] || null;
}

function generateUniqueFirId() {
  const year = new Date().getUTCFullYear();
  const rand = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `FIR-${year}-${rand}`;
}

function generateComplaintNumber() {
  const year = new Date().getUTCFullYear();
  const rand = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `CMP-${year}-${rand}`;
}

module.exports = {
  FIR_STATUS,
  FIR_STATUS_TO_INDEX,
  INDEX_TO_FIR_STATUS,
  isValidActiveStatusTransition,
  getNextAllowedStatus,
  generateUniqueFirId,
  generateComplaintNumber,
};
