-- CreateEnum
CREATE TYPE "ComplaintStatus" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'CONVERTED_TO_FIR', 'REJECTED');

-- AlterTable
ALTER TABLE "FIR" ADD COLUMN     "complaintId" TEXT;

-- CreateTable
CREATE TABLE "Complaint" (
    "id" TEXT NOT NULL,
    "complaintNumber" TEXT NOT NULL,
    "citizenUserId" TEXT NOT NULL,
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
    "status" "ComplaintStatus" NOT NULL DEFAULT 'SUBMITTED',
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Complaint_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Complaint_complaintNumber_key" ON "Complaint"("complaintNumber");

-- CreateIndex
CREATE INDEX "Complaint_citizenUserId_idx" ON "Complaint"("citizenUserId");

-- CreateIndex
CREATE INDEX "Complaint_status_idx" ON "Complaint"("status");

-- CreateIndex
CREATE INDEX "Complaint_stationCode_idx" ON "Complaint"("stationCode");

-- CreateIndex
CREATE UNIQUE INDEX "FIR_complaintId_key" ON "FIR"("complaintId");

-- AddForeignKey
ALTER TABLE "FIR" ADD CONSTRAINT "FIR_complaintId_fkey" FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Complaint" ADD CONSTRAINT "Complaint_citizenUserId_fkey" FOREIGN KEY ("citizenUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
