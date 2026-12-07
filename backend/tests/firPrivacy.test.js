const request = require("supertest");
const app = require("../src/app");
const { prisma, disconnectDatabase } = require("../src/config/prisma");
const { hashPassword } = require("../src/utils/password");
const { computeCanonicalFirHash } = require("../src/utils/canonicalHash");
const blockchainService = require("../src/services/blockchainService");

describe("Citizen-Safe FIR Detail Projection & Authorization (GET /api/firs/:firId)", () => {
  const RUN_ID = Date.now();
  const adminEmail = `priv_admin_${RUN_ID}@test-fir.local`;
  const citizen1Email = `priv_cit1_${RUN_ID}@test-fir.local`;
  const citizen2Email = `priv_cit2_${RUN_ID}@test-fir.local`;
  const authOfficerEmail = `priv_off1_${RUN_ID}@test-fir.local`;
  const revokedOfficerEmail = `priv_off2_${RUN_ID}@test-fir.local`;

  const authBadge = `PRIV-B1-${RUN_ID}`;
  const revokedBadge = `PRIV-B2-${RUN_ID}`;
  const authWallet = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
  const revokedWallet = "0x90F79bf6EB2c4f870365E785982E1f101E93b906";
  const firId = `PRIV-FIR-${RUN_ID}`;
  const complaintNumber = `PRIV-CMP-${RUN_ID}`;

  let adminToken;
  let citizen1Token;
  let citizen2Token;
  let authOfficerToken;
  let revokedOfficerToken;
  let canonicalHash;

  async function cleanup() {
    await prisma.investigationRecord.deleteMany({
      where: { fir: { firId } },
    });
    await prisma.fIR.deleteMany({
      where: { firId },
    });
    await prisma.complaint.deleteMany({
      where: { complaintNumber },
    });
    await prisma.officerProfile.deleteMany({
      where: {
        OR: [
          { badgeNumber: { in: [authBadge, revokedBadge] } },
          { walletAddress: { in: [authWallet, revokedWallet] } },
        ],
      },
    });
    await prisma.user.deleteMany({
      where: {
        email: {
          in: [
            adminEmail,
            citizen1Email,
            citizen2Email,
            authOfficerEmail,
            revokedOfficerEmail,
          ],
        },
      },
    });
  }

  beforeAll(async () => {
    await cleanup();

    await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash: await hashPassword("AdminPass123!"),
        fullName: "Privacy Audit Admin",
        role: "ADMIN",
        isActive: true,
      },
    });

    const citizen1 = await prisma.user.create({
      data: {
        email: citizen1Email,
        passwordHash: await hashPassword("CitizenPass123!"),
        fullName: "Neha Sharma",
        phone: "+919811111111",
        role: "CITIZEN",
        isActive: true,
      },
    });

    await prisma.user.create({
      data: {
        email: citizen2Email,
        passwordHash: await hashPassword("CitizenPass123!"),
        fullName: "Other Citizen",
        role: "CITIZEN",
        isActive: true,
      },
    });

    const authOfficerUser = await prisma.user.create({
      data: {
        email: authOfficerEmail,
        passwordHash: await hashPassword("OfficerPass123!"),
        fullName: "Inspector Authorized",
        role: "POLICE_OFFICER",
        isActive: true,
        officerProfile: {
          create: {
            badgeNumber: authBadge,
            rank: "Inspector",
            stationName: "Central Station",
            stationCode: "STN-PRIV",
            walletAddress: authWallet,
            isChainAuthorized: true,
            authorizedTxHash:
              "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          },
        },
      },
      include: { officerProfile: true },
    });

    await prisma.user.create({
      data: {
        email: revokedOfficerEmail,
        passwordHash: await hashPassword("OfficerPass123!"),
        fullName: "Inspector Revoked",
        role: "POLICE_OFFICER",
        isActive: true,
        officerProfile: {
          create: {
            badgeNumber: revokedBadge,
            rank: "Inspector",
            stationName: "Central Station",
            stationCode: "STN-PRIV",
            walletAddress: revokedWallet,
            isChainAuthorized: false,
            revokedTxHash:
              "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          },
        },
      },
    });

    const complaint = await prisma.complaint.create({
      data: {
        complaintNumber,
        citizenUserId: citizen1.id,
        complainantName: "Neha Sharma",
        complainantPhone: "+919811111111",
        complainantEmail: citizen1Email,
        complainantAddress: "15 Residency Road, Bengaluru",
        complainantIdNumber: "GOV-ID-SENSITIVE-9988",
        incidentTitle: "Account Takeover Incident",
        incidentDescription: "Unauthorized transfer reported with supporting bank logs.",
        incidentCategory: "CYBER_FRAUD",
        incidentLocation: "Bengaluru",
        incidentDate: new Date("2026-12-01T10:00:00Z"),
        stationCode: "STN-PRIV",
        accusedDetails: "Suspect alias Rajesh K., phone +919900009900",
        witnessDetails: "Witness Rohan M., security desk guard",
        status: "CONVERTED_TO_FIR",
      },
    });

    const initialNote = "FIR registered after preliminary review.";
    const hashInput = {
      fir: {
        firId,
        complainantName: complaint.complainantName,
        complainantPhone: complaint.complainantPhone,
        complainantEmail: complaint.complainantEmail,
        complainantAddress: complaint.complainantAddress,
        complainantIdNumber: complaint.complainantIdNumber,
        incidentTitle: complaint.incidentTitle,
        incidentDescription: complaint.incidentDescription,
        incidentCategory: complaint.incidentCategory,
        incidentLocation: complaint.incidentLocation,
        incidentDate: complaint.incidentDate,
        stationCode: complaint.stationCode,
        accusedDetails: complaint.accusedDetails,
        witnessDetails: complaint.witnessDetails,
      },
      status: "UNDER_REVIEW",
      isClosed: false,
      registeringOfficerWallet: authWallet,
      investigationTrail: [
        {
          previousStatus: null,
          newStatus: "REGISTERED",
          notes: initialNote,
          evidenceSummary: null,
          evidenceRefs: null,
          officerWallet: authWallet,
        },
        {
          previousStatus: "REGISTERED",
          newStatus: "UNDER_REVIEW",
          notes: "Assigned to cyber cell unit.",
          evidenceSummary: "UTR receipt logged",
          evidenceRefs: null,
          officerWallet: authWallet,
        },
      ],
    };

    canonicalHash = computeCanonicalFirHash(hashInput).dataHash;

    const createdFir = await prisma.fIR.create({
      data: {
        firId,
        complainantName: complaint.complainantName,
        complainantPhone: complaint.complainantPhone,
        complainantEmail: complaint.complainantEmail,
        complainantAddress: complaint.complainantAddress,
        complainantIdNumber: complaint.complainantIdNumber,
        incidentTitle: complaint.incidentTitle,
        incidentDescription: complaint.incidentDescription,
        incidentCategory: complaint.incidentCategory,
        incidentLocation: complaint.incidentLocation,
        incidentDate: complaint.incidentDate,
        stationCode: complaint.stationCode,
        accusedDetails: complaint.accusedDetails,
        witnessDetails: complaint.witnessDetails,
        status: "UNDER_REVIEW",
        currentDataHash: canonicalHash,
        registerTxHash:
          "0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
        chainSyncStatus: "CONFIRMED",
        isClosed: false,
        complaintId: complaint.id,
        createdByUserId: citizen1.id,
        registeringOfficerId: authOfficerUser.officerProfile.id,
      },
    });

    await prisma.investigationRecord.createMany({
      data: [
        {
          firRecordId: createdFir.id,
          officerId: authOfficerUser.officerProfile.id,
          previousStatus: null,
          newStatus: "REGISTERED",
          notes: initialNote,
          canonicalDataHash: canonicalHash,
          txHash:
            "0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
          blockNumber: 10,
          createdAt: new Date("2026-12-01T11:00:00Z"),
        },
        {
          firRecordId: createdFir.id,
          officerId: authOfficerUser.officerProfile.id,
          previousStatus: "REGISTERED",
          newStatus: "UNDER_REVIEW",
          notes: "Assigned to cyber cell unit.",
          evidenceSummary: "UTR receipt logged",
          canonicalDataHash: canonicalHash,
          txHash:
            "0xdddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
          blockNumber: 12,
          createdAt: new Date("2026-12-01T12:00:00Z"),
        },
      ],
    });

    const [admLogin, c1Login, c2Login, off1Login, off2Login] = await Promise.all([
      request(app).post("/api/auth/login").send({
        email: adminEmail,
        password: "AdminPass123!",
      }),
      request(app).post("/api/auth/login").send({
        email: citizen1Email,
        password: "CitizenPass123!",
      }),
      request(app).post("/api/auth/login").send({
        email: citizen2Email,
        password: "CitizenPass123!",
      }),
      request(app).post("/api/auth/login").send({
        email: authOfficerEmail,
        password: "OfficerPass123!",
      }),
      request(app).post("/api/auth/login").send({
        email: revokedOfficerEmail,
        password: "OfficerPass123!",
      }),
    ]);

    adminToken = admLogin.body.data.token;
    citizen1Token = c1Login.body.data.token;
    citizen2Token = c2Login.body.data.token;
    authOfficerToken = off1Login.body.data.token;
    revokedOfficerToken = off2Login.body.data.token;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await cleanup();
    await disconnectDatabase();
  });

  it("allows a citizen to retrieve their own FIR while excluding sensitive fields", async () => {
    const res = await request(app)
      .get(`/api/firs/${firId}`)
      .set("Authorization", `Bearer ${citizen1Token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const { fir } = res.body.data;
    expect(fir.firId).toBe(firId);
    expect(fir.status).toBe("UNDER_REVIEW");
    expect(fir.incidentTitle).toBe("Account Takeover Incident");
    expect(fir.incidentCategory).toBe("CYBER_FRAUD");
    expect(fir.incidentLocation).toBe("Bengaluru");
    expect(fir.stationCode).toBe("STN-PRIV");
    expect(fir.currentDataHash).toBe(canonicalHash);
    expect(fir.chainSyncStatus).toBe("CONFIRMED");
    expect(fir.registerTxHash).toBe(
      "0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"
    );
    expect(fir.registeringOfficer).toEqual(
      expect.objectContaining({
        badgeNumber: authBadge,
        rank: "Inspector",
      })
    );
    expect(fir.complaint).toEqual(
      expect.objectContaining({
        complaintNumber,
        status: "CONVERTED_TO_FIR",
      })
    );
    expect(fir.investigationRecords).toHaveLength(2);
    expect(fir.investigationRecords[1].notes).toBe("Assigned to cyber cell unit.");

    // Sensitive fields must be completely absent from citizen payload
    expect(fir).not.toHaveProperty("complainantIdNumber");
    expect(fir).not.toHaveProperty("accusedDetails");
    expect(fir).not.toHaveProperty("witnessDetails");
    expect(fir).not.toHaveProperty("createdByUserId");

    const rawBody = JSON.stringify(res.body);
    expect(rawBody).not.toContain("GOV-ID-SENSITIVE-9988");
    expect(rawBody).not.toContain("Suspect alias Rajesh K.");
    expect(rawBody).not.toContain("Witness Rohan M.");
  });

  it("blocks another citizen from accessing a citizen's FIR", async () => {
    const res = await request(app)
      .get(`/api/firs/${firId}`)
      .set("Authorization", `Bearer ${citizen2Token}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("preserves full FIR details for authorized police officers and admins, while blocking revoked officers", async () => {
    const officerRes = await request(app)
      .get(`/api/firs/${firId}`)
      .set("Authorization", `Bearer ${authOfficerToken}`);

    expect(officerRes.status).toBe(200);
    expect(officerRes.body.data.fir.complainantIdNumber).toBe("GOV-ID-SENSITIVE-9988");
    expect(officerRes.body.data.fir.accusedDetails).toBe(
      "Suspect alias Rajesh K., phone +919900009900"
    );
    expect(officerRes.body.data.fir.witnessDetails).toBe(
      "Witness Rohan M., security desk guard"
    );

    const adminRes = await request(app)
      .get(`/api/firs/${firId}`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.fir.complainantIdNumber).toBe("GOV-ID-SENSITIVE-9988");
    expect(adminRes.body.data.fir.accusedDetails).toBe(
      "Suspect alias Rajesh K., phone +919900009900"
    );
    expect(adminRes.body.data.fir.witnessDetails).toBe(
      "Witness Rohan M., security desk guard"
    );

    const revokedRes = await request(app)
      .get(`/api/firs/${firId}`)
      .set("Authorization", `Bearer ${revokedOfficerToken}`);

    expect(revokedRes.status).toBe(403);
    expect(revokedRes.body.error.code).toBe("OFFICER_NOT_AUTHORIZED");
  });

  it("keeps /api/firs/my, /api/firs/:firId/status, and /api/firs/:firId/verify functional for the owning citizen", async () => {
    const myRes = await request(app)
      .get("/api/firs/my")
      .set("Authorization", `Bearer ${citizen1Token}`);
    expect(myRes.status).toBe(200);
    expect(myRes.body.data.firs).toHaveLength(1);
    expect(myRes.body.data.firs[0].firId).toBe(firId);
    expect(myRes.body.data.firs[0]).not.toHaveProperty("accusedDetails");
    expect(myRes.body.data.firs[0]).not.toHaveProperty("witnessDetails");
    expect(myRes.body.data.firs[0]).not.toHaveProperty("complainantIdNumber");

    const statusRes = await request(app)
      .get(`/api/firs/${firId}/status`)
      .set("Authorization", `Bearer ${citizen1Token}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.fir.status).toBe("UNDER_REVIEW");

    // Verify canonical integrity computation still uses the full internal record for citizens
    jest.spyOn(blockchainService, "getFirOnChain").mockResolvedValueOnce({
      firId,
      dataHash: canonicalHash,
      statusIndex: 1,
      status: "UNDER_REVIEW",
      registeredAt: 1700000000,
      updatedAt: 1700000100,
      registeredBy: authWallet,
      updatedBy: authWallet,
      isClosed: false,
    });
    jest
      .spyOn(blockchainService, "verifyRecordHashOnChain")
      .mockResolvedValueOnce(true);

    const verifyRes = await request(app)
      .get(`/api/firs/${firId}/verify`)
      .set("Authorization", `Bearer ${citizen1Token}`);

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verification.isVerified).toBe(true);
    expect(verifyRes.body.data.verification.offChainHash).toBe(canonicalHash);
    expect(JSON.stringify(verifyRes.body)).not.toContain("GOV-ID-SENSITIVE-9988");
  });
});
