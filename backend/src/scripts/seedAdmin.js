const { connectDatabase, disconnectDatabase, prisma } = require("../config/prisma");
const { validateRequiredConfig } = require("../config/env");
const { hashPassword } = require("../utils/password");
const { assertNonEmptyString, validateEmail, validatePassword } = require("../utils/validators");

async function seedAdmin() {
  validateRequiredConfig();

  const email = validateEmail(process.env.ADMIN_EMAIL);
  const password = validatePassword(process.env.ADMIN_PASSWORD, { checkComplexity: true });
  const fullName = assertNonEmptyString(
    process.env.ADMIN_FULL_NAME || "System Administrator",
    "ADMIN_FULL_NAME",
    { min: 2, max: 120 }
  );

  await connectDatabase();

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`Admin account already exists for ${email} (id: ${existing.id}).`);
    return;
  }

  const passwordHash = await hashPassword(password);
  const admin = await prisma.user.create({
    data: {
      email,
      passwordHash,
      fullName,
      role: "ADMIN",
      isActive: true,
    },
  });

  console.log(`Seeded ADMIN account: ${admin.email} (id: ${admin.id})`);
}

seedAdmin()
  .catch((error) => {
    console.error("Failed to seed admin:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
