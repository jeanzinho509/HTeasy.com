-- AlterTable
ALTER TABLE "users"
ADD COLUMN "marketing_emails_enabled" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "email_unsubscribe_tokens" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_unsubscribe_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_daily_usage" (
    "id" TEXT NOT NULL,
    "date_key" TEXT NOT NULL,
    "total_sent" INTEGER NOT NULL DEFAULT 0,
    "critical_sent" INTEGER NOT NULL DEFAULT 0,
    "transactional_sent" INTEGER NOT NULL DEFAULT 0,
    "marketing_sent" INTEGER NOT NULL DEFAULT 0,
    "marketing_blocked" INTEGER NOT NULL DEFAULT 0,
    "fallback_used" INTEGER NOT NULL DEFAULT 0,
    "warn_logged_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_daily_usage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "email_unsubscribe_tokens_user_id_key" ON "email_unsubscribe_tokens"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "email_unsubscribe_tokens_token_hash_key" ON "email_unsubscribe_tokens"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "email_daily_usage_date_key_key" ON "email_daily_usage"("date_key");

-- AddForeignKey
ALTER TABLE "email_unsubscribe_tokens" ADD CONSTRAINT "email_unsubscribe_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
