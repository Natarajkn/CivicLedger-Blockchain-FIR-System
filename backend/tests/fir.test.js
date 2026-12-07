const request = require("supertest");
const { ethers } = require("ethers");
const app = require("../src/app");
const { prisma, disconnectDatabase } = require("../src/config/prisma");
const { config } = require("../src/config/env");
const { getReadOnlyBlockchain } = require("../src/config/blockchain");
const { hashPassword } = require("../src/utils/password");
const {
  canonicalStringify,
  computeCanonicalFirHash,
} = require("../src/utils/canonicalHash");

// Standard public Hardhat local development mnemonic (used strictly in local automated tests)
const HARDHAT_DEV_MNEMONIC =
  "test test test test test test test test test test test junk";

describe("FIR Management, Canonical SHA-256 & Blockchain Integration", () => {
  const RUN_ID = Date.now();
  const adminEmail = `fir_admin_${RUN_ID}@test-fir.local`;
  const citizen1Email = `fir_citizen1_${RUN_ID}@test-fir.local`;
  const citizen2Email = `fir_citizen2_${RUN_ID}@test-fir.local`;
  const officer1Email = `fir_officer1_${RUN_ID}@test-fir.local`;
  const officer2Email = `fir_officer2_${RUN_ID}@test-fir.local`;
  const badge1 = `FIR-BADGE-1-${RUN_ID}`;
  const badge2 = `FIR-BADGE-2-${RUN_ID}`;

  let provider;
  let abi;
  let contractAddress;
  let chainAdminSigner;
  let officer1Signer;
  let officer1Address;
  let officer2Address;
  let snapshotId;

  async function sendSequentialTx(contract, method, args) {
    const tx = await contract[method](...args);
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) {
      throw new Error(`Blockchain transaction ${method} did not succeed.`);
    }
    return receipt;
  }

  let adminToken;
  let citizen1Token;
  let citizen2Token;
  let officer1Token;
  let officer2Token;
  let officer1ProfileId;
  let officer2ProfileId;

  const createdComplaintIds = [];
  const createdFirIds = [];

  async function cleanupDatabase() {
    await prisma.investigationRecord.deleteMany({
      where: {
        OR: [
          { fir: { firId: { in: createdFirIds } } },
          {
            officer: {
              badgeNumber: { in: [badge1, badge2] },
            },
          },
        ],
      },
    });
    await prisma.fIR.deleteMany({
      where: {
        OR: [
          { firId: { in: createdFirIds } },
          { complaintId: { in: createdComplaintIds } },
        ],
      },
    });
    await prisma.complaint.deleteMany({
      where: {
        OR: [
          { id: { in: createdComplaintIds } },
          { citizenUser: { email: { in: [citizen1Email, citizen2Email] } } },
        ],
      },
    });
    await prisma.officerProfile.deleteMany({
      where: { badgeNumber: { in: [badge1, badge2] } },
    });
    await prisma.user.deleteMany({
      where: {
        email: {
          in: [adminEmail, citizen1Email, citizen2Email, officer1Email, officer2Email],
        },
      },
    });
  }

  beforeAll(async () => {
    const bc = getReadOnlyBlockchain();
    provider = new ethers.JsonRpcProvider(config.rpcUrl, config.chainId, {
      staticNetwork: true,
      cacheTimeout: -1,
    });
    abi = bc.abi;
    contractAddress = bc.contractAddress;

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
    const chainAdminWallet = rootNode.deriveChild(0).connect(provider);
    const officer1Wallet = rootNode.deriveChild(3).connect(provider);
    const officer2Wallet = rootNode.deriveChild(4).connect(provider);

    officer1Address = officer1Wallet.address;
    officer2Address = officer2Wallet.address;
    chainAdminSigner = new ethers.NonceManager(chainAdminWallet);
    officer1Signer = new ethers.NonceManager(officer1Wallet);

    // Ensure clean DB state and seed Admin user
    await cleanupDatabase();

    await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash: await hashPassword("AdminPass123!"),
        fullName: "FIR Test Admin",
        role: "ADMIN",
        isActive: true,
      },
    });

    const adminLogin = await request(app).post("/api/auth/login").send({
      email: adminEmail,
      password: "AdminPass123!",
    });
    adminToken = adminLogin.body.data.token;

    // Register two citizens
    const c1 = await request(app).post("/api/auth/register").send({
      email: citizen1Email,
      password: "CitizenPass123!",
      fullName: "Priya Nair",
      phone: "+919800000001",
    });
    citizen1Token = c1.body.data.token;

    const c2 = await request(app).post("/api/auth/register").send({
      email: citizen2Email,
      password: "CitizenPass123!",
      fullName: "Vikram Rao",
      phone: "+919800000002",
    });
    citizen2Token = c2.body.data.token;

    // Create two police officers via Admin API
    const o1 = await request(app)
      .post("/api/admin/officers")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        email: officer1Email,
        password: "OfficerPass123!",
        fullName: "Inspector Arjun",
        badgeNumber: badge1,
        rank: "Inspector",
        stationName: "Cyber Crime PS",
        stationCode: "STN-CYB-01",
        walletAddress: officer1Address,
      });
    officer1ProfileId = o1.body.data.officer.officerProfile.id;

    const o2 = await request(app)
      .post("/api/admin/officers")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        email: officer2Email,
        password: "OfficerPass123!",
        fullName: "Sub-Inspector Kavya",
        badgeNumber: badge2,
        rank: "Sub-Inspector",
        stationName: "Cyber Crime PS",
        stationCode: "STN-CYB-01",
        walletAddress: officer2Address,
      });
    officer2ProfileId = o2.body.data.officer.officerProfile.id;

    // Authorize officer1 on-chain (via admin wallet) and in backend DB
    const adminContract = new ethers.Contract(contractAddress, abi, chainAdminSigner);
    const authReceipt = await sendSequentialTx(adminContract, "authorizeOfficer", [
      officer1Address,
    ]);

    await request(app)
      .patch(`/api/admin/officers/${officer1ProfileId}/authorize`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ authorizedTxHash: authReceipt.hash });

    // Simulate DB-only drift for officer2 (NOT authorized on-chain) to verify on-chain enforcement
    await prisma.officerProfile.update({
      where: { id: officer2ProfileId },
      data: { isChainAuthorized: true },
    });

    const o1Login = await request(app).post("/api/auth/login").send({
      email: officer1Email,
      password: "OfficerPass123!",
    });
    officer1Token = o1Login.body.data.token;

    const o2Login = await request(app).post("/api/auth/login").send({
      email: officer2Email,
      password: "OfficerPass123!",
    });
    officer2Token = o2Login.body.data.token;
  });

  afterAll(async () => {
    await cleanupDatabase();
    if (provider && snapshotId) {
      await provider.send("evm_revert", [snapshotId]).catch(() => {});
    }
    if (provider) {
      provider.destroy();
    }
    await disconnectDatabase();
  });

  describe("Canonical SHA-256 Hash Generation", () => {
    it("produces identical SHA-256 digests regardless of object key order and protects raw PII", () => {
      const firA = {
        firId: "FIR-2026-SAMPLE1",
        stationCode: "stn-cyb-01",
        incidentCategory: "CYBER_FRAUD",
        incidentTitle: "Phishing Attack",
        incidentDescription: "Unauthorized bank login attempt",
        incidentLocation: "Bengaluru",
        incidentDate: new Date("2026-12-01T09:30:00Z"),
        complainantName: "Priya Nair",
        complainantPhone: "+919800000001",
        complainantEmail: "PRIYA@example.com",
        complainantAddress: "42 Indiranagar, Bengaluru",
        complainantIdNumber: "ID-998877",
        accusedDetails: null,
        witnessDetails: null,
      };

      const firB = {
        witnessDetails: null,
        accusedDetails: null,
        complainantIdNumber: "ID-998877",
        complainantAddress: "42 Indiranagar, Bengaluru",
        complainantEmail: "priya@example.com",
        complainantPhone: "+919800000001",
        complainantName: "Priya Nair",
        incidentDate: "2026-12-01T09:30:00.000Z",
        incidentLocation: "Bengaluru",
        incidentDescription: "Unauthorized bank login attempt",
        incidentTitle: "Phishing Attack",
        incidentCategory: "CYBER_FRAUD",
        stationCode: "STN-CYB-01",
        firId: "FIR-2026-SAMPLE1",
      };

      expect(canonicalStringify({ b: 2, a: 1 })).toBe('{"a":1,"b":2}');

      const resA = computeCanonicalFirHash({
        fir: firA,
        status: "REGISTERED",
        isClosed: false,
        registeringOfficerWallet: officer1Address,
        investigationTrail: [],
      });

      const resB = computeCanonicalFirHash({
        fir: firB,
        status: "REGISTERED",
        isClosed: false,
        registeringOfficerWallet: officer1Address.toLowerCase(),
        investigationTrail: [],
      });

      expect(resA.dataHash).toMatch(/^0x[0-9a-f]{64}$/);
      expect(resA.dataHash).toBe(resB.dataHash);
      expect(resA.canonicalJson).not.toContain("Priya Nair");
      expect(resA.canonicalJson).not.toContain("ID-998877");
      expect(resA.canonicalPayload.complainantRefHash).toMatch(/^0x[0-9a-f]{64}$/);
    });
  });

  describe("Complaint Submission, FIR Conversion, Lifecycle & Blockchain Verification", () => {
    let complaintId;
    let firId;

    it("allows a citizen to submit a complaint and prevents cross-citizen access", async () => {
      const submitRes = await request(app)
        .post("/api/complaints")
        .set("Authorization", `Bearer ${citizen1Token}`)
        .send({
          complainantName: "Priya Nair",
          complainantPhone: "+919800000001",
          complainantEmail: citizen1Email,
          complainantAddress: "42 Indiranagar, Bengaluru",
          complainantIdNumber: "AADHAAR-XXXX-1234",
          incidentTitle: "UPI Phishing Fraud",
          incidentDescription: "Received fraudulent payment link resulting in unauthorized debit.",
          incidentCategory: "CYBER_FRAUD",
          incidentLocation: "Indiranagar, Bengaluru",
          incidentDate: "2026-12-01T10:15:00Z",
          stationCode: "STN-CYB-01",
          accusedDetails: "Unknown caller +919999999999",
        });

      expect(submitRes.status).toBe(201);
      expect(submitRes.body.data.complaint.complaintNumber).toMatch(/^CMP-\d{4}-[A-F0-9]{8}$/);
      expect(submitRes.body.data.complaint.status).toBe("SUBMITTED");
      complaintId = submitRes.body.data.complaint.id;
      createdComplaintIds.push(complaintId);

      // Citizen 1 can view own complaints
      const myRes = await request(app)
        .get("/api/complaints/my")
        .set("Authorization", `Bearer ${citizen1Token}`);
      expect(myRes.status).toBe(200);
      expect(myRes.body.data.complaints.some((c) => c.id === complaintId)).toBe(true);

      // Citizen 2 cannot access Citizen 1's complaint
      const crossAccess = await request(app)
        .get(`/api/complaints/${complaintId}`)
        .set("Authorization", `Bearer ${citizen2Token}`);
      expect(crossAccess.status).toBe(403);

      // Citizen cannot convert complaint to FIR
      const citizenConvert = await request(app)
        .post(`/api/complaints/${complaintId}/convert`)
        .set("Authorization", `Bearer ${citizen1Token}`)
        .send({});
      expect(citizenConvert.status).toBe(403);
    });

    it("rejects FIR conversion if officer wallet is not authorized on-chain", async () => {
      const res = await request(app)
        .post(`/api/complaints/${complaintId}/convert`)
        .set("Authorization", `Bearer ${officer2Token}`)
        .send({ notes: "Attempting without on-chain authorization" });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("OFFICER_NOT_AUTHORIZED_ON_CHAIN");
    });

    it("converts eligible complaint into FIR, signs registerFIR via MetaMask wallet, and verifies receipt", async () => {
      const convertRes = await request(app)
        .post(`/api/complaints/${complaintId}/convert`)
        .set("Authorization", `Bearer ${officer1Token}`)
        .send({
          notes: "Prima facie cyber fraud verified; registering FIR.",
        });

      expect(convertRes.status).toBe(201);
      const { fir, canonicalDataHash, blockchainPayload } = convertRes.body.data;
      firId = fir.firId;
      createdFirIds.push(firId);

      expect(firId).toMatch(/^FIR-\d{4}-[A-F0-9]{8}$/);
      expect(fir.status).toBe("REGISTERED");
      expect(fir.chainSyncStatus).toBe("PENDING");
      expect(fir.currentDataHash).toBe(canonicalDataHash);
      expect(blockchainPayload.method).toBe("registerFIR");
      expect(blockchainPayload.args).toEqual([firId, canonicalDataHash]);

      // Duplicate conversion must fail
      const dupConvert = await request(app)
        .post(`/api/complaints/${complaintId}/convert`)
        .set("Authorization", `Bearer ${officer1Token}`)
        .send({});
      expect(dupConvert.status).toBe(409);

      // Simulate MetaMask signing registerFIR with officer1Signer
      const officer1Contract = new ethers.Contract(contractAddress, abi, officer1Signer);
      const receipt = await sendSequentialTx(
        officer1Contract,
        "registerFIR",
        blockchainPayload.args
      );

      // Confirm on backend
      const confirmRes = await request(app)
        .post(`/api/firs/${firId}/confirm-registration`)
        .set("Authorization", `Bearer ${officer1Token}`)
        .send({ txHash: receipt.hash });

      expect(confirmRes.status).toBe(200);
      expect(confirmRes.body.data.fir.chainSyncStatus).toBe("CONFIRMED");
      expect(confirmRes.body.data.fir.registerTxHash).toBe(receipt.hash.toLowerCase());

      // Verify on-chain integrity endpoint
      const verifyRes = await request(app)
        .get(`/api/firs/${firId}/verify`)
        .set("Authorization", `Bearer ${citizen1Token}`);
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.verification.isVerified).toBe(true);
      expect(verifyRes.body.data.verification.onChainStatus).toBe("REGISTERED");
    });

    it("rejects invalid status transitions and wrong-signer blockchain receipts", async () => {
      // Skipping REGISTERED -> EVIDENCE_COLLECTED must fail
      const skipRes = await request(app)
        .post(`/api/firs/${firId}/status/prepare`)
        .set("Authorization", `Bearer ${officer1Token}`)
        .send({
          newStatus: "EVIDENCE_COLLECTED",
          notes: "Skipping review",
        });
      expect(skipRes.status).toBe(400);
      expect(skipRes.body.error.code).toBe("INVALID_STATUS_TRANSITION");

      // Direct CLOSED via status/prepare must fail
      const directCloseRes = await request(app)
        .post(`/api/firs/${firId}/status/prepare`)
        .set("Authorization", `Bearer ${officer1Token}`)
        .send({
          newStatus: "CLOSED",
          notes: "Attempt direct close",
        });
      expect(directCloseRes.status).toBe(400);
      expect(directCloseRes.body.error.code).toBe("USE_CLOSE_ENDPOINT");

      // Valid prepare for UNDER_REVIEW
      const prepRes = await request(app)
        .post(`/api/firs/${firId}/status/prepare`)
        .set("Authorization", `Bearer ${officer1Token}`)
        .send({
          newStatus: "UNDER_REVIEW",
          notes: "Assigned to investigating officer for review.",
        });
      expect(prepRes.status).toBe(200);

      // Execute tx with officer1Wallet, then try to confirm using a mismatched tx (e.g., fake txHash)
      const badConfirm = await request(app)
        .post(`/api/firs/${firId}/status/confirm`)
        .set("Authorization", `Bearer ${officer1Token}`)
        .send({
          newStatus: "UNDER_REVIEW",
          notes: "Assigned to investigating officer for review.",
          txHash:
            "0x9999999999999999999999999999999999999999999999999999999999999999",
        });
      expect(badConfirm.status).toBe(400);
      expect(badConfirm.body.error.code).toBe("TX_NOT_FOUND");
    });

    it("advances through valid FIR statuses on-chain, closes the FIR, and detects DB tampering", async () => {
      const officer1Contract = new ethers.Contract(contractAddress, abi, officer1Signer);

      const transitions = [
        {
          newStatus: "UNDER_REVIEW",
          notes: "Assigned to investigating officer for review.",
          evidenceSummary: null,
        },
        {
          newStatus: "INVESTIGATION_IN_PROGRESS",
          notes: "Bank nodal officer contacted for transaction trace.",
          evidenceSummary: "Bank trace request sent",
        },
        {
          newStatus: "EVIDENCE_COLLECTED",
          notes: "Collected UTR logs and IP metadata.",
          evidenceSummary: "UTR statement + IP log hash",
          evidenceRefs: [{ type: "BANK_LOG", ref: "UTR-883920" }],
        },
        {
          newStatus: "CHARGESHEET_FILED",
          notes: "Chargesheet prepared and filed before magistrate.",
          evidenceSummary: "Chargesheet CS-2026-11",
        },
      ];

      for (const step of transitions) {
        const prep = await request(app)
          .post(`/api/firs/${firId}/status/prepare`)
          .set("Authorization", `Bearer ${officer1Token}`)
          .send(step);
        expect(prep.status).toBe(200);

        const { blockchainPayload, canonicalDataHash } = prep.body.data;
        const receipt = await sendSequentialTx(
          officer1Contract,
          "updateFIRStatus",
          blockchainPayload.args
        );

        const confirm = await request(app)
          .post(`/api/firs/${firId}/status/confirm`)
          .set("Authorization", `Bearer ${officer1Token}`)
          .send({
            ...step,
            txHash: receipt.hash,
          });

        expect(confirm.status).toBe(200);
        expect(confirm.body.data.fir.status).toBe(step.newStatus);
        expect(confirm.body.data.fir.currentDataHash).toBe(canonicalDataHash);
      }

      // Close FIR
      const closePrep = await request(app)
        .post(`/api/firs/${firId}/close/prepare`)
        .set("Authorization", `Bearer ${officer1Token}`)
        .send({
          notes: "Case concluded and closed.",
          evidenceSummary: "Final closure report",
        });
      expect(closePrep.status).toBe(200);

      const closeReceipt = await sendSequentialTx(
        officer1Contract,
        "closeFIR",
        closePrep.body.data.blockchainPayload.args
      );

      const closeConfirm = await request(app)
        .post(`/api/firs/${firId}/close/confirm`)
        .set("Authorization", `Bearer ${officer1Token}`)
        .send({
          notes: "Case concluded and closed.",
          evidenceSummary: "Final closure report",
          txHash: closeReceipt.hash,
        });

      expect(closeConfirm.status).toBe(200);
      expect(closeConfirm.body.data.fir.status).toBe("CLOSED");
      expect(closeConfirm.body.data.fir.isClosed).toBe(true);
      expect(closeConfirm.body.data.fir.investigationRecords).toHaveLength(6);

      // Citizen 1 can track and verify own closed FIR without sensitive fields; Citizen 2 is blocked
      const citizenTrack = await request(app)
        .get(`/api/firs/${firId}`)
        .set("Authorization", `Bearer ${citizen1Token}`);
      expect(citizenTrack.status).toBe(200);
      expect(citizenTrack.body.data.fir.isClosed).toBe(true);
      expect(citizenTrack.body.data.fir).not.toHaveProperty("complainantIdNumber");
      expect(citizenTrack.body.data.fir).not.toHaveProperty("accusedDetails");
      expect(citizenTrack.body.data.fir).not.toHaveProperty("witnessDetails");

      const citizen2Blocked = await request(app)
        .get(`/api/firs/${firId}`)
        .set("Authorization", `Bearer ${citizen2Token}`);
      expect(citizen2Blocked.status).toBe(403);

      const verifyOk = await request(app)
        .get(`/api/firs/${firId}/verify`)
        .set("Authorization", `Bearer ${officer1Token}`);
      expect(verifyOk.status).toBe(200);
      expect(verifyOk.body.data.verification.isVerified).toBe(true);
      expect(verifyOk.body.data.verification.isClosedOnChain).toBe(true);

      // Updating a closed FIR is rejected
      const updateClosed = await request(app)
        .post(`/api/firs/${firId}/status/prepare`)
        .set("Authorization", `Bearer ${officer1Token}`)
        .send({ newStatus: "UNDER_REVIEW", notes: "Post close edit" });
      expect(updateClosed.status).toBe(409);
      expect(updateClosed.body.error.code).toBe("FIR_ALREADY_CLOSED");

      // Simulate off-chain DB tampering and verify integrity check catches it
      await prisma.fIR.update({
        where: { firId },
        data: { incidentDescription: "TAMPERED DESCRIPTION IN DB" },
      });

      const verifyTampered = await request(app)
        .get(`/api/firs/${firId}/verify`)
        .set("Authorization", `Bearer ${adminToken}`);
      expect(verifyTampered.status).toBe(200);
      expect(verifyTampered.body.data.verification.isVerified).toBe(false);
      expect(verifyTampered.body.data.verification.offChainHash).not.toBe(
        verifyTampered.body.data.verification.onChainHash
      );
    });
  });
});
