-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'POLICE_OFFICER', 'CITIZEN');

-- CreateEnum
CREATE TYPE "FIRStatus" AS ENUM ('REGISTERED', 'UNDER_REVIEW', 'INVESTIGATION_IN_PROGRESS', 'EVIDENCE_COLLECTED', 'CHARGESHEET_FILED', 'CLOSED');

-- CreateEnum
CREATE TYPE "ChainSyncStatus" AS ENUM ('PENDING', 'CONFIRMED', 'FAILED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'CITIZEN',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfficerProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "badgeNumber" TEXT NOT NULL,
    "rank" TEXT NOT NULL,
    "stationName" TEXT NOT NULL,
    "stationCode" TEXT NOT NULL,
    "walletAddress" TEXT NOT NULL,
    "isChainAuthorized" BOOLEAN NOT NULL DEFAULT false,
    "authorizedTxHash" TEXT,
    "revokedTxHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfficerProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FIR" (
    "id" TEXT NOT NULL,
    "firId" TEXT NOT NULL,
    "complainantName" TEXT NOT NULL,
    "complainantPhone" TEXT NOT NULL,
    "complainantEmail" TEXT,
    "complainantAddress" TEXT NOT NULL,
    "complainantIdNumber" TEXT,
    "incidentTitle" TEXT NOT NULL,
    "incidentDescription" TEXT NOT NULL,
    "incidentCategory" TEXT NOT NULL,
    "incidentLocation" TEXT NOT NULL,
    "incidentDate" TIMESTAMP(3) NOT NULL,
    "stationCode" TEXT NOT NULL,
    "accusedDetails" TEXT,
    "witnessDetails" TEXT,
    "status" "FIRStatus" NOT NULL DEFAULT 'REGISTERED',
    "currentDataHash" TEXT NOT NULL,
    "registerTxHash" TEXT,
    "closeTxHash" TEXT,
    "chainSyncStatus" "ChainSyncStatus" NOT NULL DEFAULT 'PENDING',
    "isClosed" BOOLEAN NOT NULL DEFAULT false,
    "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdByUserId" TEXT,
    "registeringOfficerId" TEXT NOT NULL,

    CONSTRAINT "FIR_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvestigationRecord" (
    "id" TEXT NOT NULL,
    "firRecordId" TEXT NOT NULL,
    "officerId" TEXT NOT NULL,
    "previousStatus" "FIRStatus",
    "newStatus" "FIRStatus" NOT NULL,
    "notes" TEXT NOT NULL,
    "evidenceSummary" TEXT,
    "evidenceRefs" JSONB,
    "canonicalDataHash" TEXT NOT NULL,
    "txHash" TEXT,
    "blockNumber" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvestigationRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_idx" ON "User"("role");

-- CreateIndex
CREATE UNIQUE INDEX "OfficerProfile_userId_key" ON "OfficerProfile"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "OfficerProfile_badgeNumber_key" ON "OfficerProfile"("badgeNumber");

-- CreateIndex
CREATE UNIQUE INDEX "OfficerProfile_walletAddress_key" ON "OfficerProfile"("walletAddress");

-- CreateIndex
CREATE INDEX "OfficerProfile_stationCode_idx" ON "OfficerProfile"("stationCode");

-- CreateIndex
CREATE INDEX "OfficerProfile_walletAddress_idx" ON "OfficerProfile"("walletAddress");

-- CreateIndex
CREATE UNIQUE INDEX "FIR_firId_key" ON "FIR"("firId");

-- CreateIndex
CREATE INDEX "FIR_status_idx" ON "FIR"("status");

-- CreateIndex
CREATE INDEX "FIR_stationCode_idx" ON "FIR"("stationCode");

-- CreateIndex
CREATE INDEX "FIR_registeringOfficerId_idx" ON "FIR"("registeringOfficerId");

-- CreateIndex
CREATE INDEX "FIR_createdByUserId_idx" ON "FIR"("createdByUserId");

-- CreateIndex
CREATE INDEX "InvestigationRecord_firRecordId_idx" ON "InvestigationRecord"("firRecordId");

-- CreateIndex
CREATE INDEX "InvestigationRecord_officerId_idx" ON "InvestigationRecord"("officerId");

-- CreateIndex
CREATE INDEX "InvestigationRecord_newStatus_idx" ON "InvestigationRecord"("newStatus");

-- AddForeignKey
ALTER TABLE "OfficerProfile" ADD CONSTRAINT "OfficerProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FIR" ADD CONSTRAINT "FIR_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FIR" ADD CONSTRAINT "FIR_registeringOfficerId_fkey" FOREIGN KEY ("registeringOfficerId") REFERENCES "OfficerProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestigationRecord" ADD CONSTRAINT "InvestigationRecord_firRecordId_fkey" FOREIGN KEY ("firRecordId") REFERENCES "FIR"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestigationRecord" ADD CONSTRAINT "InvestigationRecord_officerId_fkey" FOREIGN KEY ("officerId") REFERENCES "OfficerProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
