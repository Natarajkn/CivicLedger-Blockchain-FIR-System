const { prisma } = require("../config/prisma");
const AppError = require("../utils/AppError");
const { assertNonEmptyString } = require("../utils/validators");

/**
 * Returns tracking summaries for FIRs linked to the authenticated citizen.
 */
async function getMyFirs(req, res, next) {
  try {
    const firs = await prisma.fIR.findMany({
      where: { createdByUserId: req.user.id },
      select: {
        id: true,
        firId: true,
        incidentTitle: true,
        incidentCategory: true,
        stationCode: true,
        status: true,
        currentDataHash: true,
        chainSyncStatus: true,
        isClosed: true,
        registeredAt: true,
        closedAt: true,
        updatedAt: true,
      },
      orderBy: { registeredAt: "desc" },
    });

    return res.status(200).json({
      success: true,
      data: { firs },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Returns FIR status tracking metadata with role & ownership enforcement.
 */
async function getFirStatus(req, res, next) {
  try {
    const firId = assertNonEmptyString(req.params.firId, "firId", {
      min: 1,
      max: 100,
    });

    if (
      req.user.role === "POLICE_OFFICER" &&
      (!req.user.officerProfile || !req.user.officerProfile.isChainAuthorized)
    ) {
      throw new AppError(
        "Police officer account is not authorized or has been revoked.",
        403,
        "OFFICER_NOT_AUTHORIZED"
      );
    }

    const fir = await prisma.fIR.findUnique({
      where: { firId },
      select: {
        id: true,
        firId: true,
        createdByUserId: true,
        incidentTitle: true,
        incidentCategory: true,
        stationCode: true,
        status: true,
        currentDataHash: true,
        chainSyncStatus: true,
        isClosed: true,
        registeredAt: true,
        closedAt: true,
        updatedAt: true,
      },
    });

    if (!fir) {
      throw new AppError("FIR record not found.", 404, "FIR_NOT_FOUND");
    }

    if (req.user.role === "CITIZEN" && fir.createdByUserId !== req.user.id) {
      throw new AppError(
        "Citizens may only track their own FIR records.",
        403,
        "FORBIDDEN"
      );
    }

    const { createdByUserId: _ownerId, ...trackingView } = fir;
    return res.status(200).json({
      success: true,
      data: { fir: trackingView },
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getMyFirs,
  getFirStatus,
};
