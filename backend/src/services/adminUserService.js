const { prisma } = require("../config/prisma");
const AppError = require("../utils/AppError");
const {
  assertNonEmptyString,
  validateUuid,
  sanitizeUser,
} = require("../utils/validators");
const {
  findUserById,
  listUsers,
  updateUserActiveStatus,
} = require("../repositories/userRepository");

const VALID_ROLES = ["ADMIN", "POLICE_OFFICER", "CITIZEN"];

async function getAllUsers(query = {}) {
  const filters = {};

  if (query.role !== undefined && query.role !== "") {
    const role = String(query.role).trim().toUpperCase();
    if (!VALID_ROLES.includes(role)) {
      throw new AppError("Invalid user role filter.", 400, "VALIDATION_ERROR", {
        field: "role",
      });
    }
    filters.role = role;
  }

  if (query.isActive !== undefined && query.isActive !== "") {
    if (query.isActive === "true" || query.isActive === true) {
      filters.isActive = true;
    } else if (query.isActive === "false" || query.isActive === false) {
      filters.isActive = false;
    } else {
      throw new AppError("Invalid isActive filter.", 400, "VALIDATION_ERROR", {
        field: "isActive",
      });
    }
  }

  if (query.search !== undefined && query.search !== "") {
    filters.search = assertNonEmptyString(String(query.search), "search", {
      min: 1,
      max: 100,
    });
  }

  const users = await listUsers(filters);
  return users.map(sanitizeUser);
}

async function setUserActiveStatus(actingAdminId, targetUserId, payload = {}) {
  const userId = validateUuid(targetUserId, "userId");

  if (!payload || typeof payload.isActive !== "boolean") {
    throw new AppError("isActive boolean is required.", 400, "VALIDATION_ERROR", {
      field: "isActive",
    });
  }

  if (userId === actingAdminId && payload.isActive === false) {
    throw new AppError(
      "Administrators cannot deactivate their own account.",
      400,
      "CANNOT_DEACTIVATE_SELF"
    );
  }

  const existing = await findUserById(userId);
  if (!existing) {
    throw new AppError("User account not found.", 404, "USER_NOT_FOUND");
  }

  const updated = await updateUserActiveStatus(userId, payload.isActive);
  return sanitizeUser(updated);
}

async function getSystemStats() {
  const [
    userRoleGroups,
    activeUsersCount,
    totalOfficersCount,
    authorizedOfficersCount,
    complaintStatusGroups,
    firStatusGroups,
    firSyncGroups,
    closedFirsCount,
  ] = await Promise.all([
    prisma.user.groupBy({ by: ["role"], _count: { _all: true } }),
    prisma.user.count({ where: { isActive: true } }),
    prisma.officerProfile.count(),
    prisma.officerProfile.count({ where: { isChainAuthorized: true } }),
    prisma.complaint.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.fIR.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.fIR.groupBy({ by: ["chainSyncStatus"], _count: { _all: true } }),
    prisma.fIR.count({ where: { isClosed: true } }),
  ]);

  const usersByRole = {
    ADMIN: 0,
    POLICE_OFFICER: 0,
    CITIZEN: 0,
  };
  let totalUsers = 0;
  for (const row of userRoleGroups) {
    usersByRole[row.role] = row._count._all;
    totalUsers += row._count._all;
  }

  const complaintsByStatus = {
    SUBMITTED: 0,
    UNDER_REVIEW: 0,
    CONVERTED_TO_FIR: 0,
    REJECTED: 0,
  };
  let totalComplaints = 0;
  for (const row of complaintStatusGroups) {
    complaintsByStatus[row.status] = row._count._all;
    totalComplaints += row._count._all;
  }

  const firsByStatus = {
    REGISTERED: 0,
    UNDER_REVIEW: 0,
    INVESTIGATION_IN_PROGRESS: 0,
    EVIDENCE_COLLECTED: 0,
    CHARGESHEET_FILED: 0,
    CLOSED: 0,
  };
  let totalFirs = 0;
  for (const row of firStatusGroups) {
    firsByStatus[row.status] = row._count._all;
    totalFirs += row._count._all;
  }

  const firsBySync = {
    PENDING: 0,
    CONFIRMED: 0,
    FAILED: 0,
  };
  for (const row of firSyncGroups) {
    firsBySync[row.chainSyncStatus] = row._count._all;
  }

  return {
    users: {
      total: totalUsers,
      active: activeUsersCount,
      inactive: totalUsers - activeUsersCount,
      byRole: usersByRole,
    },
    officers: {
      total: totalOfficersCount,
      authorized: authorizedOfficersCount,
      unauthorized: totalOfficersCount - authorizedOfficersCount,
    },
    complaints: {
      total: totalComplaints,
      byStatus: complaintsByStatus,
    },
    firs: {
      total: totalFirs,
      active: totalFirs - closedFirsCount,
      closed: closedFirsCount,
      pendingChainSync: firsBySync.PENDING,
      confirmedChainSync: firsBySync.CONFIRMED,
      byStatus: firsByStatus,
    },
  };
}

module.exports = {
  getAllUsers,
  setUserActiveStatus,
  getSystemStats,
};
