const { prisma } = require("../config/prisma");
const AppError = require("../utils/AppError");

const FIR_DETAIL_INCLUDE = {
  registeringOfficer: {
    select: {
      id: true,
      badgeNumber: true,
      rank: true,
      stationName: true,
      stationCode: true,
      walletAddress: true,
    },
  },
  complaint: {
    select: {
      id: true,
      complaintNumber: true,
      status: true,
    },
  },
  investigationRecords: {
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: {
      officer: {
        select: {
          id: true,
          badgeNumber: true,
          rank: true,
          stationCode: true,
          walletAddress: true,
        },
      },
    },
  },
};

const CITIZEN_FIR_SELECT = {
  id: true,
  firId: true,
  complainantName: true,
  complainantPhone: true,
  complainantEmail: true,
  complainantAddress: true,
  incidentTitle: true,
  incidentDescription: true,
  incidentCategory: true,
  incidentLocation: true,
  incidentDate: true,
  stationCode: true,
  status: true,
  currentDataHash: true,
  registerTxHash: true,
  closeTxHash: true,
  chainSyncStatus: true,
  isClosed: true,
  registeredAt: true,
  closedAt: true,
  updatedAt: true,
  complaintId: true,
  createdByUserId: true,
  registeringOfficerId: true,
  registeringOfficer: FIR_DETAIL_INCLUDE.registeringOfficer,
  complaint: FIR_DETAIL_INCLUDE.complaint,
  investigationRecords: FIR_DETAIL_INCLUDE.investigationRecords,
};

async function createFirWithInitialRecord({ firData, initialRecordData, complaintId }) {
  return prisma.$transaction(async (tx) => {
    if (complaintId) {
      const updated = await tx.complaint.updateMany({
        where: {
          id: complaintId,
          status: { in: ["SUBMITTED", "UNDER_REVIEW"] },
        },
        data: {
          status: "CONVERTED_TO_FIR",
        },
      });
      if (updated.count === 0) {
        throw new AppError(
          "Complaint is no longer eligible for FIR conversion.",
          409,
          "COMPLAINT_NOT_ELIGIBLE"
        );
      }
    }

    const fir = await tx.fIR.create({
      data: firData,
    });

    await tx.investigationRecord.create({
      data: {
        ...initialRecordData,
        firRecordId: fir.id,
      },
    });

    return tx.fIR.findUnique({
      where: { id: fir.id },
      include: FIR_DETAIL_INCLUDE,
    });
  });
}

async function findFirByFirId(firId) {
  return prisma.fIR.findUnique({
    where: { firId },
    include: FIR_DETAIL_INCLUDE,
  });
}

async function findCitizenFirByFirId(firId) {
  return prisma.fIR.findUnique({
    where: { firId },
    select: CITIZEN_FIR_SELECT,
  });
}

async function listFirs({ status, stationCode, createdByUserId } = {}) {
  const where = {};
  if (status) where.status = status;
  if (stationCode) where.stationCode = stationCode;
  if (createdByUserId) where.createdByUserId = createdByUserId;

  return prisma.fIR.findMany({
    where,
    include: {
      registeringOfficer: {
        select: {
          id: true,
          badgeNumber: true,
          rank: true,
          stationCode: true,
          walletAddress: true,
        },
      },
    },
    orderBy: { registeredAt: "desc" },
  });
}

async function confirmFirRegistration(firRecordId, initialRecordId, { registerTxHash, blockNumber }) {
  return prisma.$transaction(async (tx) => {
    await tx.fIR.update({
      where: { id: firRecordId },
      data: {
        registerTxHash,
        chainSyncStatus: "CONFIRMED",
      },
    });

    if (initialRecordId) {
      await tx.investigationRecord.update({
        where: { id: initialRecordId },
        data: {
          txHash: registerTxHash,
          blockNumber,
        },
      });
    }

    return tx.fIR.findUnique({
      where: { id: firRecordId },
      include: FIR_DETAIL_INCLUDE,
    });
  });
}

async function applyFirStatusUpdate({
  firRecordId,
  newStatus,
  currentDataHash,
  investigationData,
}) {
  return prisma.$transaction(async (tx) => {
    await tx.fIR.update({
      where: { id: firRecordId },
      data: {
        status: newStatus,
        currentDataHash,
      },
    });

    await tx.investigationRecord.create({
      data: {
        ...investigationData,
        firRecordId,
      },
    });

    return tx.fIR.findUnique({
      where: { id: firRecordId },
      include: FIR_DETAIL_INCLUDE,
    });
  });
}

async function applyFirClosure({
  firRecordId,
  finalDataHash,
  closeTxHash,
  closedAt,
  investigationData,
}) {
  return prisma.$transaction(async (tx) => {
    await tx.fIR.update({
      where: { id: firRecordId },
      data: {
        status: "CLOSED",
        isClosed: true,
        currentDataHash: finalDataHash,
        closeTxHash,
        closedAt,
      },
    });

    await tx.investigationRecord.create({
      data: {
        ...investigationData,
        firRecordId,
      },
    });

    return tx.fIR.findUnique({
      where: { id: firRecordId },
      include: FIR_DETAIL_INCLUDE,
    });
  });
}

module.exports = {
  createFirWithInitialRecord,
  findFirByFirId,
  findCitizenFirByFirId,
  listFirs,
  confirmFirRegistration,
  applyFirStatusUpdate,
  applyFirClosure,
};
