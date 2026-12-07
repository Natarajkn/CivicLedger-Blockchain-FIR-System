const express = require("express");
const request = require("supertest");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { ethers } = require("ethers");
const app = require("../src/app");
const { config } = require("../src/config/env");
const { getReadOnlyBlockchain } = require("../src/config/blockchain");
const { prisma, disconnectDatabase } = require("../src/config/prisma");
const {
  authenticate,
  authorizeRoles,
  requireAuthorizedOfficer,
} = require("../src/middleware/authMiddleware");
const { errorHandler } = require("../src/middleware/errorHandler");
const { hashPassword } = require("../src/utils/password");

const HARDHAT_DEV_MNEMONIC =
  "test test test test test test test test test test test junk";

describe("Authentication, JWT & Role-Based Authorization", () => {
  const TEST_RUN_TAG = `test_${Date.now()}`;
  const adminEmail = `${TEST_RUN_TAG}_admin@test-fir.local`;
  const citizenEmail = `${TEST_RUN_TAG}_citizen@test-fir.local`;
  const citizen2Email = `${TEST_RUN_TAG}_citizen2@test-fir.local`;
  const officerEmail = `${TEST_RUN_TAG}_officer@test-fir.local`;
  const inactiveEmail = `${TEST_RUN_TAG}_inactive@test-fir.local`;
  const testBadge = `BADGE-${Date.now()}`;
  const officerWallet = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
  const testFirId = `TEST-FIR-${Date.now()}-1`;
  const otherFirId = `TEST-FIR-${Date.now()}-2`;

  let adminUser;
  let adminToken;
  let provider;
  let snapshotId;
  let adminContract;

  async function cleanupTestData() {
    await prisma.investigationRecord.deleteMany({
      where: {
        fir: { firId: { in: [testFirId, otherFirId] } },
      },
    });
    await prisma.fIR.deleteMany({
      where: { firId: { in: [testFirId, otherFirId] } },
    });
    await prisma.officerProfile.deleteMany({
      where: {
        OR: [
          { badgeNumber: testBadge },
          { walletAddress: officerWallet },
          { user: { email: { endsWith: "@test-fir.local" } } },
        ],
      },
    });
    await prisma.user.deleteMany({
      where: {
        email: {
          in: [adminEmail, citizenEmail, citizen2Email, officerEmail, inactiveEmail],
        },
      },
    });
  }

  beforeAll(async () => {
    await cleanupTestData();

    const adminPasswordHash = await hashPassword("AdminPass123!");
    adminUser = await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash: adminPasswordHash,
        fullName: "Test Admin",
        role: "ADMIN",
        isActive: true,
      },
    });

    const loginRes = await request(app).post("/api/auth/login").send({
      email: adminEmail,
      password: "AdminPass123!",
    });
    adminToken = loginRes.body.data.token;

    const bc = getReadOnlyBlockchain();
    provider = new ethers.JsonRpcProvider(config.rpcUrl, config.chainId, {
      staticNetwork: true,
      cacheTimeout: -1,
    });
    const code = await provider.getCode(bc.contractAddress);
    if (code === "0x") {
      throw new Error(
        `FIRManagement contract not deployed at ${bc.contractAddress} on local RPC.`
      );
    }
    snapshotId = await provider.send("evm_snapshot", []);
    const rootNode = ethers.HDNodeWallet.fromPhrase(
      HARDHAT_DEV_MNEMONIC,
      undefined,
      "m/44'/60'/0'/0"
    );
    const chainAdminSigner = new ethers.NonceManager(
      rootNode.deriveChild(0).connect(provider)
    );
    adminContract = new ethers.Contract(bc.contractAddress, bc.abi, chainAdminSigner);
  });

  afterAll(async () => {
    await cleanupTestData();
    if (provider && snapshotId) {
      await provider.send("evm_revert", [snapshotId]).catch(() => {});
    }
    if (provider) {
      provider.destroy();
    }
    await disconnectDatabase();
  });

  describe("User Registration & Password Hashing", () => {
    it("registers a CITIZEN user, hashes password with bcrypt, and returns a JWT", async () => {
      const plainPassword = "CitizenPass123!";
      const res = await request(app).post("/api/auth/register").send({
        email: citizenEmail,
        password: plainPassword,
        fullName: "Asha Verma",
        phone: "+919876543210",
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.token).toEqual(expect.any(String));
      expect(res.body.data.user).toEqual(
        expect.objectContaining({
          email: citizenEmail,
          fullName: "Asha Verma",
          role: "CITIZEN",
          isActive: true,
        })
      );
      expect(res.body.data.user.passwordHash).toBeUndefined();

      const stored = await prisma.user.findUnique({ where: { email: citizenEmail } });
      expect(stored).not.toBeNull();
      expect(stored.passwordHash).not.toBe(plainPassword);
      expect(await bcrypt.compare(plainPassword, stored.passwordHash)).toBe(true);
    });

    it("rejects duplicate email registration", async () => {
      const res = await request(app).post("/api/auth/register").send({
        email: citizenEmail,
        password: "CitizenPass123!",
        fullName: "Duplicate Citizen",
      });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe("EMAIL_IN_USE");
    });

    it("rejects privilege escalation and invalid registration inputs", async () => {
      const adminAttempt = await request(app).post("/api/auth/register").send({
        email: citizen2Email,
        password: "CitizenPass123!",
        fullName: "Fake Admin",
        role: "ADMIN",
      });
      expect(adminAttempt.status).toBe(403);
      expect(adminAttempt.body.error.code).toBe("ROLE_ASSIGNMENT_FORBIDDEN");

      const weakPassword = await request(app).post("/api/auth/register").send({
        email: citizen2Email,
        password: "short",
        fullName: "Weak Pass",
      });
      expect(weakPassword.status).toBe(400);
      expect(weakPassword.body.error.code).toBe("VALIDATION_ERROR");

      const badEmail = await request(app).post("/api/auth/register").send({
        email: "not-an-email",
        password: "CitizenPass123!",
        fullName: "Bad Email",
      });
      expect(badEmail.status).toBe(400);
    });
  });

  describe("Login & JWT Verification", () => {
    it("authenticates valid credentials and rejects wrong password or disabled accounts", async () => {
      const validLogin = await request(app).post("/api/auth/login").send({
        email: citizenEmail,
        password: "CitizenPass123!",
      });
      expect(validLogin.status).toBe(200);
      expect(validLogin.body.data.token).toEqual(expect.any(String));
      expect(validLogin.body.data.user.passwordHash).toBeUndefined();

      const badPass = await request(app).post("/api/auth/login").send({
        email: citizenEmail,
        password: "WrongPassword99!",
      });
      expect(badPass.status).toBe(401);
      expect(badPass.body.error.code).toBe("INVALID_CREDENTIALS");

      await prisma.user.create({
        data: {
          email: inactiveEmail,
          passwordHash: await hashPassword("Inactive123!"),
          fullName: "Disabled User",
          role: "CITIZEN",
          isActive: false,
        },
      });

      const disabledLogin = await request(app).post("/api/auth/login").send({
        email: inactiveEmail,
        password: "Inactive123!",
      });
      expect(disabledLogin.status).toBe(403);
      expect(disabledLogin.body.error.code).toBe("ACCOUNT_DISABLED");
    });

    it("protects private routes and rejects missing, tampered, or expired JWTs", async () => {
      const noAuth = await request(app).get("/api/auth/me");
      expect(noAuth.status).toBe(401);

      const badToken = await request(app)
        .get("/api/auth/me")
        .set("Authorization", "Bearer invalid.jwt.token");
      expect(badToken.status).toBe(401);
      expect(badToken.body.error.code).toBe("INVALID_TOKEN");

      const expiredToken = jwt.sign(
        { sub: adminUser.id, email: adminEmail, role: "ADMIN" },
        config.jwtSecret,
        { expiresIn: -10, issuer: "fir-management-api" }
      );
      const expiredRes = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${expiredToken}`);
      expect(expiredRes.status).toBe(401);
      expect(expiredRes.body.error.code).toBe("TOKEN_EXPIRED");

      const validRes = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${adminToken}`);
      expect(validRes.status).toBe(200);
      expect(validRes.body.data.user.email).toBe(adminEmail);
      expect(validRes.body.data.user.role).toBe("ADMIN");
      expect(validRes.body.data.user.passwordHash).toBeUndefined();
    });
  });

  describe("Role Permissions & Admin Officer Authorization", () => {
    let citizenToken;
    let officerProfileId;
    let officerToken;

    beforeAll(async () => {
      const citizen2Res = await request(app).post("/api/auth/register").send({
        email: citizen2Email,
        password: "CitizenPass123!",
        fullName: "Ravi Kumar",
      });
      citizenToken = citizen2Res.body.data.token;
    });

    it("blocks non-admin roles from admin officer management routes", async () => {
      const res = await request(app)
        .get("/api/admin/officers")
        .set("Authorization", `Bearer ${citizenToken}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    });

    it("allows ADMIN to create a POLICE_OFFICER without storing private keys", async () => {
      const privateKeyRejected = await request(app)
        .post("/api/admin/officers")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          email: officerEmail,
          password: "OfficerPass123!",
          fullName: "Inspector Meera",
          badgeNumber: testBadge,
          rank: "Inspector",
          stationName: "Central Station",
          stationCode: "STN-101",
          walletAddress: officerWallet,
          privateKey: "0x0123",
        });
      expect(privateKeyRejected.status).toBe(400);
      expect(privateKeyRejected.body.error.code).toBe("PRIVATE_KEY_REJECTED");

      const invalidWallet = await request(app)
        .post("/api/admin/officers")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          email: officerEmail,
          password: "OfficerPass123!",
          fullName: "Inspector Meera",
          badgeNumber: testBadge,
          rank: "Inspector",
          stationName: "Central Station",
          stationCode: "STN-101",
          walletAddress: "not-an-address",
        });
      expect(invalidWallet.status).toBe(400);

      const createRes = await request(app)
        .post("/api/admin/officers")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          email: officerEmail,
          password: "OfficerPass123!",
          fullName: "Inspector Meera",
          badgeNumber: testBadge,
          rank: "Inspector",
          stationName: "Central Station",
          stationCode: "STN-101",
          walletAddress: officerWallet.toLowerCase(),
        });

      expect(createRes.status).toBe(201);
      expect(createRes.body.data.officer.role).toBe("POLICE_OFFICER");
      expect(createRes.body.data.officer.passwordHash).toBeUndefined();
      expect(createRes.body.data.officer.officerProfile.walletAddress).toBe(officerWallet);
      expect(createRes.body.data.officer.officerProfile.isChainAuthorized).toBe(false);

      officerProfileId = createRes.body.data.officer.officerProfile.id;

      const officerLogin = await request(app).post("/api/auth/login").send({
        email: officerEmail,
        password: "OfficerPass123!",
      });
      officerToken = officerLogin.body.data.token;
    });

    it("enforces authorized police officer permission on FIR mutation guard and supports authorize/revoke", async () => {
      // Mount a minimal Express test router to verify requireAuthorizedOfficer RBAC guard directly
      const testRouterApp = express();
      testRouterApp.post(
        "/test-fir-write",
        authenticate,
        authorizeRoles("POLICE_OFFICER"),
        requireAuthorizedOfficer,
        (req, res) => {
          res.status(200).json({ ok: true, officerId: req.user.officerProfile.id });
        }
      );
      testRouterApp.use(errorHandler);

      // 1. Unauthorized officer (not yet authorized by admin) is blocked
      const unauthOfficerRes = await request(testRouterApp)
        .post("/test-fir-write")
        .set("Authorization", `Bearer ${officerToken}`);
      expect(unauthOfficerRes.status).toBe(403);
      expect(unauthOfficerRes.body.error.code).toBe("OFFICER_NOT_AUTHORIZED");

      // 2. Citizen and Admin are blocked from officer-only FIR write guard
      const citizenRes = await request(testRouterApp)
        .post("/test-fir-write")
        .set("Authorization", `Bearer ${citizenToken}`);
      expect(citizenRes.status).toBe(403);

      const adminRes = await request(testRouterApp)
        .post("/test-fir-write")
        .set("Authorization", `Bearer ${adminToken}`);
      expect(adminRes.status).toBe(403);

      // 3. Admin authorizes officer on-chain and confirms via Admin API
      const authTx = await adminContract.authorizeOfficer(officerWallet);
      const authReceipt = await authTx.wait();
      const authRes = await request(app)
        .patch(`/api/admin/officers/${officerProfileId}/authorize`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          authorizedTxHash: authReceipt.hash,
        });
      expect(authRes.status).toBe(200);
      expect(authRes.body.data.officer.isChainAuthorized).toBe(true);

      // 4. Authorized officer passes guard
      const allowedOfficerRes = await request(testRouterApp)
        .post("/test-fir-write")
        .set("Authorization", `Bearer ${officerToken}`);
      expect(allowedOfficerRes.status).toBe(200);
      expect(allowedOfficerRes.body.ok).toBe(true);

      // 5. Admin revokes officer on-chain and confirms via Admin API
      const revokeTx = await adminContract.revokeOfficer(officerWallet);
      const revokeReceipt = await revokeTx.wait();
      const revokeRes = await request(app)
        .patch(`/api/admin/officers/${officerProfileId}/revoke`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          revokedTxHash: revokeReceipt.hash,
        });
      expect(revokeRes.status).toBe(200);
      expect(revokeRes.body.data.officer.isChainAuthorized).toBe(false);

      // 6. Revoked officer is blocked again immediately
      const revokedOfficerRes = await request(testRouterApp)
        .post("/test-fir-write")
        .set("Authorization", `Bearer ${officerToken}`);
      expect(revokedOfficerRes.status).toBe(403);
      expect(revokedOfficerRes.body.error.code).toBe("OFFICER_NOT_AUTHORIZED");
    });

    it("allows citizens to track only their own FIR status and restricts cross-citizen access", async () => {
      const citizen1 = await prisma.user.findUnique({ where: { email: citizenEmail } });
      const citizen2 = await prisma.user.findUnique({ where: { email: citizen2Email } });

      await prisma.fIR.createMany({
        data: [
          {
            firId: testFirId,
            complainantName: "Asha Verma",
            complainantPhone: "+919876543210",
            complainantAddress: "12 MG Road",
            incidentTitle: "Online Payment Fraud",
            incidentDescription: "Unauthorized UPI transfer",
            incidentCategory: "CYBER_FRAUD",
            incidentLocation: "Bengaluru",
            incidentDate: new Date("2026-12-01T10:00:00Z"),
            stationCode: "STN-101",
            status: "UNDER_REVIEW",
            currentDataHash:
              "0x1111111111111111111111111111111111111111111111111111111111111111",
            createdByUserId: citizen1.id,
            registeringOfficerId: officerProfileId,
          },
          {
            firId: otherFirId,
            complainantName: "Ravi Kumar",
            complainantPhone: "+919876500000",
            complainantAddress: "44 Park Street",
            incidentTitle: "Vehicle Theft",
            incidentDescription: "Two-wheeler stolen outside metro",
            incidentCategory: "THEFT",
            incidentLocation: "Bengaluru",
            incidentDate: new Date("2026-12-02T14:00:00Z"),
            stationCode: "STN-101",
            status: "REGISTERED",
            currentDataHash:
              "0x2222222222222222222222222222222222222222222222222222222222222222",
            createdByUserId: citizen2.id,
            registeringOfficerId: officerProfileId,
          },
        ],
      });

      const myFirsRes = await request(app)
        .get("/api/firs/my")
        .set("Authorization", `Bearer ${citizenToken}`);
      expect(myFirsRes.status).toBe(200);
      expect(myFirsRes.body.data.firs).toHaveLength(1);
      expect(myFirsRes.body.data.firs[0].firId).toBe(otherFirId);

      // Citizen 2 cannot view Citizen 1's FIR status
      const forbiddenStatus = await request(app)
        .get(`/api/firs/${testFirId}/status`)
        .set("Authorization", `Bearer ${citizenToken}`);
      expect(forbiddenStatus.status).toBe(403);

      // Citizen 2 can view their own FIR status
      const ownStatus = await request(app)
        .get(`/api/firs/${otherFirId}/status`)
        .set("Authorization", `Bearer ${citizenToken}`);
      expect(ownStatus.status).toBe(200);
      expect(ownStatus.body.data.fir.firId).toBe(otherFirId);
      expect(ownStatus.body.data.fir.status).toBe("REGISTERED");

      // Officer cannot access /api/firs/my (CITIZEN-only)
      const officerMyRes = await request(app)
        .get("/api/firs/my")
        .set("Authorization", `Bearer ${officerToken}`);
      expect(officerMyRes.status).toBe(403);
    });
  });
});
