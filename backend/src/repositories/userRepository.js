const { prisma } = require("../config/prisma");

async function findUserByEmail(email) {
  return prisma.user.findUnique({
    where: { email },
    include: {
      officerProfile: true,
    },
  });
}

async function findUserById(id) {
  return prisma.user.findUnique({
    where: { id },
    include: {
      officerProfile: true,
    },
  });
}

async function createCitizenUser({ email, passwordHash, fullName, phone }) {
  return prisma.user.create({
    data: {
      email,
      passwordHash,
      fullName,
      phone,
      role: "CITIZEN",
    },
    include: {
      officerProfile: true,
    },
  });
}

async function listUsers({ role, isActive, search } = {}) {
  const where = {};
  if (role) where.role = role;
  if (isActive !== undefined) where.isActive = isActive;
  if (search) {
    where.OR = [
      { email: { contains: search, mode: "insensitive" } },
      { fullName: { contains: search, mode: "insensitive" } },
    ];
  }

  return prisma.user.findMany({
    where,
    include: {
      officerProfile: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

async function updateUserActiveStatus(id, isActive) {
  return prisma.user.update({
    where: { id },
    data: { isActive },
    include: {
      officerProfile: true,
    },
  });
}

module.exports = {
  findUserByEmail,
  findUserById,
  createCitizenUser,
  listUsers,
  updateUserActiveStatus,
};
