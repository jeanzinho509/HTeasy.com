-- =============================================================================
-- HTEasy Neon PostgreSQL: Controlled Activation of Restricted App Role (NOBYPASSRLS)
-- =============================================================================
-- IMPORTANT:
-- Do NOT place CREATE ROLE / ALTER ROLE inside Prisma migrations because
-- neondb_owner does not hold CREATEROLE on Neon managed instances.
-- Run the steps below manually in the Neon Console (Roles UI + SQL Editor)
-- once all API routes are wrapped in withRlsContext / withSystemRlsContext.
--
-- Step 1: In Neon Console -> Roles, create a dedicated application role, e.g.:
--   hteasy_app_runtime
--   (Neon creates non-owner roles with NOBYPASSRLS by default.)
--
-- Step 2: Grant least-privilege schema and table permissions to the runtime role:

GRANT USAGE ON SCHEMA public TO hteasy_app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hteasy_app_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO hteasy_app_runtime;
GRANT EXECUTE ON FUNCTION public.rls_is_order_buyer(TEXT) TO hteasy_app_runtime;
GRANT EXECUTE ON FUNCTION public.rls_is_order_seller(TEXT) TO hteasy_app_runtime;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hteasy_app_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO hteasy_app_runtime;

-- Step 3: Verify that the runtime role cannot bypass RLS:
SELECT rolname, rolsuper, rolbypassrls
FROM pg_roles
WHERE rolname = 'hteasy_app_runtime';
-- Expected: rolsuper = false, rolbypassrls = false

-- Step 4: Configure Render environment variables:
--   DATABASE_URL = postgresql://hteasy_app_runtime:<PASSWORD>@<NEON_POOLER_HOST>/neondb?sslmode=require&pgbouncer=true
--   DIRECT_URL   = postgresql://neondb_owner:<OWNER_PASSWORD>@<NEON_DIRECT_HOST>/neondb?sslmode=require
-- Keeping DIRECT_URL on neondb_owner allows `prisma migrate deploy` to run DDL,
-- while DATABASE_URL runs application traffic under strict PostgreSQL RLS enforcement.
