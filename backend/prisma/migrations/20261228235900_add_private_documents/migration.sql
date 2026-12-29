-- CreateEnum
CREATE TYPE "PrivateDocumentPurpose" AS ENUM ('KYC_ID', 'KYC_SELFIE', 'PROOF_OF_ADDRESS', 'DISPUTE_EVIDENCE');

-- CreateEnum
CREATE TYPE "DocumentScanStatus" AS ENUM ('CLEAN', 'QUARANTINED', 'SCAN_SKIPPED_DEV');

-- CreateTable
CREATE TABLE "private_documents" (
    "id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "purpose" "PrivateDocumentPurpose" NOT NULL,
    "storage_provider" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "scan_status" "DocumentScanStatus" NOT NULL DEFAULT 'CLEAN',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "private_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "private_documents_owner_id_created_at_idx" ON "private_documents"("owner_id", "created_at");

-- CreateIndex
CREATE INDEX "private_documents_purpose_created_at_idx" ON "private_documents"("purpose", "created_at");

-- AddForeignKey
ALTER TABLE "private_documents" ADD CONSTRAINT "private_documents_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
