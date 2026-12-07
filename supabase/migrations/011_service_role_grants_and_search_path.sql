-- Newer Supabase projects no longer grant table access to the API roles automatically.
-- The OS server uses the service_role key for every query, so grant it explicitly (and for future tables).
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO service_role;

-- Pin the search path of these functions (Supabase advisor 0011). Their bodies use fully qualified names.
ALTER FUNCTION public.is_bw_service() SET search_path = '';
ALTER FUNCTION public.bw_prevent_audit_mutation() SET search_path = '';
