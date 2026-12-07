const fs = require("fs");
const request = require("supertest");
const { ethers } = require("ethers");
const app = require("../src/app");
const { config } = require("../src/config/env");
const { getReadOnlyBlockchain } = require("../src/config/blockchain");
const { prisma, disconnectDatabase } = require("../src/config/prisma");
const { hashPassword } = require("../src/utils/password");

const HARDHAT_DEV_MNEMONIC =
  "test test test test test test test test test test test junk";

describe("Admin User Management & System Statistics", () => {
  const RUN_ID = Date.now();
  const adminEmail = `adm_only_${RUN_ID}@test-fir.local`;
  const citizenEmail = `adm_citizen_${RUN_ID}@test-fir.local`;
  const officerEmail = `adm_officer_${RUN_ID}@test-fir.local`;
  const officer2Email = `adm_officer2_${RUN_ID}@test-fir.local`;
  const officerBadge = `ADM-BADGE-${RUN_ID}`;
  const officer2Badge = `ADM-BADGE2-${RUN_ID}`;
  const officerWallet = "0x976EA74026E726554dB657fA54763abd0C3a0aa9";
  const officer2Wallet = "0x14dC79964da2C08b23698B3D3cc7Ca32193d9955";

  let adminId;
  let adminToken;
  let citizenId;
  let citizenToken;
  let officerToken;
  let officer1ProfileId;
  let officer2ProfileId;
  let provider;
  let snapshotId;
  let contractAddress;
  let abi;
  let chainAdminSigner;
  let outsiderSigner;

  async function cleanup() {
    await prisma.officerProfile.deleteMany({
      where: {
        OR: [
          { badgeNumber: { in: [officerBadge, officer2Badge] } },
          { walletAddress: { in: [officerWallet, officer2Wallet] } },
        ],
      },
    });
    await prisma.user.deleteMany({
      where: {
        email: { in: [adminEmail, citizenEmail, officerEmail, officer2Email] },
      },
    });
  }

  beforeAll(async () => {
    await cleanup();

    const admin = await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash: await hashPassword("AdminPass123!"),
        fullName: "System Admin",
        role: "ADMIN",
        isActive: true,
      },
    });
    adminId = admin.id;

    const adminLogin = await request(app).post("/api/auth/login").send({
      email: adminEmail,
      password: "AdminPass123!",
    });
    adminToken = adminLogin.body.data.token;

    const cRes = await request(app).post("/api/auth/register").send({
      email: citizenEmail,
      password: "CitizenPass123!",
      fullName: "Admin Test Citizen",
    });
    citizenId = cRes.body.data.user.id;
    citizenToken = cRes.body.data.token;

    const officer1Create = await request(app)
      .post("/api/admin/officers")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        email: officerEmail,
        password: "OfficerPass123!",
        fullName: "Admin Test Officer",
        badgeNumber: officerBadge,
        rank: "Inspector",
        stationName: "North PS",
        stationCode: "STN-N01",
        walletAddress: officerWallet,
      });
    officer1ProfileId = officer1Create.body.data.officer.officerProfile.id;

    const officer2Create = await request(app)
      .post("/api/admin/officers")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        email: officer2Email,
        password: "OfficerPass123!",
        fullName: "Second Test Officer",
        badgeNumber: officer2Badge,
        rank: "Sub-Inspector",
        stationName: "North PS",
        stationCode: "STN-N01",
        walletAddress: officer2Wallet,
      });
    officer2ProfileId = officer2Create.body.data.officer.officerProfile.id;

    const officerLogin = await request(app).post("/api/auth/login").send({
      email: officerEmail,
      password: "OfficerPass123!",
    });
    officerToken = officerLogin.body.data.token;

    const bc = getReadOnlyBlockchain();
    contractAddress = bc.contractAddress;
    abi = bc.abi;
    provider = new ethers.JsonRpcProvider(config.rpcUrl, config.chainId, {
      staticNetwork: true,
      cacheTimeout: -1,
    });
    const code = await provider.getCode(contractAddress);
    if (code === "0x") {
      throw new Error(
        `FIRManagement contract not deployed at ${contractAddress} on local RPC.`
      );
    }
    snapshotId = await provider.send("evm_snapshot", []);

    const rootNode = ethers.HDNodeWallet.fromPhrase(
      HARDHAT_DEV_MNEMONIC,
      undefined,
      "m/44'/60'/0'/0"
    );
    chainAdminSigner = new ethers.NonceManager(
      rootNode.deriveChild(0).connect(provider)
    );
    outsiderSigner = new ethers.NonceManager(
      rootNode.deriveChild(5).connect(provider)
    );
  });

  afterAll(async () => {
    await cleanup();
    if (provider && snapshotId) {
      await provider.send("evm_revert", [snapshotId]).catch(() => {});
    }
    if (provider) {
      provider.destroy();
    }
    await disconnectDatabase();
  });

  it("blocks unauthenticated and non-admin roles from /api/admin/users, status updates, and /api/admin/stats", async () => {
    const unauthUsers = await request(app).get("/api/admin/users");
    expect(unauthUsers.status).toBe(401);

    const unauthStatus = await request(app)
      .patch(`/api/admin/users/${citizenId}/status`)
      .send({ isActive: false });
    expect(unauthStatus.status).toBe(401);

    const unauthStats = await request(app).get("/api/admin/stats");
    expect(unauthStats.status).toBe(401);

    const usersRes = await request(app)
      .get("/api/admin/users")
      .set("Authorization", `Bearer ${citizenToken}`);
    expect(usersRes.status).toBe(403);

    const officerUsersRes = await request(app)
      .get("/api/admin/users")
      .set("Authorization", `Bearer ${officerToken}`);
    expect(officerUsersRes.status).toBe(403);

    const statsRes = await request(app)
      .get("/api/admin/stats")
      .set("Authorization", `Bearer ${citizenToken}`);
    expect(statsRes.status).toBe(403);

    const officerStatsRes = await request(app)
      .get("/api/admin/stats")
      .set("Authorization", `Bearer ${officerToken}`);
    expect(officerStatsRes.status).toBe(403);

    const citizenStatusPatch = await request(app)
      .patch(`/api/admin/users/${citizenId}/status`)
      .set("Authorization", `Bearer ${citizenToken}`)
      .send({ isActive: false });
    expect(citizenStatusPatch.status).toBe(403);
  });

  it("validates query filters, UUIDs, request bodies, and missing users on Admin endpoints", async () => {
    const badRole = await request(app)
      .get("/api/admin/users?role=SUPERUSER")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(badRole.status).toBe(400);
    expect(badRole.body.error.code).toBe("VALIDATION_ERROR");

    const badActiveFilter = await request(app)
      .get("/api/admin/users?isActive=maybe")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(badActiveFilter.status).toBe(400);
    expect(badActiveFilter.body.error.code).toBe("VALIDATION_ERROR");

    const badUuid = await request(app)
      .patch("/api/admin/users/not-a-uuid/status")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(badUuid.status).toBe(400);
    expect(badUuid.body.error.code).toBe("VALIDATION_ERROR");

    const nonBooleanBody = await request(app)
      .patch(`/api/admin/users/${citizenId}/status`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isActive: "false" });
    expect(nonBooleanBody.status).toBe(400);
    expect(nonBooleanBody.body.error.code).toBe("VALIDATION_ERROR");

    const missingUser = await request(app)
      .patch("/api/admin/users/00000000-0000-4000-8000-000000000000/status")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(missingUser.status).toBe(404);
    expect(missingUser.body.error.code).toBe("USER_NOT_FOUND");
  });

  it("lists sanitized users with role/search filters and updates user active status", async () => {
    const listRes = await request(app)
      .get(`/api/admin/users?role=CITIZEN&search=${encodeURIComponent(citizenEmail)}`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.users).toHaveLength(1);
    expect(listRes.body.data.users[0].email).toBe(citizenEmail);
    expect(listRes.body.data.users[0].passwordHash).toBeUndefined();

    // Admin cannot deactivate self
    const selfDeactivate = await request(app)
      .patch(`/api/admin/users/${adminId}/status`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(selfDeactivate.status).toBe(400);
    expect(selfDeactivate.body.error.code).toBe("CANNOT_DEACTIVATE_SELF");

    // Admin deactivates citizen
    const deactivateRes = await request(app)
      .patch(`/api/admin/users/${citizenId}/status`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.user.isActive).toBe(false);

    // Deactivated citizen cannot access private routes
    const blockedMe = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${citizenToken}`);
    expect(blockedMe.status).toBe(403);

    // Reactivate citizen
    const reactivateRes = await request(app)
      .patch(`/api/admin/users/${citizenId}/status`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isActive: true });
    expect(reactivateRes.status).toBe(200);
    expect(reactivateRes.body.data.user.isActive).toBe(true);
  });

  it("returns real PostgreSQL aggregate system statistics", async () => {
    const res = await request(app)
      .get("/api/admin/stats")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const { stats } = res.body.data;
    expect(stats.users.total).toBeGreaterThanOrEqual(2);
    expect(stats.users.byRole).toEqual(
      expect.objectContaining({
        ADMIN: expect.any(Number),
        POLICE_OFFICER: expect.any(Number),
        CITIZEN: expect.any(Number),
      })
    );
    expect(stats.officers).toEqual(
      expect.objectContaining({
        total: expect.any(Number),
        authorized: expect.any(Number),
        unauthorized: expect.any(Number),
      })
    );
    expect(stats.complaints.byStatus).toEqual(
      expect.objectContaining({
        SUBMITTED: expect.any(Number),
        UNDER_REVIEW: expect.any(Number),
        CONVERTED_TO_FIR: expect.any(Number),
        REJECTED: expect.any(Number),
      })
    );
    expect(stats.firs.byStatus).toEqual(
      expect.objectContaining({
        REGISTERED: expect.any(Number),
        UNDER_REVIEW: expect.any(Number),
        INVESTIGATION_IN_PROGRESS: expect.any(Number),
        EVIDENCE_COLLECTED: expect.any(Number),
        CHARGESHEET_FILED: expect.any(Number),
        CLOSED: expect.any(Number),
      })
    );
  });

  describe("Officer Blockchain Receipt Verification (Authorize & Revoke)", () => {
    let officer1AuthTxHash;
    let officer1RevokeTxHash;

    it("rejects missing, malformed, unknown, reverted, wrong-contract, wrong-wallet, wrong-network, and wrong-event receipts on authorize", async () => {
      const adminContract = new ethers.Contract(contractAddress, abi, chainAdminSigner);

      // 1. Missing txHash
      const missingRes = await request(app)
        .patch(`/api/admin/officers/${officer1ProfileId}/authorize`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({});
      expect(missingRes.status).toBe(400);
      expect(missingRes.body.error.code).toBe("VALIDATION_ERROR");

      // 2. Invalid txHash format
      const badFormatRes = await request(app)
        .patch(`/api/admin/officers/${officer1ProfileId}/authorize`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ authorizedTxHash: "0xnotvalid" });
      expect(badFormatRes.status).toBe(400);
      expect(badFormatRes.body.error.code).toBe("VALIDATION_ERROR");

      // 3. Non-existent txHash on-chain
      const notFoundRes = await request(app)
        .patch(`/api/admin/officers/${officer1ProfileId}/authorize`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          authorizedTxHash:
            "0x9999999999999999999999999999999999999999999999999999999999999999",
        });
      expect(notFoundRes.status).toBe(400);
      expect(notFoundRes.body.error.code).toBe("TX_NOT_FOUND");

      // 4. Failed / reverted transaction (mined receipt.status === 0 from non-admin signer)
      const iface = new ethers.Interface(abi);
      let revertedHash;
      try {
        const tx = await outsiderSigner.sendTransaction({
          to: contractAddress,
          data: iface.encodeFunctionData("authorizeOfficer", [officerWallet]),
          gasLimit: 250000,
        });
        revertedHash = tx.hash;
      } catch (rpcErr) {
        revertedHash =
          rpcErr?.error?.data?.txHash || rpcErr?.info?.error?.data?.txHash;
      }
      expect(revertedHash).toMatch(/^0x[0-9a-fA-F]{64}$/);
      const revertedReceipt = await provider.waitForTransaction(revertedHash);
      expect(revertedReceipt.status).toBe(0);

      const revertedRes = await request(app)
        .patch(`/api/admin/officers/${officer1ProfileId}/authorize`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ authorizedTxHash: revertedReceipt.hash });
      expect(revertedRes.status).toBe(400);
      expect(revertedRes.body.error.code).toBe("TX_REVERTED");

      // 5. Transaction sent to a different contract instance
      const artifact = JSON.parse(fs.readFileSync(config.contractAbiPath, "utf8"));
      const Factory = new ethers.ContractFactory(
        artifact.abi,
        artifact.bytecode,
        chainAdminSigner
      );
      const wrongContract = await Factory.deploy();
      await wrongContract.waitForDeployment();
      const wrongContractTx = await wrongContract.authorizeOfficer(officerWallet);
      const wrongContractReceipt = await wrongContractTx.wait();

      const wrongContractRes = await request(app)
        .patch(`/api/admin/officers/${officer1ProfileId}/authorize`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ authorizedTxHash: wrongContractReceipt.hash });
      expect(wrongContractRes.status).toBe(400);
      expect(wrongContractRes.body.error.code).toBe("TX_CONTRACT_MISMATCH");

      // 6. Transaction authorizing a DIFFERENT officer wallet on FIRManagement.sol
      const off2AuthTx = await adminContract.authorizeOfficer(officer2Wallet);
      const off2AuthReceipt = await off2AuthTx.wait();

      const wrongWalletRes = await request(app)
        .patch(`/api/admin/officers/${officer1ProfileId}/authorize`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ authorizedTxHash: off2AuthReceipt.hash });
      expect(wrongWalletRes.status).toBe(400);
      expect(wrongWalletRes.body.error.code).toBe("TX_EVENT_MISMATCH");

      // 7. Wrong event type (OfficerRevoked submitted to /authorize endpoint)
      const off2RevokeTx = await adminContract.revokeOfficer(officer2Wallet);
      const off2RevokeReceipt = await off2RevokeTx.wait();

      const wrongEventRes = await request(app)
        .patch(`/api/admin/officers/${officer1ProfileId}/authorize`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ authorizedTxHash: off2RevokeReceipt.hash });
      expect(wrongEventRes.status).toBe(400);
      expect(wrongEventRes.body.error.code).toBe("TX_EVENT_MISSING");

      // 8. Wrong network chainId check
      const off1AuthTx = await adminContract.authorizeOfficer(officerWallet);
      const off1AuthReceipt = await off1AuthTx.wait();
      officer1AuthTxHash = off1AuthReceipt.hash.toLowerCase();

      const wrongChainRes = await request(app)
        .patch(`/api/admin/officers/${officer1ProfileId}/authorize`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          authorizedTxHash: officer1AuthTxHash,
          chainId: 11155111,
        });
      expect(wrongChainRes.status).toBe(400);
      expect(wrongChainRes.body.error.code).toBe("TX_CHAIN_MISMATCH");

      // Confirm DB row for officer1 remained unauthorized across all rejected calls
      const dbProfile = await prisma.officerProfile.findUnique({
        where: { id: officer1ProfileId },
      });
      expect(dbProfile.isChainAuthorized).toBe(false);
    });

    it("authorizes and revokes an officer only with valid on-chain receipts, and blocks tx hash replay", async () => {
      const adminContract = new ethers.Contract(contractAddress, abi, chainAdminSigner);

      // Valid authorization using real on-chain receipt from step above
      const validAuthRes = await request(app)
        .patch(`/api/admin/officers/${officer1ProfileId}/authorize`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ authorizedTxHash: officer1AuthTxHash });
      expect(validAuthRes.status).toBe(200);
      expect(validAuthRes.body.data.officer.isChainAuthorized).toBe(true);
      expect(validAuthRes.body.data.officer.authorizedTxHash).toBe(officer1AuthTxHash);

      // Replaying officer1's authorizedTxHash for officer2 is rejected as TX_ALREADY_PROCESSED
      const replayOnOtherRes = await request(app)
        .patch(`/api/admin/officers/${officer2ProfileId}/authorize`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ authorizedTxHash: officer1AuthTxHash });
      expect(replayOnOtherRes.status).toBe(409);
      expect(replayOnOtherRes.body.error.code).toBe("TX_ALREADY_PROCESSED");

      // Submitting OfficerAuthorized txHash to /revoke is rejected (wrong event)
      const off2AuthTx = await adminContract.authorizeOfficer(officer2Wallet);
      const off2AuthReceipt = await off2AuthTx.wait();

      const wrongRevokeEventRes = await request(app)
        .patch(`/api/admin/officers/${officer1ProfileId}/revoke`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ revokedTxHash: off2AuthReceipt.hash });
      expect(wrongRevokeEventRes.status).toBe(400);
      expect(wrongRevokeEventRes.body.error.code).toBe("TX_EVENT_MISSING");

      // Missing txHash on /revoke is rejected
      const missingRevokeRes = await request(app)
        .patch(`/api/admin/officers/${officer1ProfileId}/revoke`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({});
      expect(missingRevokeRes.status).toBe(400);
      expect(missingRevokeRes.body.error.code).toBe("VALIDATION_ERROR");

      // Wrong wallet on /revoke is rejected
      const off2RevokeTx = await adminContract.revokeOfficer(officer2Wallet);
      const off2RevokeReceipt = await off2RevokeTx.wait();

      const wrongRevokeWalletRes = await request(app)
        .patch(`/api/admin/officers/${officer1ProfileId}/revoke`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ revokedTxHash: off2RevokeReceipt.hash });
      expect(wrongRevokeWalletRes.status).toBe(400);
      expect(wrongRevokeWalletRes.body.error.code).toBe("TX_EVENT_MISMATCH");

      // Valid on-chain revocation for officer1
      const off1RevokeTx = await adminContract.revokeOfficer(officerWallet);
      const off1RevokeReceipt = await off1RevokeTx.wait();
      officer1RevokeTxHash = off1RevokeReceipt.hash.toLowerCase();

      const validRevokeRes = await request(app)
        .patch(`/api/admin/officers/${officer1ProfileId}/revoke`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ revokedTxHash: officer1RevokeTxHash });
      expect(validRevokeRes.status).toBe(200);
      expect(validRevokeRes.body.data.officer.isChainAuthorized).toBe(false);
      expect(validRevokeRes.body.data.officer.revokedTxHash).toBe(officer1RevokeTxHash);

      // Replaying old officer1AuthTxHash or officer1RevokeTxHash is rejected as TX_ALREADY_PROCESSED
      const replayOldAuthRes = await request(app)
        .patch(`/api/admin/officers/${officer1ProfileId}/authorize`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ authorizedTxHash: officer1AuthTxHash });
      expect(replayOldAuthRes.status).toBe(409);
      expect(replayOldAuthRes.body.error.code).toBe("TX_ALREADY_PROCESSED");

      // Re-authorizing with a brand-new on-chain tx succeeds, then replaying old revoke hash fails
      const reAuthTx = await adminContract.authorizeOfficer(officerWallet);
      const reAuthReceipt = await reAuthTx.wait();
      const reAuthRes = await request(app)
        .patch(`/api/admin/officers/${officer1ProfileId}/authorize`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ authorizedTxHash: reAuthReceipt.hash });
      expect(reAuthRes.status).toBe(200);
      expect(reAuthRes.body.data.officer.isChainAuthorized).toBe(true);

      const replayRevokeRes = await request(app)
        .patch(`/api/admin/officers/${officer1ProfileId}/revoke`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ revokedTxHash: officer1RevokeTxHash });
      expect(replayRevokeRes.status).toBe(409);
      expect(replayRevokeRes.body.error.code).toBe("TX_ALREADY_PROCESSED");
    });
  });
});
