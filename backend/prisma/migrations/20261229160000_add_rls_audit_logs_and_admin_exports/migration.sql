-- Block 6 (Security): AuditLog, AdminDataExport, User.anonymized_at & 100% RLS Coverage
-- Neon-compatible migration: strictly table DDL and row-level policies (see backend/docs/neon-rls-role-setup.sql for runtime role setup).

-- 1. Create enums
CREATE TYPE "AuditAction" AS ENUM (
    'LOGIN_SUCCESS',
    'LOGIN_FAILED',
    'LOGOUT',
    'PASSWORD_CHANGED',
    'PASSWORD_RESET_COMPLETED',
    'SENSITIVE_CONTACT_CHANGED',
    'MFA_ENROLLED',
    'MFA_UNENROLLED',
    'USER_ROLE_CHANGED',
    'USER_STATUS_CHANGED',
    'SELLER_APPLICATION_REVIEWED',
    'WITHDRAWAL_REQUESTED',
    'WITHDRAWAL_REVIEWED',
    'REFUND_REQUESTED',
    'REFUND_REVIEWED',
    'PRIVATE_DOCUMENT_ACCESSED',
    'USER_DATA_EXPORTED',
    'ADMIN_DATA_EXPORTED',
    'ACCOUNT_DELETED_ANONYMIZED'
);

CREATE TYPE "AdminExportScope" AS ENUM (
    'ORDERS_SUMMARY',
    'WITHDRAWALS_SUMMARY',
    'AUDIT_LOGS'
);

CREATE TYPE "AdminExportFormat" AS ENUM (
    'JSON',
    'CSV'
);

-- 2. Add anonymized_at to users
ALTER TABLE "users" ADD COLUMN "anonymized_at" TIMESTAMP(3);

-- 3. Create audit_logs table
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actor_id" TEXT,
    "actor_role" TEXT,
    "action" "AuditAction" NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT,
    "ip_hash" TEXT,
    "user_agent" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "audit_logs_actor_id_created_at_idx" ON "audit_logs"("actor_id", "created_at");
CREATE INDEX "audit_logs_action_created_at_idx" ON "audit_logs"("action", "created_at");
CREATE INDEX "audit_logs_target_type_target_id_idx" ON "audit_logs"("target_type", "target_id");

ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey"
    FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 4. Create admin_data_exports table
CREATE TABLE "admin_data_exports" (
    "id" TEXT NOT NULL,
    "requested_by_id" TEXT NOT NULL,
    "scope" "AdminExportScope" NOT NULL,
    "format" "AdminExportFormat" NOT NULL DEFAULT 'JSON',
    "token_hash" TEXT NOT NULL,
    "record_count" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "downloaded_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_data_exports_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "admin_data_exports_token_hash_key" ON "admin_data_exports"("token_hash");
CREATE INDEX "admin_data_exports_requested_by_id_created_at_idx" ON "admin_data_exports"("requested_by_id", "created_at");
CREATE INDEX "admin_data_exports_expires_at_idx" ON "admin_data_exports"("expires_at");

ALTER TABLE "admin_data_exports" ADD CONSTRAINT "admin_data_exports_requested_by_id_fkey"
    FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- =============================================================================
-- 5. Enable Row-Level Security (RLS) on 100% of tables (32/32) with fail-closed policies
-- Context variables (set via set_config(..., true) inside transactions):
--   app.current_user_id   -> authenticated User.id
--   app.current_user_role -> BUYER | SELLER | ADMIN
--   app.rls_bypass        -> 'true' strictly for system flows (auth/webhooks/anonymization)
-- =============================================================================

-- --- A. Public Catalog Tables ---

ALTER TABLE "categories" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "categories_public_select" ON "categories";
CREATE POLICY "categories_public_select" ON "categories"
    FOR SELECT USING (true);
DROP POLICY IF EXISTS "categories_admin_write" ON "categories";
CREATE POLICY "categories_admin_write" ON "categories"
    FOR ALL
    USING (
        current_setting('app.rls_bypass', true) = 'true'
        OR current_setting('app.current_user_role', true) = 'ADMIN'
    )
    WITH CHECK (
        current_setting('app.rls_bypass', true) = 'true'
        OR current_setting('app.current_user_role', true) = 'ADMIN'
    );

ALTER TABLE "products" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "products_select_policy" ON "products";
CREATE POLICY "products_select_policy" ON "products"
    FOR SELECT USING (
        "active" = true
        OR "seller_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );
DROP POLICY IF EXISTS "products_write_policy" ON "products";
CREATE POLICY "products_write_policy" ON "products"
    FOR ALL
    USING (
        "seller_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "seller_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "product_images" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "product_images_select_policy" ON "product_images";
CREATE POLICY "product_images_select_policy" ON "product_images"
    FOR SELECT USING (
        current_setting('app.rls_bypass', true) = 'true'
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR EXISTS (
            SELECT 1 FROM "products" p
            WHERE p."id" = "product_images"."product_id"
              AND (p."active" = true OR p."seller_id" = NULLIF(current_setting('app.current_user_id', true), ''))
        )
    );
DROP POLICY IF EXISTS "product_images_write_policy" ON "product_images";
CREATE POLICY "product_images_write_policy" ON "product_images"
    FOR ALL
    USING (
        current_setting('app.rls_bypass', true) = 'true'
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR EXISTS (
            SELECT 1 FROM "products" p
            WHERE p."id" = "product_images"."product_id"
              AND p."seller_id" = NULLIF(current_setting('app.current_user_id', true), '')
        )
    )
    WITH CHECK (
        current_setting('app.rls_bypass', true) = 'true'
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR EXISTS (
            SELECT 1 FROM "products" p
            WHERE p."id" = "product_images"."product_id"
              AND p."seller_id" = NULLIF(current_setting('app.current_user_id', true), '')
        )
    );

ALTER TABLE "reviews" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "reviews_public_select" ON "reviews";
CREATE POLICY "reviews_public_select" ON "reviews"
    FOR SELECT USING (true);
DROP POLICY IF EXISTS "reviews_write_policy" ON "reviews";
CREATE POLICY "reviews_write_policy" ON "reviews"
    FOR ALL
    USING (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "review_media" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "review_media_public_select" ON "review_media";
CREATE POLICY "review_media_public_select" ON "review_media"
    FOR SELECT USING (true);
DROP POLICY IF EXISTS "review_media_write_policy" ON "review_media";
CREATE POLICY "review_media_write_policy" ON "review_media"
    FOR ALL
    USING (
        current_setting('app.rls_bypass', true) = 'true'
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR EXISTS (
            SELECT 1 FROM "reviews" r
            WHERE r."id" = "review_media"."review_id"
              AND r."user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        )
    )
    WITH CHECK (
        current_setting('app.rls_bypass', true) = 'true'
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR EXISTS (
            SELECT 1 FROM "reviews" r
            WHERE r."id" = "review_media"."review_id"
              AND r."user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        )
    );

-- --- B. Private User-Owned Tables ---

ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "users_owner_or_admin" ON "users";
CREATE POLICY "users_owner_or_admin" ON "users"
    FOR ALL
    USING (
        "id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "addresses" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "addresses_owner_or_admin" ON "addresses";
CREATE POLICY "addresses_owner_or_admin" ON "addresses"
    FOR ALL
    USING (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "carts" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "carts_owner_or_admin" ON "carts";
CREATE POLICY "carts_owner_or_admin" ON "carts"
    FOR ALL
    USING (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "cart_items" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "cart_items_owner_or_admin" ON "cart_items";
CREATE POLICY "cart_items_owner_or_admin" ON "cart_items"
    FOR ALL
    USING (
        current_setting('app.rls_bypass', true) = 'true'
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR EXISTS (
            SELECT 1 FROM "carts" c
            WHERE c."id" = "cart_items"."cart_id"
              AND c."user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        )
    )
    WITH CHECK (
        current_setting('app.rls_bypass', true) = 'true'
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR EXISTS (
            SELECT 1 FROM "carts" c
            WHERE c."id" = "cart_items"."cart_id"
              AND c."user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        )
    );

ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "notifications_owner_or_admin" ON "notifications";
CREATE POLICY "notifications_owner_or_admin" ON "notifications"
    FOR ALL
    USING (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "private_documents" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "private_documents_owner_or_admin" ON "private_documents";
CREATE POLICY "private_documents_owner_or_admin" ON "private_documents"
    FOR ALL
    USING (
        "owner_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "owner_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "sensitive_change_requests" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sensitive_change_requests_owner_or_admin" ON "sensitive_change_requests";
CREATE POLICY "sensitive_change_requests_owner_or_admin" ON "sensitive_change_requests"
    FOR ALL
    USING (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "seller_applications" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "seller_applications_owner_or_admin" ON "seller_applications";
CREATE POLICY "seller_applications_owner_or_admin" ON "seller_applications"
    FOR ALL
    USING (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "payout_accounts" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "payout_accounts_owner_or_admin" ON "payout_accounts";
CREATE POLICY "payout_accounts_owner_or_admin" ON "payout_accounts"
    FOR ALL
    USING (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "withdrawal_requests" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "withdrawal_requests_seller_or_admin" ON "withdrawal_requests";
CREATE POLICY "withdrawal_requests_seller_or_admin" ON "withdrawal_requests"
    FOR ALL
    USING (
        "seller_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "seller_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "seller_wallets" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "seller_wallets_owner_or_admin" ON "seller_wallets";
CREATE POLICY "seller_wallets_owner_or_admin" ON "seller_wallets"
    FOR ALL
    USING (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "escrow_entries" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "escrow_entries_seller_or_admin" ON "escrow_entries";
CREATE POLICY "escrow_entries_seller_or_admin" ON "escrow_entries"
    FOR ALL
    USING (
        "seller_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "seller_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "email_unsubscribe_tokens" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "email_unsubscribe_tokens_owner_or_admin" ON "email_unsubscribe_tokens";
CREATE POLICY "email_unsubscribe_tokens_owner_or_admin" ON "email_unsubscribe_tokens"
    FOR ALL
    USING (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "password_reset_tokens" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "password_reset_tokens_owner_or_admin" ON "password_reset_tokens";
CREATE POLICY "password_reset_tokens_owner_or_admin" ON "password_reset_tokens"
    FOR ALL
    USING (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "email_verification_codes" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "email_verification_codes_owner_or_admin" ON "email_verification_codes";
CREATE POLICY "email_verification_codes_owner_or_admin" ON "email_verification_codes"
    FOR ALL
    USING (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

-- --- C. Shared Order / Payment / Shipment / Refund Tables ---

ALTER TABLE "orders" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "orders_participant_or_admin" ON "orders";
CREATE POLICY "orders_participant_or_admin" ON "orders"
    FOR ALL
    USING (
        "buyer_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
        OR EXISTS (
            SELECT 1
            FROM "order_items" oi
            JOIN "products" p ON p."id" = oi."product_id"
            WHERE oi."order_id" = "orders"."id"
              AND p."seller_id" = NULLIF(current_setting('app.current_user_id', true), '')
        )
    )
    WITH CHECK (
        "buyer_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
        OR EXISTS (
            SELECT 1
            FROM "order_items" oi
            JOIN "products" p ON p."id" = oi."product_id"
            WHERE oi."order_id" = "orders"."id"
              AND p."seller_id" = NULLIF(current_setting('app.current_user_id', true), '')
        )
    );

ALTER TABLE "order_items" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "order_items_participant_or_admin" ON "order_items";
CREATE POLICY "order_items_participant_or_admin" ON "order_items"
    FOR ALL
    USING (
        current_setting('app.rls_bypass', true) = 'true'
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR EXISTS (
            SELECT 1 FROM "orders" o
            WHERE o."id" = "order_items"."order_id"
              AND o."buyer_id" = NULLIF(current_setting('app.current_user_id', true), '')
        )
        OR EXISTS (
            SELECT 1 FROM "products" p
            WHERE p."id" = "order_items"."product_id"
              AND p."seller_id" = NULLIF(current_setting('app.current_user_id', true), '')
        )
    )
    WITH CHECK (
        current_setting('app.rls_bypass', true) = 'true'
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR EXISTS (
            SELECT 1 FROM "orders" o
            WHERE o."id" = "order_items"."order_id"
              AND o."buyer_id" = NULLIF(current_setting('app.current_user_id', true), '')
        )
    );

ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "payments_participant_or_admin" ON "payments";
CREATE POLICY "payments_participant_or_admin" ON "payments"
    FOR ALL
    USING (
        current_setting('app.rls_bypass', true) = 'true'
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR EXISTS (
            SELECT 1 FROM "orders" o
            WHERE o."id" = "payments"."order_id"
              AND (
                  o."buyer_id" = NULLIF(current_setting('app.current_user_id', true), '')
                  OR EXISTS (
                      SELECT 1
                      FROM "order_items" oi
                      JOIN "products" p ON p."id" = oi."product_id"
                      WHERE oi."order_id" = o."id"
                        AND p."seller_id" = NULLIF(current_setting('app.current_user_id', true), '')
                  )
              )
        )
    )
    WITH CHECK (
        current_setting('app.rls_bypass', true) = 'true'
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR EXISTS (
            SELECT 1 FROM "orders" o
            WHERE o."id" = "payments"."order_id"
              AND o."buyer_id" = NULLIF(current_setting('app.current_user_id', true), '')
        )
    );

ALTER TABLE "shipments" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "shipments_participant_or_admin" ON "shipments";
CREATE POLICY "shipments_participant_or_admin" ON "shipments"
    FOR ALL
    USING (
        current_setting('app.rls_bypass', true) = 'true'
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR EXISTS (
            SELECT 1 FROM "orders" o
            WHERE o."id" = "shipments"."order_id"
              AND (
                  o."buyer_id" = NULLIF(current_setting('app.current_user_id', true), '')
                  OR EXISTS (
                      SELECT 1
                      FROM "order_items" oi
                      JOIN "products" p ON p."id" = oi."product_id"
                      WHERE oi."order_id" = o."id"
                        AND p."seller_id" = NULLIF(current_setting('app.current_user_id', true), '')
                  )
              )
        )
    )
    WITH CHECK (
        current_setting('app.rls_bypass', true) = 'true'
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR EXISTS (
            SELECT 1 FROM "orders" o
            WHERE o."id" = "shipments"."order_id"
              AND EXISTS (
                  SELECT 1
                  FROM "order_items" oi
                  JOIN "products" p ON p."id" = oi."product_id"
                  WHERE oi."order_id" = o."id"
                    AND p."seller_id" = NULLIF(current_setting('app.current_user_id', true), '')
              )
        )
    );

ALTER TABLE "refund_requests" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "refund_requests_participant_or_admin" ON "refund_requests";
CREATE POLICY "refund_requests_participant_or_admin" ON "refund_requests"
    FOR ALL
    USING (
        "requested_by_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
        OR EXISTS (
            SELECT 1
            FROM "orders" o
            JOIN "order_items" oi ON oi."order_id" = o."id"
            JOIN "products" p ON p."id" = oi."product_id"
            WHERE o."id" = "refund_requests"."order_id"
              AND p."seller_id" = NULLIF(current_setting('app.current_user_id', true), '')
        )
    )
    WITH CHECK (
        "requested_by_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

-- --- D. Internal / Administrative / Coupon Tables ---

ALTER TABLE "coupons" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "coupons_select_active_or_admin" ON "coupons";
CREATE POLICY "coupons_select_active_or_admin" ON "coupons"
    FOR SELECT USING (
        "active" = true
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );
DROP POLICY IF EXISTS "coupons_admin_write" ON "coupons";
CREATE POLICY "coupons_admin_write" ON "coupons"
    FOR ALL
    USING (
        current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "coupon_redemptions" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "coupon_redemptions_owner_or_admin" ON "coupon_redemptions";
CREATE POLICY "coupon_redemptions_owner_or_admin" ON "coupon_redemptions"
    FOR ALL
    USING (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "idempotency_keys" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "idempotency_keys_owner_or_admin" ON "idempotency_keys";
CREATE POLICY "idempotency_keys_owner_or_admin" ON "idempotency_keys"
    FOR ALL
    USING (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        OR current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "webhook_events" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "webhook_events_admin_or_system" ON "webhook_events";
CREATE POLICY "webhook_events_admin_or_system" ON "webhook_events"
    FOR ALL
    USING (
        current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "email_daily_usage" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "email_daily_usage_admin_or_system" ON "email_daily_usage";
CREATE POLICY "email_daily_usage_admin_or_system" ON "email_daily_usage"
    FOR ALL
    USING (
        current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "audit_logs_admin_or_system" ON "audit_logs";
CREATE POLICY "audit_logs_admin_or_system" ON "audit_logs"
    FOR ALL
    USING (
        current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );

ALTER TABLE "admin_data_exports" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin_data_exports_admin_or_system" ON "admin_data_exports";
CREATE POLICY "admin_data_exports_admin_or_system" ON "admin_data_exports"
    FOR ALL
    USING (
        current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    )
    WITH CHECK (
        current_setting('app.current_user_role', true) = 'ADMIN'
        OR current_setting('app.rls_bypass', true) = 'true'
    );
