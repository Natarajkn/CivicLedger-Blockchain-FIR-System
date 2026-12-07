const complaintService = require("../services/complaintService");
const firService = require("../services/firService");

async function submitComplaintHandler(req, res, next) {
  try {
    const complaint = await complaintService.submitComplaint(req.user.id, req.body);
    return res.status(201).json({
      success: true,
      data: { complaint },
    });
  } catch (error) {
    return next(error);
  }
}

async function getMyComplaintsHandler(req, res, next) {
  try {
    const complaints = await complaintService.getMyComplaints(req.user.id);
    return res.status(200).json({
      success: true,
      data: { complaints },
    });
  } catch (error) {
    return next(error);
  }
}

async function listComplaintsHandler(req, res, next) {
  try {
    if (
      req.user.role === "POLICE_OFFICER" &&
      (!req.user.officerProfile || !req.user.officerProfile.isChainAuthorized)
    ) {
      const AppError = require("../utils/AppError");
      throw new AppError(
        "Police officer account is not authorized or has been revoked.",
        403,
        "OFFICER_NOT_AUTHORIZED"
      );
    }

    const complaints = await complaintService.listComplaints(req.query);
    return res.status(200).json({
      success: true,
      data: { complaints },
    });
  } catch (error) {
    return next(error);
  }
}

async function getComplaintHandler(req, res, next) {
  try {
    const complaint = await complaintService.getComplaintDetails(
      req.user,
      req.params.complaintId
    );
    return res.status(200).json({
      success: true,
      data: { complaint },
    });
  } catch (error) {
    return next(error);
  }
}

async function rejectComplaintHandler(req, res, next) {
  try {
    const complaint = await complaintService.rejectComplaint(
      req.user,
      req.params.complaintId,
      req.body
    );
    return res.status(200).json({
      success: true,
      data: { complaint },
    });
  } catch (error) {
    return next(error);
  }
}

async function convertComplaintToFirHandler(req, res, next) {
  try {
    const result = await firService.convertComplaintToFir(
      req.user,
      req.params.complaintId,
      req.body
    );
    return res.status(201).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  submitComplaintHandler,
  getMyComplaintsHandler,
  listComplaintsHandler,
  getComplaintHandler,
  rejectComplaintHandler,
  convertComplaintToFirHandler,
};
