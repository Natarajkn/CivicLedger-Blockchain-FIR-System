const request = require("supertest");
const app = require("../src/app");
const { prisma, disconnectDatabase } = require("../src/config/prisma");
const { hashPassword } = require("../src/utils/password");
const blockchainService = require("../src/services/blockchainService");
const { computeCanonicalFirHash } = require("../src/utils/canonicalHash");

describe("Citizen-Safe Complaint API Projection & Authorization", () => {
  const RUN_ID = Date.now();
  const adminEmail = `cmp_priv_admin_${RUN_ID}@test-fir.local`;
  const citizen1Email = `cmp_priv_cit1_${RUN_ID}@test-fir.local`;
  const citizen2Email = `cmp_priv_cit2_${RUN_ID}@test-fir.local`;
  const authOfficerEmail = `cmp_priv_off1_${RUN_ID}@test-fir.local`;
  const revokedOfficerEmail = `cmp_priv_off2_${RUN_ID}@test-fir.local`;

  const authBadge = `CMP-B1-${RUN_ID}`;
  const revokedBadge = `CMP-B2-${RUN_ID}`;
  const authWallet = "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65";
  const revokedWallet = "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc";

  let adminToken;
  let citizen1Token;
  let citizen2Token;
  let authOfficerToken;
  let revokedOfficerToken;

  let primaryComplaintId;
  let rejectableComplaintId;
  const createdFirIds = [];

  async function cleanup() {
    await prisma.investigationRecord.deleteMany({
      where: {
        OR: [
          { fir: { firId: { in: createdFirIds } } },
          {
            officer: {
              badgeNumber: { in: [authBadge, revokedBadge] },
            },
          },
        ],
      },
    });
    await prisma.fIR.deleteMany({
      where: {
        OR: [
          { firId: { in: createdFirIds } },
          {
            complaint: {
              citizenUser: { email: { in: [citizen1Email, citizen2Email] } },
            },
          },
        ],
      },
    });
    await prisma.complaint.deleteMany({
      where: {
        citizenUser: { email: { in: [citizen1Email, citizen2Email] } },
      },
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
        fullName: "Complaint Privacy Admin",
        role: "ADMIN",
        isActive: true,
      },
    });

    await prisma.user.create({
      data: {
        email: citizen1Email,
        passwordHash: await hashPassword("CitizenPass123!"),
        fullName: "Priya Nair",
        phone: "+919822222222",
        role: "CITIZEN",
        isActive: true,
      },
    });

    await prisma.user.create({
      data: {
        email: citizen2Email,
        passwordHash: await hashPassword("CitizenPass123!"),
        fullName: "Second Citizen",
        role: "CITIZEN",
        isActive: true,
      },
    });

    await prisma.user.create({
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
            stationName: "East Station",
            stationCode: "STN-CMP",
            walletAddress: authWallet,
            isChainAuthorized: true,
            authorizedTxHash:
              "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          },
        },
      },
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
            stationName: "East Station",
            stationCode: "STN-CMP",
            walletAddress: revokedWallet,
            isChainAuthorized: false,
            revokedTxHash:
              "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          },
        },
      },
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

  it("submits complaints to PostgreSQL and strips sensitive fields from citizen endpoints", async () => {
    const submitRes = await request(app)
      .post("/api/complaints")
      .set("Authorization", `Bearer ${citizen1Token}`)
      .send({
        complainantName: "Priya Nair",
        complainantPhone: "+919822222222",
        complainantEmail: citizen1Email,
        complainantAddress: "77 Church Street, Bengaluru",
        complainantIdNumber: "AADHAAR-SENSITIVE-7744",
        incidentTitle: "Sim Swap Bank Fraud",
        incidentDescription: "Unauthorized SIM replacement followed by wire transfer.",
        incidentCategory: "CYBER_FRAUD",
        incidentLocation: "Church Street, Bengaluru",
        incidentDate: "2026-12-02T09:15:00Z",
        stationCode: "STN-CMP",
        accusedDetails: "Suspect caller +919898989898 named Vikram",
        witnessDetails: "Bank branch manager S. Iyer",
      });

    expect(submitRes.status).toBe(201);
    const created = submitRes.body.data.complaint;
    primaryComplaintId = created.id;
    expect(created.complaintNumber).toMatch(/^CMP-\d{4}-[A-F0-9]{8}$/);
    expect(created.status).toBe("SUBMITTED");
    expect(created).not.toHaveProperty("complainantIdNumber");
    expect(created).not.toHaveProperty("accusedDetails");
    expect(created).not.toHaveProperty("witnessDetails");
    expect(created).not.toHaveProperty("citizenUserId");

    // GET /api/complaints/my excludes sensitive fields while keeping tracking summary
    const myRes = await request(app)
      .get("/api/complaints/my")
      .set("Authorization", `Bearer ${citizen1Token}`);

    expect(myRes.status).toBe(200);
    expect(myRes.body.data.complaints).toHaveLength(1);
    const myItem = myRes.body.data.complaints[0];
    expect(myItem.id).toBe(primaryComplaintId);
    expect(myItem.incidentTitle).toBe("Sim Swap Bank Fraud");
    expect(myItem.stationCode).toBe("STN-CMP");
    expect(myItem).not.toHaveProperty("complainantIdNumber");
    expect(myItem).not.toHaveProperty("accusedDetails");
    expect(myItem).not.toHaveProperty("witnessDetails");
    expect(myItem).not.toHaveProperty("citizenUserId");

    // GET /api/complaints/:complaintId for owner excludes sensitive fields
    const detailRes = await request(app)
      .get(`/api/complaints/${primaryComplaintId}`)
      .set("Authorization", `Bearer ${citizen1Token}`);

    expect(detailRes.status).toBe(200);
    const detail = detailRes.body.data.complaint;
    expect(detail.id).toBe(primaryComplaintId);
    expect(detail.incidentDescription).toBe(
      "Unauthorized SIM replacement followed by wire transfer."
    );
    expect(detail).not.toHaveProperty("complainantIdNumber");
    expect(detail).not.toHaveProperty("accusedDetails");
    expect(detail).not.toHaveProperty("witnessDetails");
    expect(detail).not.toHaveProperty("citizenUserId");

    const serialized = JSON.stringify({
      submit: submitRes.body,
      my: myRes.body,
      detail: detailRes.body,
    });
    expect(serialized).not.toContain("AADHAAR-SENSITIVE-7744");
    expect(serialized).not.toContain("Suspect caller +919898989898");
    expect(serialized).not.toContain("Bank branch manager S. Iyer");
  });

  it("blocks another citizen from reading a citizen's complaint", async () => {
    const res = await request(app)
      .get(`/api/complaints/${primaryComplaintId}`)
      .set("Authorization", `Bearer ${citizen2Token}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("preserves full complaint details for authorized officers and admins while blocking revoked officers", async () => {
    const officerRes = await request(app)
      .get(`/api/complaints/${primaryComplaintId}`)
      .set("Authorization", `Bearer ${authOfficerToken}`);

    expect(officerRes.status).toBe(200);
    expect(officerRes.body.data.complaint.complainantIdNumber).toBe(
      "AADHAAR-SENSITIVE-7744"
    );
    expect(officerRes.body.data.complaint.accusedDetails).toBe(
      "Suspect caller +919898989898 named Vikram"
    );
    expect(officerRes.body.data.complaint.witnessDetails).toBe(
      "Bank branch manager S. Iyer"
    );

    const adminRes = await request(app)
      .get(`/api/complaints/${primaryComplaintId}`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.complaint.complainantIdNumber).toBe(
      "AADHAAR-SENSITIVE-7744"
    );
    expect(adminRes.body.data.complaint.accusedDetails).toBe(
      "Suspect caller +919898989898 named Vikram"
    );
    expect(adminRes.body.data.complaint.witnessDetails).toBe(
      "Bank branch manager S. Iyer"
    );

    const revokedRes = await request(app)
      .get(`/api/complaints/${primaryComplaintId}`)
      .set("Authorization", `Bearer ${revokedOfficerToken}`);

    expect(revokedRes.status).toBe(403);
    expect(revokedRes.body.error.code).toBe("OFFICER_NOT_AUTHORIZED");
  });

  it("preserves complaint-to-FIR conversion with full canonical data and rejects non-convertible complaints cleanly", async () => {
    jest
      .spyOn(blockchainService, "isOfficerAuthorizedOnChain")
      .mockResolvedValueOnce(true);

    const conversionNote = "Verified telecom logs; converting to FIR.";
    const convertRes = await request(app)
      .post(`/api/complaints/${primaryComplaintId}/convert`)
      .set("Authorization", `Bearer ${authOfficerToken}`)
      .send({ notes: conversionNote });

    expect(convertRes.status).toBe(201);
    const { fir, canonicalDataHash, blockchainPayload } = convertRes.body.data;
    createdFirIds.push(fir.firId);

    // Officer conversion response carries full FIR fields and exact canonical hash
    expect(fir.complainantIdNumber).toBe("AADHAAR-SENSITIVE-7744");
    expect(fir.accusedDetails).toBe("Suspect caller +919898989898 named Vikram");
    expect(fir.witnessDetails).toBe("Bank branch manager S. Iyer");
    expect(blockchainPayload.method).toBe("registerFIR");

    const recomputed = computeCanonicalFirHash({
      fir,
      status: "REGISTERED",
      isClosed: false,
      registeringOfficerWallet: authWallet,
      investigationTrail: [
        {
          previousStatus: null,
          newStatus: "REGISTERED",
          notes: conversionNote,
          evidenceSummary: null,
          evidenceRefs: null,
          officerWallet: authWallet,
        },
      ],
    });
    expect(canonicalDataHash).toBe(recomputed.dataHash);

    // Citizen /api/complaints/my shows linked FIR while still hiding sensitive complaint fields
    const myAfterConvert = await request(app)
      .get("/api/complaints/my")
      .set("Authorization", `Bearer ${citizen1Token}`);
    expect(myAfterConvert.status).toBe(200);
    expect(myAfterConvert.body.data.complaints[0].status).toBe("CONVERTED_TO_FIR");
    expect(myAfterConvert.body.data.complaints[0].fir.firId).toBe(fir.firId);
    expect(myAfterConvert.body.data.complaints[0]).not.toHaveProperty("accusedDetails");
    expect(myAfterConvert.body.data.complaints[0]).not.toHaveProperty("witnessDetails");
    expect(myAfterConvert.body.data.complaints[0]).not.toHaveProperty(
      "complainantIdNumber"
    );

    // Submit a second complaint and verify rejection updates citizen's rejectionReason safely
    const secondRes = await request(app)
      .post("/api/complaints")
      .set("Authorization", `Bearer ${citizen1Token}`)
      .send({
        complainantName: "Priya Nair",
        complainantPhone: "+919822222222",
        complainantAddress: "77 Church Street, Bengaluru",
        complainantIdNumber: "AADHAAR-SECOND-0001",
        incidentTitle: "Duplicate Filing Check",
        incidentDescription: "Duplicate test complaint to verify rejection workflow.",
        incidentCategory: "OTHER",
        incidentLocation: "Bengaluru",
        incidentDate: "2026-12-03T10:00:00Z",
        stationCode: "STN-CMP",
        accusedDetails: "Sensitive suspect note",
        witnessDetails: "Sensitive witness note",
      });
    rejectableComplaintId = secondRes.body.data.complaint.id;

    const rejectRes = await request(app)
      .patch(`/api/complaints/${rejectableComplaintId}/reject`)
      .set("Authorization", `Bearer ${authOfficerToken}`)
      .send({ rejectionReason: "Duplicate report already covered under active FIR." });
    expect(rejectRes.status).toBe(200);

    const citizenRejectedDetail = await request(app)
      .get(`/api/complaints/${rejectableComplaintId}`)
      .set("Authorization", `Bearer ${citizen1Token}`);
    expect(citizenRejectedDetail.status).toBe(200);
    expect(citizenRejectedDetail.body.data.complaint.status).toBe("REJECTED");
    expect(citizenRejectedDetail.body.data.complaint.rejectionReason).toBe(
      "Duplicate report already covered under active FIR."
    );
    expect(citizenRejectedDetail.body.data.complaint).not.toHaveProperty(
      "complainantIdNumber"
    );
    expect(citizenRejectedDetail.body.data.complaint).not.toHaveProperty(
      "accusedDetails"
    );
    expect(citizenRejectedDetail.body.data.complaint).not.toHaveProperty(
      "witnessDetails"
    );
  });
});
