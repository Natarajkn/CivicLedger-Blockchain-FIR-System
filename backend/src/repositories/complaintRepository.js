const { prisma } = require("../config/prisma");

const COMPLAINT_FIR_SUMMARY_INCLUDE = {
  fir: {
    select: {
      id: true,
      firId: true,
      status: true,
      isClosed: true,
      currentDataHash: true,
      chainSyncStatus: true,
    },
  },
};

const CITIZEN_COMPLAINT_SELECT = {
  id: true,
  complaintNumber: true,
  citizenUserId: true,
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
  rejectionReason: true,
  createdAt: true,
  updatedAt: true,
  fir: COMPLAINT_FIR_SUMMARY_INCLUDE.fir,
};

async function createComplaint(data) {
  return prisma.complaint.create({
    data,
    select: CITIZEN_COMPLAINT_SELECT,
  });
}

async function findComplaintById(id) {
  return prisma.complaint.findUnique({
    where: { id },
    include: COMPLAINT_FIR_SUMMARY_INCLUDE,
  });
}

async function findCitizenComplaintById(id) {
  return prisma.complaint.findUnique({
    where: { id },
    select: CITIZEN_COMPLAINT_SELECT,
  });
}

async function findComplaintsByCitizen(citizenUserId) {
  return prisma.complaint.findMany({
    where: { citizenUserId },
    select: CITIZEN_COMPLAINT_SELECT,
    orderBy: { createdAt: "desc" },
  });
}

async function listComplaints({ status, stationCode } = {}) {
  const where = {};
  if (status) where.status = status;
  if (stationCode) where.stationCode = stationCode;

  return prisma.complaint.findMany({
    where,
    include: {
      fir: {
        select: {
          id: true,
          firId: true,
          status: true,
          isClosed: true,
          chainSyncStatus: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

async function updateComplaintStatus(id, { status, rejectionReason }) {
  return prisma.complaint.update({
    where: { id },
    data: {
      status,
      rejectionReason,
    },
  });
}

module.exports = {
  createComplaint,
  findComplaintById,
  findCitizenComplaintById,
  findComplaintsByCitizen,
  listComplaints,
  updateComplaintStatus,
};
