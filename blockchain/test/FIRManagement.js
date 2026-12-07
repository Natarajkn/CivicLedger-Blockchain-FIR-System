const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

describe("FIRManagement", function () {
  const FIRStatus = {
    REGISTERED: 0n,
    UNDER_REVIEW: 1n,
    INVESTIGATION_IN_PROGRESS: 2n,
    EVIDENCE_COLLECTED: 3n,
    CHARGESHEET_FILED: 4n,
    CLOSED: 5n,
  };

  function sha256Hash(payload) {
    return ethers.sha256(ethers.toUtf8Bytes(JSON.stringify(payload)));
  }

  async function deployFixture() {
    const [admin, officer1, officer2, outsider] = await ethers.getSigners();
    const FIRManagement = await ethers.getContractFactory("FIRManagement");
    const firManagement = await FIRManagement.deploy();
    await firManagement.waitForDeployment();

    const sampleFirId = "FIR-2026-0001";
    const initialHash = sha256Hash({
      firId: sampleFirId,
      stationCode: "STN-101",
      category: "CYBER_FRAUD",
      version: 1,
    });

    return { firManagement, admin, officer1, officer2, outsider, sampleFirId, initialHash };
  }

  async function deployWithAuthorizedOfficerFixture() {
    const base = await deployFixture();
    await base.firManagement.connect(base.admin).authorizeOfficer(base.officer1.address);
    return base;
  }

  describe("Admin and Police Officer Authorization", function () {
    it("sets the contract deployer as admin and rejects non-admin officer management", async function () {
      const { firManagement, admin, officer1, outsider } = await loadFixture(deployFixture);

      expect(await firManagement.admin()).to.equal(admin.address);

      await expect(
        firManagement.connect(outsider).authorizeOfficer(officer1.address)
      )
        .to.be.revertedWithCustomError(firManagement, "UnauthorizedAdmin")
        .withArgs(outsider.address);

      await expect(
        firManagement.connect(outsider).revokeOfficer(officer1.address)
      )
        .to.be.revertedWithCustomError(firManagement, "UnauthorizedAdmin")
        .withArgs(outsider.address);
    });

    it("allows admin to authorize a police officer and rejects invalid/duplicate authorizations", async function () {
      const { firManagement, admin, officer1 } = await loadFixture(deployFixture);

      await expect(
        firManagement.connect(admin).authorizeOfficer(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(firManagement, "InvalidAddress");

      await expect(firManagement.connect(admin).authorizeOfficer(officer1.address))
        .to.emit(firManagement, "OfficerAuthorized")
        .withArgs(officer1.address, admin.address);

      expect(await firManagement.authorizedOfficers(officer1.address)).to.equal(true);

      await expect(
        firManagement.connect(admin).authorizeOfficer(officer1.address)
      )
        .to.be.revertedWithCustomError(firManagement, "OfficerAlreadyAuthorized")
        .withArgs(officer1.address);
    });

    it("allows admin to revoke an authorized police officer and blocks subsequent actions", async function () {
      const { firManagement, admin, officer1, sampleFirId, initialHash } =
        await loadFixture(deployWithAuthorizedOfficerFixture);

      await expect(
        firManagement.connect(admin).revokeOfficer(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(firManagement, "InvalidAddress");

      await expect(firManagement.connect(admin).revokeOfficer(officer1.address))
        .to.emit(firManagement, "OfficerRevoked")
        .withArgs(officer1.address, admin.address);

      expect(await firManagement.authorizedOfficers(officer1.address)).to.equal(false);

      await expect(
        firManagement.connect(admin).revokeOfficer(officer1.address)
      )
        .to.be.revertedWithCustomError(firManagement, "OfficerNotAuthorized")
        .withArgs(officer1.address);

      await expect(
        firManagement.connect(officer1).registerFIR(sampleFirId, initialHash)
      )
        .to.be.revertedWithCustomError(firManagement, "UnauthorizedOfficer")
        .withArgs(officer1.address);
    });
  });

  describe("FIR Registration", function () {
    it("allows an authorized officer to register a new FIR and emits FIRRegistered", async function () {
      const { firManagement, officer1, sampleFirId, initialHash } = await loadFixture(
        deployWithAuthorizedOfficerFixture
      );

      await expect(
        firManagement.connect(officer1).registerFIR(sampleFirId, initialHash)
      )
        .to.emit(firManagement, "FIRRegistered")
        .withArgs(sampleFirId, initialHash, officer1.address, anyValue);

      const record = await firManagement.getFIR(sampleFirId);
      expect(record.id).to.equal(sampleFirId);
      expect(record.dataHash).to.equal(initialHash);
      expect(record.status).to.equal(FIRStatus.REGISTERED);
      expect(record.registeredAt).to.be.gt(0n);
      expect(record.updatedAt).to.equal(record.registeredAt);
      expect(record.registeredBy).to.equal(officer1.address);
      expect(record.updatedBy).to.equal(officer1.address);
      expect(record.isClosed).to.equal(false);
    });

    it("rejects empty FIR IDs and zero hashes", async function () {
      const { firManagement, officer1, sampleFirId, initialHash } = await loadFixture(
        deployWithAuthorizedOfficerFixture
      );

      await expect(
        firManagement.connect(officer1).registerFIR("", initialHash)
      ).to.be.revertedWithCustomError(firManagement, "EmptyFIRId");

      await expect(
        firManagement.connect(officer1).registerFIR(sampleFirId, ethers.ZeroHash)
      ).to.be.revertedWithCustomError(firManagement, "ZeroDataHash");
    });

    it("rejects duplicate FIR registration", async function () {
      const { firManagement, officer1, sampleFirId, initialHash } = await loadFixture(
        deployWithAuthorizedOfficerFixture
      );

      await firManagement.connect(officer1).registerFIR(sampleFirId, initialHash);

      const anotherHash = sha256Hash({ firId: sampleFirId, version: 2 });
      await expect(
        firManagement.connect(officer1).registerFIR(sampleFirId, anotherHash)
      )
        .to.be.revertedWithCustomError(firManagement, "DuplicateFIR")
        .withArgs(sampleFirId);
    });

    it("rejects FIR registration from unauthorized wallets (including non-officer admin)", async function () {
      const { firManagement, admin, outsider, sampleFirId, initialHash } = await loadFixture(
        deployWithAuthorizedOfficerFixture
      );

      await expect(
        firManagement.connect(outsider).registerFIR(sampleFirId, initialHash)
      )
        .to.be.revertedWithCustomError(firManagement, "UnauthorizedOfficer")
        .withArgs(outsider.address);

      await expect(
        firManagement.connect(admin).registerFIR(sampleFirId, initialHash)
      )
        .to.be.revertedWithCustomError(firManagement, "UnauthorizedOfficer")
        .withArgs(admin.address);
    });
  });

  describe("FIR Status Updates", function () {
    it("allows authorized officers to progress through all valid active status transitions", async function () {
      const { firManagement, admin, officer1, officer2, sampleFirId, initialHash } =
        await loadFixture(deployWithAuthorizedOfficerFixture);

      await firManagement.connect(admin).authorizeOfficer(officer2.address);
      await firManagement.connect(officer1).registerFIR(sampleFirId, initialHash);

      const stages = [
        { from: FIRStatus.REGISTERED, to: FIRStatus.UNDER_REVIEW, signer: officer1, version: 2 },
        {
          from: FIRStatus.UNDER_REVIEW,
          to: FIRStatus.INVESTIGATION_IN_PROGRESS,
          signer: officer2,
          version: 3,
        },
        {
          from: FIRStatus.INVESTIGATION_IN_PROGRESS,
          to: FIRStatus.EVIDENCE_COLLECTED,
          signer: officer2,
          version: 4,
        },
        {
          from: FIRStatus.EVIDENCE_COLLECTED,
          to: FIRStatus.CHARGESHEET_FILED,
          signer: officer1,
          version: 5,
        },
      ];

      let previousUpdatedAt = (await firManagement.getFIR(sampleFirId)).updatedAt;

      for (const stage of stages) {
        await time.increase(10);
        const nextHash = sha256Hash({ firId: sampleFirId, version: stage.version });

        await expect(
          firManagement
            .connect(stage.signer)
            .updateFIRStatus(sampleFirId, stage.to, nextHash)
        )
          .to.emit(firManagement, "FIRStatusUpdated")
          .withArgs(
            sampleFirId,
            stage.from,
            stage.to,
            nextHash,
            stage.signer.address,
            anyValue
          );

        const record = await firManagement.getFIR(sampleFirId);
        expect(record.status).to.equal(stage.to);
        expect(record.dataHash).to.equal(nextHash);
        expect(record.registeredBy).to.equal(officer1.address);
        expect(record.updatedBy).to.equal(stage.signer.address);
        expect(record.updatedAt).to.be.gt(previousUpdatedAt);
        expect(record.isClosed).to.equal(false);

        previousUpdatedAt = record.updatedAt;
      }
    });

    it("rejects invalid status transitions, skipped stages, backward transitions, and direct CLOSED updates", async function () {
      const { firManagement, officer1, sampleFirId, initialHash } = await loadFixture(
        deployWithAuthorizedOfficerFixture
      );

      await firManagement.connect(officer1).registerFIR(sampleFirId, initialHash);
      const hashV2 = sha256Hash({ firId: sampleFirId, version: 2 });

      // Skip stage: REGISTERED -> INVESTIGATION_IN_PROGRESS
      await expect(
        firManagement
          .connect(officer1)
          .updateFIRStatus(sampleFirId, FIRStatus.INVESTIGATION_IN_PROGRESS, hashV2)
      )
        .to.be.revertedWithCustomError(firManagement, "InvalidStatusTransition")
        .withArgs(sampleFirId, FIRStatus.REGISTERED, FIRStatus.INVESTIGATION_IN_PROGRESS);

      // Same status: REGISTERED -> REGISTERED
      await expect(
        firManagement
          .connect(officer1)
          .updateFIRStatus(sampleFirId, FIRStatus.REGISTERED, hashV2)
      )
        .to.be.revertedWithCustomError(firManagement, "InvalidStatusTransition")
        .withArgs(sampleFirId, FIRStatus.REGISTERED, FIRStatus.REGISTERED);

      // Direct CLOSED via updateFIRStatus must use closeFIR
      await expect(
        firManagement
          .connect(officer1)
          .updateFIRStatus(sampleFirId, FIRStatus.CLOSED, hashV2)
      )
        .to.be.revertedWithCustomError(firManagement, "InvalidStatusTransition")
        .withArgs(sampleFirId, FIRStatus.REGISTERED, FIRStatus.CLOSED);

      // Advance validly to UNDER_REVIEW, then attempt backward transition to REGISTERED
      await firManagement
        .connect(officer1)
        .updateFIRStatus(sampleFirId, FIRStatus.UNDER_REVIEW, hashV2);

      const hashV3 = sha256Hash({ firId: sampleFirId, version: 3 });
      await expect(
        firManagement
          .connect(officer1)
          .updateFIRStatus(sampleFirId, FIRStatus.REGISTERED, hashV3)
      )
        .to.be.revertedWithCustomError(firManagement, "InvalidStatusTransition")
        .withArgs(sampleFirId, FIRStatus.UNDER_REVIEW, FIRStatus.REGISTERED);
    });

    it("rejects status updates from unauthorized wallets, for unknown FIRs, or with zero hashes", async function () {
      const { firManagement, officer1, outsider, sampleFirId, initialHash } =
        await loadFixture(deployWithAuthorizedOfficerFixture);

      await firManagement.connect(officer1).registerFIR(sampleFirId, initialHash);
      const hashV2 = sha256Hash({ firId: sampleFirId, version: 2 });

      await expect(
        firManagement
          .connect(outsider)
          .updateFIRStatus(sampleFirId, FIRStatus.UNDER_REVIEW, hashV2)
      )
        .to.be.revertedWithCustomError(firManagement, "UnauthorizedOfficer")
        .withArgs(outsider.address);

      await expect(
        firManagement
          .connect(officer1)
          .updateFIRStatus("FIR-UNKNOWN", FIRStatus.UNDER_REVIEW, hashV2)
      )
        .to.be.revertedWithCustomError(firManagement, "FIRNotFound")
        .withArgs("FIR-UNKNOWN");

      await expect(
        firManagement
          .connect(officer1)
          .updateFIRStatus(sampleFirId, FIRStatus.UNDER_REVIEW, ethers.ZeroHash)
      ).to.be.revertedWithCustomError(firManagement, "ZeroDataHash");
    });
  });

  describe("FIR Closure", function () {
    it("allows an authorized officer to close an active FIR, marks it closed, and blocks further edits", async function () {
      const { firManagement, officer1, sampleFirId, initialHash } = await loadFixture(
        deployWithAuthorizedOfficerFixture
      );

      await firManagement.connect(officer1).registerFIR(sampleFirId, initialHash);

      const reviewHash = sha256Hash({ firId: sampleFirId, version: 2 });
      await firManagement
        .connect(officer1)
        .updateFIRStatus(sampleFirId, FIRStatus.UNDER_REVIEW, reviewHash);

      const finalHash = sha256Hash({ firId: sampleFirId, version: 3, outcome: "RESOLVED" });
      await time.increase(10);

      await expect(firManagement.connect(officer1).closeFIR(sampleFirId, finalHash))
        .to.emit(firManagement, "FIRClosed")
        .withArgs(sampleFirId, finalHash, officer1.address, anyValue);

      const record = await firManagement.getFIR(sampleFirId);
      expect(record.status).to.equal(FIRStatus.CLOSED);
      expect(record.dataHash).to.equal(finalHash);
      expect(record.isClosed).to.equal(true);
      expect(record.updatedBy).to.equal(officer1.address);

      await expect(
        firManagement.connect(officer1).closeFIR(sampleFirId, finalHash)
      )
        .to.be.revertedWithCustomError(firManagement, "FIRAlreadyClosed")
        .withArgs(sampleFirId);

      await expect(
        firManagement
          .connect(officer1)
          .updateFIRStatus(
            sampleFirId,
            FIRStatus.INVESTIGATION_IN_PROGRESS,
            sha256Hash({ firId: sampleFirId, version: 4 })
          )
      )
        .to.be.revertedWithCustomError(firManagement, "FIRAlreadyClosed")
        .withArgs(sampleFirId);
    });

    it("rejects FIR closure from unauthorized wallets", async function () {
      const { firManagement, officer1, outsider, sampleFirId, initialHash } =
        await loadFixture(deployWithAuthorizedOfficerFixture);

      await firManagement.connect(officer1).registerFIR(sampleFirId, initialHash);
      const finalHash = sha256Hash({ firId: sampleFirId, version: 2, outcome: "CLOSED" });

      await expect(
        firManagement.connect(outsider).closeFIR(sampleFirId, finalHash)
      )
        .to.be.revertedWithCustomError(firManagement, "UnauthorizedOfficer")
        .withArgs(outsider.address);
    });
  });

  describe("Record Hash Verification", function () {
    it("verifies matching canonical SHA-256 record hashes and rejects tampered or stale hashes", async function () {
      const { firManagement, officer1, sampleFirId, initialHash } = await loadFixture(
        deployWithAuthorizedOfficerFixture
      );

      await firManagement.connect(officer1).registerFIR(sampleFirId, initialHash);

      expect(await firManagement.verifyRecordHash(sampleFirId, initialHash)).to.equal(true);

      const tamperedHash = sha256Hash({
        firId: sampleFirId,
        stationCode: "STN-999",
        category: "CYBER_FRAUD",
        version: 1,
      });
      expect(await firManagement.verifyRecordHash(sampleFirId, tamperedHash)).to.equal(false);

      const updatedHash = sha256Hash({
        firId: sampleFirId,
        stationCode: "STN-101",
        category: "CYBER_FRAUD",
        version: 2,
      });
      await firManagement
        .connect(officer1)
        .updateFIRStatus(sampleFirId, FIRStatus.UNDER_REVIEW, updatedHash);

      expect(await firManagement.verifyRecordHash(sampleFirId, initialHash)).to.equal(false);
      expect(await firManagement.verifyRecordHash(sampleFirId, updatedHash)).to.equal(true);
    });
  });
});
