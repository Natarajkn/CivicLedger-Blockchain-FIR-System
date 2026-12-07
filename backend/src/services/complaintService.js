const AppError = require("../utils/AppError");
const {
  assertNonEmptyString,
  validateEmail,
  validateOptionalPhone,
  validateUuid,
} = require("../utils/validators");
const { generateComplaintNumber } = require("../utils/firStatus");
const complaintRepository = require("../repositories/complaintRepository");

const ALLOWED_COMPLAINT_STATUS_FILTERS = [
  "SUBMITTED",
  "UNDER_REVIEW",
  "CONVERTED_TO_FIR",
  "REJECTED",
];

function validateDateInput(value, fieldName = "incidentDate") {
  const parsed = new Date(value);
  if (!value || Number.isNaN(parsed.getTime())) {
    throw new AppError(`Invalid ${fieldName}. Provide a valid ISO-8601 date.`, 400, "VALIDATION_ERROR", {
      field: fieldName,
    });
  }
  return parsed;
}

function validatePhoneRequired(phone, fieldName = "complainantPhone") {
  const trimmed = assertNonEmptyString(phone, fieldName, { min: 7, max: 20 });
  if (!/^\+?[0-9\s\-()]{7,20}$/.test(trimmed)) {
    throw new AppError(`Invalid ${fieldName} format.`, 400, "VALIDATION_ERROR", {
      field: fieldName,
    });
  }
  return trimmed;
}

function validateOptionalText(value, fieldName, max = 2000) {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  return assertNonEmptyString(value, fieldName, { min: 1, max });
}

function validateComplaintPayload(payload) {
  if (!payload || typeof payload !== "object") {
    throw new AppError("Request body is required.", 400, "VALIDATION_ERROR");
  }

  const complainantName = assertNonEmptyString(
    payload.complainantName,
    "complainantName",
    { min: 2, max: 120 }
  );
  const complainantPhone = validatePhoneRequired(
    payload.complainantPhone,
    "complainantPhone"
  );
  const complainantEmail =
    payload.complainantEmail !== undefined &&
    payload.complainantEmail !== null &&
    payload.complainantEmail !== ""
      ? validateEmail(payload.complainantEmail)
      : null;
  const complainantAddress = assertNonEmptyString(
    payload.complainantAddress,
    "complainantAddress",
    { min: 5, max: 300 }
  );
  const complainantIdNumber = validateOptionalText(
    payload.complainantIdNumber,
    "complainantIdNumber",
    80
  );

  const incidentTitle = assertNonEmptyString(payload.incidentTitle, "incidentTitle", {
    min: 3,
    max: 200,
  });
  const incidentDescription = assertNonEmptyString(
    payload.incidentDescription,
    "incidentDescription",
    { min: 10, max: 5000 }
  );
  const incidentCategory = assertNonEmptyString(
    payload.incidentCategory,
    "incidentCategory",
    { min: 2, max: 80 }
  ).toUpperCase();
  const incidentLocation = assertNonEmptyString(
    payload.incidentLocation,
    "incidentLocation",
    { min: 3, max: 255 }
  );
  const incidentDate = validateDateInput(payload.incidentDate, "incidentDate");
  const stationCode = assertNonEmptyString(payload.stationCode, "stationCode", {
    min: 2,
    max: 40,
  }).toUpperCase();
  const accusedDetails = validateOptionalText(payload.accusedDetails, "accusedDetails");
  const witnessDetails = validateOptionalText(payload.witnessDetails, "witnessDetails");

  return {
    complainantName,
    complainantPhone,
    complainantEmail,
    complainantAddress,
    complainantIdNumber,
    incidentTitle,
    incidentDescription,
    incidentCategory,
    incidentLocation,
    incidentDate,
    stationCode,
    accusedDetails,
    witnessDetails,
  };
}

/**
 * Strips sensitive ID, suspect, and witness details before returning a complaint to a citizen.
 */
function projectCitizenComplaint(complaint) {
  if (!complaint) return null;
  const {
    complainantIdNumber: _removedIdNumber,
    accusedDetails: _removedAccused,
    witnessDetails: _removedWitness,
    citizenUserId: _removedCitizenUserId,
    ...citizenSafeComplaint
  } = complaint;
  return citizenSafeComplaint;
}

async function submitComplaint(citizenUserId, payload) {
  const fields = validateComplaintPayload(payload);
  const complaintNumber = generateComplaintNumber();

  const created = await complaintRepository.createComplaint({
    complaintNumber,
    citizenUserId,
    ...fields,
    status: "SUBMITTED",
  });
  return projectCitizenComplaint(created);
}

async function getMyComplaints(citizenUserId) {
  const complaints = await complaintRepository.findComplaintsByCitizen(citizenUserId);
  return complaints.map(projectCitizenComplaint);
}

async function listComplaints(query = {}) {
  const filters = {};
  if (query.status) {
    const status = String(query.status).trim().toUpperCase();
    if (!ALLOWED_COMPLAINT_STATUS_FILTERS.includes(status)) {
      throw new AppError("Invalid complaint status filter.", 400, "VALIDATION_ERROR");
    }
    filters.status = status;
  }
  if (query.stationCode) {
    filters.stationCode = assertNonEmptyString(query.stationCode, "stationCode", {
      min: 2,
      max: 40,
    }).toUpperCase();
  }
  return complaintRepository.listComplaints(filters);
}

async function getComplaintDetails(user, complaintId) {
  const id = validateUuid(complaintId, "complaintId");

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

  if (user.role === "CITIZEN") {
    const complaint = await complaintRepository.findCitizenComplaintById(id);
    if (!complaint) {
      throw new AppError("Complaint not found.", 404, "COMPLAINT_NOT_FOUND");
    }
    if (complaint.citizenUserId !== user.id) {
      throw new AppError(
        "Citizens may only view their own complaints.",
        403,
        "FORBIDDEN"
      );
    }
    return projectCitizenComplaint(complaint);
  }

  const complaint = await complaintRepository.findComplaintById(id);
  if (!complaint) {
    throw new AppError("Complaint not found.", 404, "COMPLAINT_NOT_FOUND");
  }

  return complaint;
}

async function rejectComplaint(officerUser, complaintId, payload = {}) {
  const id = validateUuid(complaintId, "complaintId");
  const rejectionReason = assertNonEmptyString(
    payload.rejectionReason,
    "rejectionReason",
    { min: 5, max: 1000 }
  );

  if (
    !officerUser.officerProfile ||
    !officerUser.officerProfile.isChainAuthorized
  ) {
    throw new AppError(
      "Police officer account is not authorized or has been revoked.",
      403,
      "OFFICER_NOT_AUTHORIZED"
    );
  }

  const complaint = await complaintRepository.findComplaintById(id);
  if (!complaint) {
    throw new AppError("Complaint not found.", 404, "COMPLAINT_NOT_FOUND");
  }

  if (!["SUBMITTED", "UNDER_REVIEW"].includes(complaint.status)) {
    throw new AppError(
      `Cannot reject a complaint in ${complaint.status} status.`,
      409,
      "COMPLAINT_NOT_ELIGIBLE"
    );
  }

  return complaintRepository.updateComplaintStatus(id, {
    status: "REJECTED",
    rejectionReason,
  });
}

module.exports = {
  validateComplaintPayload,
  validateOptionalText,
  submitComplaint,
  getMyComplaints,
  listComplaints,
  getComplaintDetails,
  rejectComplaint,
};
