const firService = require("../services/firService");
const { getMyFirs, getFirStatus } = require("./firTrackingController");

async function registerDirectFirHandler(req, res, next) {
  try {
    const result = await firService.registerDirectFir(req.user, req.body);
    return res.status(201).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

async function confirmFirRegistrationHandler(req, res, next) {
  try {
    const fir = await firService.confirmFirRegistration(
      req.user,
      req.params.firId,
      req.body
    );
    return res.status(200).json({
      success: true,
      data: { fir },
    });
  } catch (error) {
    return next(error);
  }
}

async function prepareStatusUpdateHandler(req, res, next) {
  try {
    const prepared = await firService.prepareStatusUpdate(
      req.user,
      req.params.firId,
      req.body
    );
    return res.status(200).json({
      success: true,
      data: prepared,
    });
  } catch (error) {
    return next(error);
  }
}

async function confirmStatusUpdateHandler(req, res, next) {
  try {
    const fir = await firService.confirmStatusUpdate(
      req.user,
      req.params.firId,
      req.body
    );
    return res.status(200).json({
      success: true,
      data: { fir },
    });
  } catch (error) {
    return next(error);
  }
}

async function prepareClosureHandler(req, res, next) {
  try {
    const prepared = await firService.prepareClosure(
      req.user,
      req.params.firId,
      req.body
    );
    return res.status(200).json({
      success: true,
      data: prepared,
    });
  } catch (error) {
    return next(error);
  }
}

async function confirmClosureHandler(req, res, next) {
  try {
    const fir = await firService.confirmClosure(
      req.user,
      req.params.firId,
      req.body
    );
    return res.status(200).json({
      success: true,
      data: { fir },
    });
  } catch (error) {
    return next(error);
  }
}

async function listFirsHandler(req, res, next) {
  try {
    const firs = await firService.listFirs(req.user, req.query);
    return res.status(200).json({
      success: true,
      data: { firs },
    });
  } catch (error) {
    return next(error);
  }
}

async function getFirDetailsHandler(req, res, next) {
  try {
    const fir = await firService.getFirDetails(req.user, req.params.firId);
    return res.status(200).json({
      success: true,
      data: { fir },
    });
  } catch (error) {
    return next(error);
  }
}

async function verifyFirIntegrityHandler(req, res, next) {
  try {
    const verification = await firService.verifyFirIntegrity(
      req.user,
      req.params.firId
    );
    return res.status(200).json({
      success: true,
      data: { verification },
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getMyFirs,
  getFirStatus,
  registerDirectFirHandler,
  confirmFirRegistrationHandler,
  prepareStatusUpdateHandler,
  confirmStatusUpdateHandler,
  prepareClosureHandler,
  confirmClosureHandler,
  listFirsHandler,
  getFirDetailsHandler,
  verifyFirIntegrityHandler,
};
