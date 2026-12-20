/*
  Warnings:

  - A unique constraint covering the columns `[supabase_user_id]` on the table `users` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[phone]` on the table `users` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[document_number_hash]` on the table `users` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "SellerApplicationStatus" AS ENUM ('NONE', 'ONBOARDING_PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "SensitiveChangeType" AS ENUM ('EMAIL', 'PHONE');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "document_number_hash" TEXT,
ADD COLUMN     "seller_status" "SellerApplicationStatus" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "supabase_user_id" TEXT,
ADD COLUMN     "wants_to_sell" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "withdrawal_locked_until" TIMESTAMP(3),
ALTER COLUMN "password_hash" DROP NOT NULL;

-- CreateTable
CREATE TABLE "seller_applications" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "store_name" TEXT NOT NULL,
    "store_description" TEXT NOT NULL,
    "business_phone" TEXT NOT NULL,
    "business_address" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'Haiti',
    "document_type" TEXT,
    "document_last4" TEXT,
    "status" "SellerApplicationStatus" NOT NULL DEFAULT 'UNDER_REVIEW',
    "rejection_reason" TEXT,
    "reviewed_by_id" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seller_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sensitive_change_requests" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" "SensitiveChangeType" NOT NULL,
    "old_value" TEXT,
    "new_value" TEXT NOT NULL,
    "old_channel_code_hash" TEXT,
    "new_channel_code_hash" TEXT NOT NULL,
    "old_channel_verified_at" TIMESTAMP(3),
    "new_channel_verified_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sensitive_change_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "seller_applications_user_id_key" ON "seller_applications"("user_id");

-- CreateIndex
CREATE INDEX "seller_applications_status_submitted_at_idx" ON "seller_applications"("status", "submitted_at");

-- CreateIndex
CREATE INDEX "sensitive_change_requests_user_id_type_completed_at_idx" ON "sensitive_change_requests"("user_id", "type", "completed_at");

-- CreateIndex
CREATE UNIQUE INDEX "users_supabase_user_id_key" ON "users"("supabase_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "users_document_number_hash_key" ON "users"("document_number_hash");

-- AddForeignKey
ALTER TABLE "seller_applications" ADD CONSTRAINT "seller_applications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_applications" ADD CONSTRAINT "seller_applications_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sensitive_change_requests" ADD CONSTRAINT "sensitive_change_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
