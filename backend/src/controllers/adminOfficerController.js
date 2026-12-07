const adminOfficerService = require("../services/adminOfficerService");

async function createOfficerHandler(req, res, next) {
  try {
    const officerUser = await adminOfficerService.createOfficer(req.body);
    return res.status(201).json({
      success: true,
      data: { officer: officerUser },
    });
  } catch (error) {
    return next(error);
  }
}

async function listOfficersHandler(_req, res, next) {
  try {
    const officers = await adminOfficerService.getAllOfficers();
    return res.status(200).json({
      success: true,
      data: { officers },
    });
  } catch (error) {
    return next(error);
  }
}

async function getOfficerHandler(req, res, next) {
  try {
    const officer = await adminOfficerService.getOfficerById(req.params.officerId);
    return res.status(200).json({
      success: true,
      data: { officer },
    });
  } catch (error) {
    return next(error);
  }
}

async function authorizeOfficerHandler(req, res, next) {
  try {
    const officer = await adminOfficerService.authorizeOfficerAccount(
      req.params.officerId,
      req.body
    );
    return res.status(200).json({
      success: true,
      data: { officer },
    });
  } catch (error) {
    return next(error);
  }
}

async function revokeOfficerHandler(req, res, next) {
  try {
    const officer = await adminOfficerService.revokeOfficerAccount(
      req.params.officerId,
      req.body
    );
    return res.status(200).json({
      success: true,
      data: { officer },
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  createOfficerHandler,
  listOfficersHandler,
  getOfficerHandler,
  authorizeOfficerHandler,
  revokeOfficerHandler,
};
