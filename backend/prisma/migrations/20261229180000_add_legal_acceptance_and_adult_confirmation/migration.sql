-- Block 7: Legal acceptance, minimum age confirmation, and TERMS_ACCEPTED audit action
-- Neon-safe additive migration (no new tables, no role changes)

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'TERMS_ACCEPTED';

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "terms_accepted_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "terms_version" TEXT,
  ADD COLUMN IF NOT EXISTS "privacy_policy_version" TEXT,
  ADD COLUMN IF NOT EXISTS "is_adult_confirmed" BOOLEAN NOT NULL DEFAULT false;
