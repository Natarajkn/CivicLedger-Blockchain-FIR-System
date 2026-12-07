const { prisma } = require("../config/prisma");

async function createOfficerAccount({
  email,
  passwordHash,
  fullName,
  phone,
  badgeNumber,
  rank,
  stationName,
  stationCode,
  walletAddress,
  isChainAuthorized = false,
  authorizedTxHash = null,
}) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email,
        passwordHash,
        fullName,
        phone,
        role: "POLICE_OFFICER",
      },
    });

    const officerProfile = await tx.officerProfile.create({
      data: {
        userId: user.id,
        badgeNumber,
        rank,
        stationName,
        stationCode,
        walletAddress,
        isChainAuthorized,
        authorizedTxHash,
      },
    });

    return {
      ...user,
      officerProfile,
    };
  });
}

async function findOfficerByIdentifier(identifier) {
  return prisma.officerProfile.findFirst({
    where: {
      OR: [{ id: identifier }, { userId: identifier }],
    },
    include: {
      user: true,
    },
  });
}

async function findOfficerConflicts({ badgeNumber, walletAddress }) {
  return prisma.officerProfile.findFirst({
    where: {
      OR: [{ badgeNumber }, { walletAddress }],
    },
  });
}

async function findOfficerByTxHash(txHash) {
  return prisma.officerProfile.findFirst({
    where: {
      OR: [{ authorizedTxHash: txHash }, { revokedTxHash: txHash }],
    },
  });
}

async function listOfficers() {
  return prisma.officerProfile.findMany({
    include: {
      user: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });
}

async function updateOfficerAuthorization(
  officerProfileId,
  { isChainAuthorized, authorizedTxHash, revokedTxHash }
) {
  return prisma.officerProfile.update({
    where: { id: officerProfileId },
    data: {
      isChainAuthorized,
      authorizedTxHash,
      revokedTxHash,
    },
    include: {
      user: true,
    },
  });
}

module.exports = {
  createOfficerAccount,
  findOfficerByIdentifier,
  findOfficerConflicts,
  findOfficerByTxHash,
  listOfficers,
  updateOfficerAuthorization,
};
