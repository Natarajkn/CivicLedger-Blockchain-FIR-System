const { config } = require("../config/env");
const AppError = require("../utils/AppError");
const {
  assertNonEmptyString,
  validateOptionalTxHash,
  validateUuid,
} = require("../utils/validators");
const {
  FIR_STATUS,
  FIR_STATUS_TO_INDEX,
  isValidActiveStatusTransition,
  generateUniqueFirId,
} = require("../utils/firStatus");
const { computeCanonicalFirHash } = require("../utils/canonicalHash");
const complaintRepository = require("../repositories/complaintRepository");
const firRepository = require("../repositories/firRepository");
const blockchainService = require("./blockchainService");
const {
  validateComplaintPayload,
  validateOptionalText,
} = require("./complaintService");

const ACTIVE_UPDATABLE_STATUSES = [
  FIR_STATUS.UNDER_REVIEW,
  FIR_STATUS.INVESTIGATION_IN_PROGRESS,
  FIR_STATUS.EVIDENCE_COLLECTED,
  FIR_STATUS.CHARGESHEET_FILED,
];

function validateEvidenceRefs(evidenceRefs) {
  if (evidenceRefs === undefined || evidenceRefs === null) {
    return null;
  }
  if (typeof evidenceRefs !== "object") {
    throw new AppError(
      "evidenceRefs must be a JSON object or array.",
      400,
      "VALIDATION_ERROR",
      { field: "evidenceRefs" }
    );
  }
  return evidenceRefs;
}

function buildInvestigationTrail(fir) {
  return (fir.investigationRecords || []).map((entry) => ({
    previousStatus: entry.previousStatus,
    newStatus: entry.newStatus,
    notes: entry.notes,
    evidenceSummary: entry.evidenceSummary,
    evidenceRefs: entry.evidenceRefs,
    officerWallet: entry.officer.walletAddress,
  }));
}

async function assertOfficerChainAuthorized(officerUser) {
  if (
    officerUser.role !== "POLICE_OFFICER" ||
    !officerUser.officerProfile ||
    !officerUser.officerProfile.isChainAuthorized
  ) {
    throw new AppError(
      "Police officer account is not authorized or has been revoked.",
      403,
      "OFFICER_NOT_AUTHORIZED"
    );
  }

  const authorizedOnChain = await blockchainService.isOfficerAuthorizedOnChain(
    officerUser.officerProfile.walletAddress
  );

  if (!authorizedOnChain) {
    throw new AppError(
      "Officer wallet address is not authorized on the FIRManagement smart contract.",
      403,
      "OFFICER_NOT_AUTHORIZED_ON_CHAIN"
    );
  }

  return officerUser.officerProfile;
}

function buildBlockchainPayload(method, args, expectedSigner) {
  return {
    contractAddress: config.contractAddress,
    chainId: config.chainId,
    method,
    args,
    expectedSigner,
  };
}

/**
 * Converts an eligible citizen complaint into an off-chain FIR record and returns
 * the canonical SHA-256 hash + MetaMask payload for `registerFIR`.
 */
async function convertComplaintToFir(officerUser, complaintId, payload = {}) {
  const id = validateUuid(complaintId, "complaintId");
  const officerProfile = await assertOfficerChainAuthorized(officerUser);

  const complaint = await complaintRepository.findComplaintById(id);
  if (!complaint) {
    throw new AppError("Complaint not found.", 404, "COMPLAINT_NOT_FOUND");
  }

  if (!["SUBMITTED", "UNDER_REVIEW"].includes(complaint.status) || complaint.fir) {
    throw new AppError(
      "Complaint is not eligible for FIR conversion.",
      409,
      "COMPLAINT_NOT_ELIGIBLE"
    );
  }

  const notes =
    validateOptionalText(payload.notes, "notes", 2000) ||
    `FIR registered from complaint ${complaint.complaintNumber}.`;
  const evidenceSummary = validateOptionalText(
    payload.evidenceSummary,
    "evidenceSummary",
    1000
  );
  const evidenceRefs = validateEvidenceRefs(payload.evidenceRefs);

  const firId = generateUniqueFirId();
  const firCore = {
    firId,
    complainantName: complaint.complainantName,
    complainantPhone: complaint.complainantPhone,
    complainantEmail: complaint.complainantEmail,
    complainantAddress: complaint.complainantAddress,
    complainantIdNumber: complaint.complainantIdNumber,
    incidentTitle: complaint.incidentTitle,
    incidentDescription: complaint.incidentDescription,
    incidentCategory: complaint.incidentCategory,
    incidentLocation: complaint.incidentLocation,
    incidentDate: complaint.incidentDate,
    stationCode: complaint.stationCode,
    accusedDetails: complaint.accusedDetails,
    witnessDetails: complaint.witnessDetails,
  };

  const { dataHash } = computeCanonicalFirHash({
    fir: firCore,
    status: FIR_STATUS.REGISTERED,
    isClosed: false,
    registeringOfficerWallet: officerProfile.walletAddress,
    investigationTrail: [
      {
        previousStatus: null,
        newStatus: FIR_STATUS.REGISTERED,
        notes,
        evidenceSummary,
        evidenceRefs,
        officerWallet: officerProfile.walletAddress,
      },
    ],
  });

  const fir = await firRepository.createFirWithInitialRecord({
    complaintId: complaint.id,
    firData: {
      ...firCore,
      status: FIR_STATUS.REGISTERED,
      currentDataHash: dataHash,
      chainSyncStatus: "PENDING",
      isClosed: false,
      complaintId: complaint.id,
      createdByUserId: complaint.citizenUserId,
      registeringOfficerId: officerProfile.id,
    },
    initialRecordData: {
      officerId: officerProfile.id,
      previousStatus: null,
      newStatus: FIR_STATUS.REGISTERED,
      notes,
      evidenceSummary,
      evidenceRefs,
      canonicalDataHash: dataHash,
    },
  });

  return {
    fir,
    canonicalDataHash: dataHash,
    blockchainPayload: buildBlockchainPayload(
      "registerFIR",
      [fir.firId, dataHash],
      officerProfile.walletAddress
    ),
  };
}

/**
 * Allows an authorized police officer to directly register a new FIR off-chain
 * and obtain the MetaMask payload for `registerFIR`.
 */
async function registerDirectFir(officerUser, payload = {}) {
  const officerProfile = await assertOfficerChainAuthorized(officerUser);
  const fields = validateComplaintPayload(payload);

  const notes =
    validateOptionalText(payload.notes, "notes", 2000) ||
    "Initial FIR registration.";
  const evidenceSummary = validateOptionalText(
    payload.evidenceSummary,
    "evidenceSummary",
    1000
  );
  const evidenceRefs = validateEvidenceRefs(payload.evidenceRefs);

  const firId = generateUniqueFirId();
  const firCore = {
    firId,
    ...fields,
  };

  const { dataHash } = computeCanonicalFirHash({
    fir: firCore,
    status: FIR_STATUS.REGISTERED,
    isClosed: false,
    registeringOfficerWallet: officerProfile.walletAddress,
    investigationTrail: [
      {
        previousStatus: null,
        newStatus: FIR_STATUS.REGISTERED,
        notes,
        evidenceSummary,
        evidenceRefs,
        officerWallet: officerProfile.walletAddress,
      },
    ],
  });

  const fir = await firRepository.createFirWithInitialRecord({
    complaintId: null,
    firData: {
      ...firCore,
      status: FIR_STATUS.REGISTERED,
      currentDataHash: dataHash,
      chainSyncStatus: "PENDING",
      isClosed: false,
      createdByUserId: null,
      registeringOfficerId: officerProfile.id,
    },
    initialRecordData: {
      officerId: officerProfile.id,
      previousStatus: null,
      newStatus: FIR_STATUS.REGISTERED,
      notes,
      evidenceSummary,
      evidenceRefs,
      canonicalDataHash: dataHash,
    },
  });

  return {
    fir,
    canonicalDataHash: dataHash,
    blockchainPayload: buildBlockchainPayload(
      "registerFIR",
      [fir.firId, dataHash],
      officerProfile.walletAddress
    ),
  };
}

/**
 * Verifies the MetaMask `registerFIR` transaction receipt and FIRRegistered event,
 * then marks the off-chain FIR as CONFIRMED.
 */
async function confirmFirRegistration(officerUser, firIdParam, payload = {}) {
  const firId = assertNonEmptyString(firIdParam, "firId", { min: 1, max: 100 });
  const txHash = validateOptionalTxHash(payload?.txHash, "txHash");
  if (!txHash) {
    throw new AppError("txHash is required.", 400, "VALIDATION_ERROR", {
      field: "txHash",
    });
  }

  const officerProfile = await assertOfficerChainAuthorized(officerUser);
  const fir = await firRepository.findFirByFirId(firId);
  if (!fir) {
    throw new AppError("FIR record not found.", 404, "FIR_NOT_FOUND");
  }

  if (fir.chainSyncStatus === "CONFIRMED" && fir.registerTxHash) {
    throw new AppError(
      "FIR registration is already confirmed on-chain.",
      409,
      "ALREADY_CONFIRMED"
    );
  }

  const verifiedTx = await blockchainService.verifyRegistrationTransaction({
    txHash,
    expectedOfficerWallet: officerProfile.walletAddress,
    expectedFirId: fir.firId,
    expectedDataHash: fir.currentDataHash,
  });

  const initialRecord = fir.investigationRecords[0];
  return firRepository.confirmFirRegistration(fir.id, initialRecord?.id, {
    registerTxHash: verifiedTx.txHash,
    blockNumber: verifiedTx.blockNumber,
  });
}

function validateStatusUpdateInputs(payload) {
  if (!payload || typeof payload !== "object") {
    throw new AppError("Request body is required.", 400, "VALIDATION_ERROR");
  }

  const newStatus = assertNonEmptyString(payload.newStatus, "newStatus", {
    min: 3,
    max: 40,
  }).toUpperCase();

  if (newStatus === FIR_STATUS.CLOSED) {
    throw new AppError(
      "Use the FIR closure endpoints (/close/prepare and /close/confirm) to close an FIR.",
      400,
      "USE_CLOSE_ENDPOINT"
    );
  }

  if (!ACTIVE_UPDATABLE_STATUSES.includes(newStatus)) {
    throw new AppError("Invalid target FIR status.", 400, "VALIDATION_ERROR", {
      field: "newStatus",
    });
  }

  const notes = assertNonEmptyString(payload.notes, "notes", {
    min: 3,
    max: 2000,
  });
  const evidenceSummary = validateOptionalText(
    payload.evidenceSummary,
    "evidenceSummary",
    1000
  );
  const evidenceRefs = validateEvidenceRefs(payload.evidenceRefs);

  return { newStatus, notes, evidenceSummary, evidenceRefs };
}

async function loadActiveConfirmedFirForUpdate(firId) {
  const fir = await firRepository.findFirByFirId(firId);
  if (!fir) {
    throw new AppError("FIR record not found.", 404, "FIR_NOT_FOUND");
  }
  if (fir.isClosed || fir.status === FIR_STATUS.CLOSED) {
    throw new AppError("Closed FIR records cannot be modified.", 409, "FIR_ALREADY_CLOSED");
  }
  if (fir.chainSyncStatus !== "CONFIRMED") {
    throw new AppError(
      "FIR registration must be confirmed on-chain before status updates.",
      409,
      "FIR_NOT_CONFIRMED_ON_CHAIN"
    );
  }
  return fir;
}

/**
 * Prepares the next canonical SHA-256 hash and MetaMask payload for `updateFIRStatus`.
 */
async function prepareStatusUpdate(officerUser, firIdParam, payload) {
  const firId = assertNonEmptyString(firIdParam, "firId", { min: 1, max: 100 });
  const { newStatus, notes, evidenceSummary, evidenceRefs } =
    validateStatusUpdateInputs(payload);

  const officerProfile = await assertOfficerChainAuthorized(officerUser);
  const fir = await loadActiveConfirmedFirForUpdate(firId);

  if (!isValidActiveStatusTransition(fir.status, newStatus)) {
    throw new AppError(
      `Invalid status transition from ${fir.status} to ${newStatus}.`,
      400,
      "INVALID_STATUS_TRANSITION"
    );
  }

  const nextTrail = [
    ...buildInvestigationTrail(fir),
    {
      previousStatus: fir.status,
      newStatus,
      notes,
      evidenceSummary,
      evidenceRefs,
      officerWallet: officerProfile.walletAddress,
    },
  ];

  const { dataHash } = computeCanonicalFirHash({
    fir,
    status: newStatus,
    isClosed: false,
    registeringOfficerWallet: fir.registeringOfficer.walletAddress,
    investigationTrail: nextTrail,
  });

  return {
    firId: fir.firId,
    previousStatus: fir.status,
    newStatus,
    canonicalDataHash: dataHash,
    blockchainPayload: buildBlockchainPayload(
      "updateFIRStatus",
      [fir.firId, FIR_STATUS_TO_INDEX[newStatus], dataHash],
      officerProfile.walletAddress
    ),
  };
}

/**
 * Verifies the MetaMask `updateFIRStatus` transaction receipt & event,
 * then updates the off-chain FIR status and appends an InvestigationRecord.
 */
async function confirmStatusUpdate(officerUser, firIdParam, payload) {
  const firId = assertNonEmptyString(firIdParam, "firId", { min: 1, max: 100 });
  const { newStatus, notes, evidenceSummary, evidenceRefs } =
    validateStatusUpdateInputs(payload);
  const txHash = validateOptionalTxHash(payload?.txHash, "txHash");
  if (!txHash) {
    throw new AppError("txHash is required.", 400, "VALIDATION_ERROR", {
      field: "txHash",
    });
  }

  const officerProfile = await assertOfficerChainAuthorized(officerUser);
  const fir = await loadActiveConfirmedFirForUpdate(firId);

  if (!isValidActiveStatusTransition(fir.status, newStatus)) {
    throw new AppError(
      `Invalid status transition from ${fir.status} to ${newStatus}.`,
      400,
      "INVALID_STATUS_TRANSITION"
    );
  }

  const nextTrail = [
    ...buildInvestigationTrail(fir),
    {
      previousStatus: fir.status,
      newStatus,
      notes,
      evidenceSummary,
      evidenceRefs,
      officerWallet: officerProfile.walletAddress,
    },
  ];

  const { dataHash } = computeCanonicalFirHash({
    fir,
    status: newStatus,
    isClosed: false,
    registeringOfficerWallet: fir.registeringOfficer.walletAddress,
    investigationTrail: nextTrail,
  });

  const verifiedTx = await blockchainService.verifyStatusUpdateTransaction({
    txHash,
    expectedOfficerWallet: officerProfile.walletAddress,
    expectedFirId: fir.firId,
    expectedPreviousStatusIndex: FIR_STATUS_TO_INDEX[fir.status],
    expectedNewStatusIndex: FIR_STATUS_TO_INDEX[newStatus],
    expectedDataHash: dataHash,
  });

  return firRepository.applyFirStatusUpdate({
    firRecordId: fir.id,
    newStatus,
    currentDataHash: dataHash,
    investigationData: {
      officerId: officerProfile.id,
      previousStatus: fir.status,
      newStatus,
      notes,
      evidenceSummary,
      evidenceRefs,
      canonicalDataHash: dataHash,
      txHash: verifiedTx.txHash,
      blockNumber: verifiedTx.blockNumber,
    },
  });
}

/**
 * Prepares the final canonical SHA-256 hash and MetaMask payload for `closeFIR`.
 */
async function prepareClosure(officerUser, firIdParam, payload = {}) {
  const firId = assertNonEmptyString(firIdParam, "firId", { min: 1, max: 100 });
  const notes = assertNonEmptyString(payload?.notes, "notes", {
    min: 3,
    max: 2000,
  });
  const evidenceSummary = validateOptionalText(
    payload?.evidenceSummary,
    "evidenceSummary",
    1000
  );
  const evidenceRefs = validateEvidenceRefs(payload?.evidenceRefs);

  const officerProfile = await assertOfficerChainAuthorized(officerUser);
  const fir = await loadActiveConfirmedFirForUpdate(firId);

  const nextTrail = [
    ...buildInvestigationTrail(fir),
    {
      previousStatus: fir.status,
      newStatus: FIR_STATUS.CLOSED,
      notes,
      evidenceSummary,
      evidenceRefs,
      officerWallet: officerProfile.walletAddress,
    },
  ];

  const { dataHash } = computeCanonicalFirHash({
    fir,
    status: FIR_STATUS.CLOSED,
    isClosed: true,
    registeringOfficerWallet: fir.registeringOfficer.walletAddress,
    investigationTrail: nextTrail,
  });

  return {
    firId: fir.firId,
    previousStatus: fir.status,
    newStatus: FIR_STATUS.CLOSED,
    finalDataHash: dataHash,
    blockchainPayload: buildBlockchainPayload(
      "closeFIR",
      [fir.firId, dataHash],
      officerProfile.walletAddress
    ),
  };
}

/**
 * Verifies the MetaMask `closeFIR` transaction receipt & FIRClosed event,
 * then closes the FIR off-chain and appends the final InvestigationRecord.
 */
async function confirmClosure(officerUser, firIdParam, payload = {}) {
  const firId = assertNonEmptyString(firIdParam, "firId", { min: 1, max: 100 });
  const notes = assertNonEmptyString(payload?.notes, "notes", {
    min: 3,
    max: 2000,
  });
  const evidenceSummary = validateOptionalText(
    payload?.evidenceSummary,
    "evidenceSummary",
    1000
  );
  const evidenceRefs = validateEvidenceRefs(payload?.evidenceRefs);
  const txHash = validateOptionalTxHash(payload?.txHash, "txHash");
  if (!txHash) {
    throw new AppError("txHash is required.", 400, "VALIDATION_ERROR", {
      field: "txHash",
    });
  }

  const officerProfile = await assertOfficerChainAuthorized(officerUser);
  const fir = await loadActiveConfirmedFirForUpdate(firId);

  const nextTrail = [
    ...buildInvestigationTrail(fir),
    {
      previousStatus: fir.status,
      newStatus: FIR_STATUS.CLOSED,
      notes,
      evidenceSummary,
      evidenceRefs,
      officerWallet: officerProfile.walletAddress,
    },
  ];

  const { dataHash } = computeCanonicalFirHash({
    fir,
    status: FIR_STATUS.CLOSED,
    isClosed: true,
    registeringOfficerWallet: fir.registeringOfficer.walletAddress,
    investigationTrail: nextTrail,
  });

  const verifiedTx = await blockchainService.verifyClosureTransaction({
    txHash,
    expectedOfficerWallet: officerProfile.walletAddress,
    expectedFirId: fir.firId,
    expectedFinalHash: dataHash,
  });

  return firRepository.applyFirClosure({
    firRecordId: fir.id,
    finalDataHash: dataHash,
    closeTxHash: verifiedTx.txHash,
    closedAt: new Date(verifiedTx.timestamp * 1000),
    investigationData: {
      officerId: officerProfile.id,
      previousStatus: fir.status,
      newStatus: FIR_STATUS.CLOSED,
      notes,
      evidenceSummary,
      evidenceRefs,
      canonicalDataHash: dataHash,
      txHash: verifiedTx.txHash,
      blockNumber: verifiedTx.blockNumber,
    },
  });
}

async function listFirs(user, query = {}) {
  const filters = {};
  if (query.status) {
    const status = String(query.status).trim().toUpperCase();
    if (!FIR_STATUS[status]) {
      throw new AppError("Invalid FIR status filter.", 400, "VALIDATION_ERROR");
    }
    filters.status = status;
  }
  if (query.stationCode) {
    filters.stationCode = assertNonEmptyString(query.stationCode, "stationCode", {
      min: 2,
      max: 40,
    }).toUpperCase();
  }

  if (
    user.role === "POLICE_OFFICER" &&
    (!user.officerProfile || !user.officerProfile.isChainAuthorized)
  ) {
    throw new AppError(
      "Police officer account is not authorized or has been revoked.",
      403,
      "OFFICER_NOT_AUTHORIZED"
    );
  }

  return firRepository.listFirs(filters);
}

function assertFirReadAuthorization(user) {
  if (
    user.role === "POLICE_OFFICER" &&
    (!user.officerProfile || !user.officerProfile.isChainAuthorized)
  ) {
    throw new AppError(
      "Police officer account is not authorized or has been revoked.",
      403,
      "OFFICER_NOT_AUTHORIZED"
    );
  }
}

function assertCitizenFirOwnership(user, fir) {
  if (user.role === "CITIZEN" && fir.createdByUserId !== user.id) {
    throw new AppError(
      "Citizens may only view their own FIR records.",
      403,
      "FORBIDDEN"
    );
  }
}

/**
 * Strips sensitive third-party and government ID fields before returning an FIR to a citizen.
 */
function projectCitizenFir(fir) {
  if (!fir) return null;
  const {
    complainantIdNumber: _removedIdNumber,
    accusedDetails: _removedAccused,
    witnessDetails: _removedWitness,
    createdByUserId: _removedOwnerId,
    ...citizenSafeFir
  } = fir;
  return citizenSafeFir;
}

async function getAuthorizedFullFir(user, firIdParam) {
  const firId = assertNonEmptyString(firIdParam, "firId", { min: 1, max: 100 });
  assertFirReadAuthorization(user);

  const fir = await firRepository.findFirByFirId(firId);
  if (!fir) {
    throw new AppError("FIR record not found.", 404, "FIR_NOT_FOUND");
  }

  assertCitizenFirOwnership(user, fir);
  return fir;
}

async function getFirDetails(user, firIdParam) {
  const firId = assertNonEmptyString(firIdParam, "firId", { min: 1, max: 100 });
  assertFirReadAuthorization(user);

  if (user.role === "CITIZEN") {
    const fir = await firRepository.findCitizenFirByFirId(firId);
    if (!fir) {
      throw new AppError("FIR record not found.", 404, "FIR_NOT_FOUND");
    }
    assertCitizenFirOwnership(user, fir);
    return projectCitizenFir(fir);
  }

  const fir = await firRepository.findFirByFirId(firId);
  if (!fir) {
    throw new AppError("FIR record not found.", 404, "FIR_NOT_FOUND");
  }
  return fir;
}

/**
 * Recomputes the canonical off-chain SHA-256 hash and cross-verifies it against
 * FIRManagement.sol `getFIR` and `verifyRecordHash`.
 */
async function verifyFirIntegrity(user, firIdParam) {
  const fir = await getAuthorizedFullFir(user, firIdParam);

  const { dataHash: offChainHash } = computeCanonicalFirHash({
    fir,
    status: fir.status,
    isClosed: fir.isClosed,
    registeringOfficerWallet: fir.registeringOfficer.walletAddress,
    investigationTrail: buildInvestigationTrail(fir),
  });

  const [onChainRecord, onChainHashMatches] = await Promise.all([
    blockchainService.getFirOnChain(fir.firId),
    blockchainService.verifyRecordHashOnChain(fir.firId, offChainHash),
  ]);

  const isVerified = Boolean(
    onChainRecord &&
      onChainHashMatches === true &&
      onChainRecord.dataHash.toLowerCase() === offChainHash.toLowerCase() &&
      onChainRecord.dataHash.toLowerCase() === fir.currentDataHash.toLowerCase() &&
      onChainRecord.status === fir.status &&
      onChainRecord.isClosed === fir.isClosed
  );

  return {
    firId: fir.firId,
    isVerified,
    offChainHash,
    storedHash: fir.currentDataHash,
    onChainHash: onChainRecord ? onChainRecord.dataHash : null,
    offChainStatus: fir.status,
    onChainStatus: onChainRecord ? onChainRecord.status : null,
    isClosedOffChain: fir.isClosed,
    isClosedOnChain: onChainRecord ? onChainRecord.isClosed : null,
    onChainRecord,
  };
}

module.exports = {
  convertComplaintToFir,
  registerDirectFir,
  confirmFirRegistration,
  prepareStatusUpdate,
  confirmStatusUpdate,
  prepareClosure,
  confirmClosure,
  listFirs,
  getFirDetails,
  verifyFirIntegrity,
};
