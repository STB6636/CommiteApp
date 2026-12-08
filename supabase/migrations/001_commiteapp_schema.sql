-- =============================================================================
-- Commite App (ระบบบริหารจัดการรายชื่อคณะกรรมการ) — Schema: commiteapp
-- Migration 001: Multi-Schema Architecture on Portal SSO-VR Supabase Project
--
-- Boundaries & Rules:
--   1. ALL Commite App objects live strictly inside lowercase schema `commiteapp`.
--   2. ZERO DDL alterations to `public` schema (Core HR & SSO Identity).
--   3. Cross-Schema Foreign Keys reference `public.users(id)` and `public.personnel(id)`.
--   4. Scoped RLS enforces Portal SSO `commite-app` permission + Admin Lv2 write gate.
--   5. 100% Idempotent (safe to re-run).
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS commiteapp;

-- Grants for Supabase API roles
GRANT USAGE ON SCHEMA commiteapp TO authenticated, service_role;
REVOKE ALL ON SCHEMA commiteapp FROM PUBLIC, anon;

ALTER DEFAULT PRIVILEGES IN SCHEMA commiteapp
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA commiteapp
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA commiteapp
  GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA commiteapp
  GRANT ALL ON SEQUENCES TO service_role;

-- =============================================================================
-- 1. Tables (8 Tables in `commiteapp`)
-- =============================================================================

-- 1.1 User Preferences
CREATE TABLE IF NOT EXISTS commiteapp.user_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  theme text NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
  default_fy text NOT NULL DEFAULT 'all',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 1.2 Committee Types Master
CREATE TABLE IF NOT EXISTS commiteapp.committee_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  seq integer NOT NULL DEFAULT 1,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_commite_types_seq
  ON commiteapp.committee_types(seq ASC, name ASC);

-- 1.3 Project Tags Master
CREATE TABLE IF NOT EXISTS commiteapp.project_tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  seq integer NOT NULL DEFAULT 1,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_commite_project_tags_seq
  ON commiteapp.project_tags(seq ASC, name ASC);

-- 1.4 Projects
CREATE TABLE IF NOT EXISTS commiteapp.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq integer UNIQUE NOT NULL,
  fy_seq integer NOT NULL DEFAULT 1,
  name text NOT NULL,
  detail text NOT NULL DEFAULT '',
  work_type text NOT NULL CHECK (work_type IN ('การจัดซื้อ', 'การจัดจ้าง', 'คำสั่ง', 'อื่นๆ')),
  work_type_other text NOT NULL DEFAULT '',
  nature text NOT NULL DEFAULT 'ภายในสังกัด' CHECK (nature IN ('ภายในสังกัด', 'ภายนอกสังกัด')),
  proj_date date NOT NULL,
  fy smallint NOT NULL,
  tags text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'ดำเนินการ',
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_by_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_commite_projects_fy_seq
  ON commiteapp.projects(fy, fy_seq);
CREATE INDEX IF NOT EXISTS idx_commite_projects_proj_date
  ON commiteapp.projects(proj_date ASC, created_at ASC);

-- 1.5 Committees (per Project)
CREATE TABLE IF NOT EXISTS commiteapp.committees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES commiteapp.projects(id) ON DELETE CASCADE,
  group_key text NOT NULL CHECK (group_key IN ('ก', 'ข', 'ค', 'ง')),
  ctype text NOT NULL,
  ctype_other text NOT NULL DEFAULT '',
  times smallint NOT NULL DEFAULT 1 CHECK (times IN (1, 3, 6, 12)),
  order_no text NOT NULL DEFAULT '',
  order_date date,
  file_id text NOT NULL DEFAULT '',
  file_url text NOT NULL DEFAULT '',
  unlock boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_commite_committees_project
  ON commiteapp.committees(project_id);

-- 1.6 Committee Members (per Committee, referencing public.personnel)
CREATE TABLE IF NOT EXISTS commiteapp.committee_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  committee_id uuid NOT NULL REFERENCES commiteapp.committees(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES commiteapp.projects(id) ON DELETE CASCADE,
  person_id uuid NOT NULL REFERENCES public.personnel(id) ON DELETE RESTRICT,
  score smallint NOT NULL DEFAULT 1,
  fy smallint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_commite_members_person_fy
  ON commiteapp.committee_members(person_id, fy);
CREATE INDEX IF NOT EXISTS idx_commite_members_project
  ON commiteapp.committee_members(project_id);
CREATE INDEX IF NOT EXISTS idx_commite_members_committee
  ON commiteapp.committee_members(committee_id);

-- 1.7 App Settings
CREATE TABLE IF NOT EXISTS commiteapp.app_settings (
  key text PRIMARY KEY,
  value text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 1.8 Audit Logs
CREATE TABLE IF NOT EXISTS commiteapp.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  username text NOT NULL DEFAULT '',
  full_name text NOT NULL DEFAULT '',
  action text NOT NULL,
  detail text NOT NULL DEFAULT '',
  ip text NOT NULL DEFAULT '-',
  ua text NOT NULL DEFAULT '-'
);

CREATE INDEX IF NOT EXISTS idx_commite_audit_logs_created_at
  ON commiteapp.audit_logs(created_at DESC);

-- =============================================================================
-- 2. Triggers (`updated_at` timestamps)
-- =============================================================================

CREATE OR REPLACE FUNCTION commiteapp.fn_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_commite_user_preferences_updated ON commiteapp.user_preferences;
CREATE TRIGGER trg_commite_user_preferences_updated
  BEFORE UPDATE ON commiteapp.user_preferences
  FOR EACH ROW EXECUTE FUNCTION commiteapp.fn_touch_updated_at();

DROP TRIGGER IF EXISTS trg_commite_projects_updated ON commiteapp.projects;
CREATE TRIGGER trg_commite_projects_updated
  BEFORE UPDATE ON commiteapp.projects
  FOR EACH ROW EXECUTE FUNCTION commiteapp.fn_touch_updated_at();

DROP TRIGGER IF EXISTS trg_commite_app_settings_updated ON commiteapp.app_settings;
CREATE TRIGGER trg_commite_app_settings_updated
  BEFORE UPDATE ON commiteapp.app_settings
  FOR EACH ROW EXECUTE FUNCTION commiteapp.fn_touch_updated_at();

-- =============================================================================
-- 3. Security Helper Functions (`SECURITY DEFINER`, `SET search_path = commiteapp, public`)
-- =============================================================================

-- Returns active hierarchy_level for `commite-app` (100 for Portal SUPERADMIN, 0 if no access)
CREATE OR REPLACE FUNCTION commiteapp.fn_my_app_role_level()
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = commiteapp, public
AS $$
DECLARE
  v_portal_role text;
  v_level integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN 0;
  END IF;

  v_portal_role := public.fn_current_user_role();
  IF v_portal_role IS NULL THEN
    RETURN 0;
  END IF;
  IF v_portal_role = 'SUPERADMIN' THEN
    RETURN 100;
  END IF;

  SELECT COALESCE(wr.hierarchy_level, 0)
  INTO v_level
  FROM public.user_app_permissions uap
  JOIN public.webapps w ON w.id = uap.webapp_id
  JOIN public.webapp_roles wr ON wr.id = uap.webapp_role_id
  WHERE uap.user_id = auth.uid()
    AND lower(w.app_code) = 'commite-app'
    AND w.status <> 'DISABLED'
    AND uap.is_allowed = true
    AND wr.is_active = true
    AND (uap.expires_at IS NULL OR uap.expires_at > now())
  LIMIT 1;

  RETURN COALESCE(v_level, 0);
END;
$$;

CREATE OR REPLACE FUNCTION commiteapp.fn_has_commite_app_access()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = commiteapp, public
AS $$
  SELECT commiteapp.fn_my_app_role_level() > 0;
$$;

CREATE OR REPLACE FUNCTION commiteapp.fn_is_commite_superadmin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = commiteapp, public
AS $$
  SELECT public.fn_current_user_role() = 'SUPERADMIN'
    OR commiteapp.fn_my_app_role_level() >= 90;
$$;

-- SuperAdmin or Admin Lv2 ONLY; Admin Lv3 and standard User are read-only for projects
CREATE OR REPLACE FUNCTION commiteapp.fn_can_write_project()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = commiteapp, public
AS $$
DECLARE
  v_app_level integer;
  v_app_scope_level smallint;
  v_portal_role text;
  v_portal_scope_level smallint;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  IF commiteapp.fn_is_commite_superadmin() THEN
    RETURN true;
  END IF;

  v_app_level := commiteapp.fn_my_app_role_level();
  IF v_app_level < 50 THEN
    RETURN false;
  END IF;

  -- Check per-webapp admin scope in `public.user_app_permissions`
  SELECT uap.scope_level_no
  INTO v_app_scope_level
  FROM public.user_app_permissions uap
  JOIN public.webapps w ON w.id = uap.webapp_id
  JOIN public.webapp_roles wr ON wr.id = uap.webapp_role_id
  WHERE uap.user_id = auth.uid()
    AND lower(w.app_code) = 'commite-app'
    AND w.status <> 'DISABLED'
    AND uap.is_allowed = true
    AND wr.is_active = true
    AND (uap.expires_at IS NULL OR uap.expires_at > now())
  LIMIT 1;

  IF v_app_scope_level IS NOT NULL THEN
    RETURN v_app_scope_level = 2;
  END IF;

  -- Legacy fallback: Portal ADMIN scope if per-app scope was not explicitly populated
  v_portal_role := public.fn_current_user_role();
  IF v_portal_role = 'ADMIN' THEN
    SELECT s.scope_level_no
    INTO v_portal_scope_level
    FROM public.fn_my_admin_scope() s
    LIMIT 1;

    RETURN v_portal_scope_level = 2;
  END IF;

  RETURN false;
END;
$$;

-- =============================================================================
-- 4. Row Level Security (RLS) on ALL 8 Tables
-- =============================================================================

ALTER TABLE commiteapp.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE commiteapp.committee_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE commiteapp.project_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE commiteapp.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE commiteapp.committees ENABLE ROW LEVEL SECURITY;
ALTER TABLE commiteapp.committee_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE commiteapp.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE commiteapp.audit_logs ENABLE ROW LEVEL SECURITY;

-- 4.1 user_preferences (users can read/upsert their own row)
DROP POLICY IF EXISTS "commite_own_user_preferences" ON commiteapp.user_preferences;
CREATE POLICY "commite_own_user_preferences" ON commiteapp.user_preferences
  FOR ALL TO authenticated
  USING (user_id = auth.uid() AND commiteapp.fn_has_commite_app_access())
  WITH CHECK (user_id = auth.uid() AND commiteapp.fn_has_commite_app_access());

-- 4.2 committee_types
DROP POLICY IF EXISTS "commite_read_committee_types" ON commiteapp.committee_types;
CREATE POLICY "commite_read_committee_types" ON commiteapp.committee_types
  FOR SELECT TO authenticated
  USING (commiteapp.fn_has_commite_app_access());

DROP POLICY IF EXISTS "commite_sa_write_committee_types" ON commiteapp.committee_types;
CREATE POLICY "commite_sa_write_committee_types" ON commiteapp.committee_types
  FOR ALL TO authenticated
  USING (commiteapp.fn_is_commite_superadmin())
  WITH CHECK (commiteapp.fn_is_commite_superadmin());

-- 4.3 project_tags
DROP POLICY IF EXISTS "commite_read_project_tags" ON commiteapp.project_tags;
CREATE POLICY "commite_read_project_tags" ON commiteapp.project_tags
  FOR SELECT TO authenticated
  USING (commiteapp.fn_has_commite_app_access());

DROP POLICY IF EXISTS "commite_sa_write_project_tags" ON commiteapp.project_tags;
CREATE POLICY "commite_sa_write_project_tags" ON commiteapp.project_tags
  FOR ALL TO authenticated
  USING (commiteapp.fn_is_commite_superadmin())
  WITH CHECK (commiteapp.fn_is_commite_superadmin());

-- 4.4 projects
DROP POLICY IF EXISTS "commite_read_projects" ON commiteapp.projects;
CREATE POLICY "commite_read_projects" ON commiteapp.projects
  FOR SELECT TO authenticated
  USING (commiteapp.fn_has_commite_app_access());

DROP POLICY IF EXISTS "commite_write_projects_insert" ON commiteapp.projects;
CREATE POLICY "commite_write_projects_insert" ON commiteapp.projects
  FOR INSERT TO authenticated
  WITH CHECK (commiteapp.fn_can_write_project());

DROP POLICY IF EXISTS "commite_write_projects_update" ON commiteapp.projects;
CREATE POLICY "commite_write_projects_update" ON commiteapp.projects
  FOR UPDATE TO authenticated
  USING (commiteapp.fn_can_write_project())
  WITH CHECK (commiteapp.fn_can_write_project());

DROP POLICY IF EXISTS "commite_write_projects_delete" ON commiteapp.projects;
CREATE POLICY "commite_write_projects_delete" ON commiteapp.projects
  FOR DELETE TO authenticated
  USING (commiteapp.fn_can_write_project());

-- 4.5 committees
DROP POLICY IF EXISTS "commite_read_committees" ON commiteapp.committees;
CREATE POLICY "commite_read_committees" ON commiteapp.committees
  FOR SELECT TO authenticated
  USING (commiteapp.fn_has_commite_app_access());

DROP POLICY IF EXISTS "commite_write_committees_insert" ON commiteapp.committees;
CREATE POLICY "commite_write_committees_insert" ON commiteapp.committees
  FOR INSERT TO authenticated
  WITH CHECK (commiteapp.fn_can_write_project());

DROP POLICY IF EXISTS "commite_write_committees_update" ON commiteapp.committees;
CREATE POLICY "commite_write_committees_update" ON commiteapp.committees
  FOR UPDATE TO authenticated
  USING (commiteapp.fn_can_write_project())
  WITH CHECK (commiteapp.fn_can_write_project());

DROP POLICY IF EXISTS "commite_write_committees_delete" ON commiteapp.committees;
CREATE POLICY "commite_write_committees_delete" ON commiteapp.committees
  FOR DELETE TO authenticated
  USING (commiteapp.fn_can_write_project());

-- 4.6 committee_members
DROP POLICY IF EXISTS "commite_read_committee_members" ON commiteapp.committee_members;
CREATE POLICY "commite_read_committee_members" ON commiteapp.committee_members
  FOR SELECT TO authenticated
  USING (commiteapp.fn_has_commite_app_access());

DROP POLICY IF EXISTS "commite_write_committee_members_insert" ON commiteapp.committee_members;
CREATE POLICY "commite_write_committee_members_insert" ON commiteapp.committee_members
  FOR INSERT TO authenticated
  WITH CHECK (commiteapp.fn_can_write_project());

DROP POLICY IF EXISTS "commite_write_committee_members_update" ON commiteapp.committee_members;
CREATE POLICY "commite_write_committee_members_update" ON commiteapp.committee_members
  FOR UPDATE TO authenticated
  USING (commiteapp.fn_can_write_project())
  WITH CHECK (commiteapp.fn_can_write_project());

DROP POLICY IF EXISTS "commite_write_committee_members_delete" ON commiteapp.committee_members;
CREATE POLICY "commite_write_committee_members_delete" ON commiteapp.committee_members
  FOR DELETE TO authenticated
  USING (commiteapp.fn_can_write_project());

-- 4.7 app_settings
DROP POLICY IF EXISTS "commite_read_app_settings" ON commiteapp.app_settings;
CREATE POLICY "commite_read_app_settings" ON commiteapp.app_settings
  FOR SELECT TO authenticated
  USING (commiteapp.fn_has_commite_app_access());

DROP POLICY IF EXISTS "commite_sa_write_app_settings" ON commiteapp.app_settings;
CREATE POLICY "commite_sa_write_app_settings" ON commiteapp.app_settings
  FOR ALL TO authenticated
  USING (commiteapp.fn_is_commite_superadmin())
  WITH CHECK (commiteapp.fn_is_commite_superadmin());

-- 4.8 audit_logs
DROP POLICY IF EXISTS "commite_read_audit_logs" ON commiteapp.audit_logs;
CREATE POLICY "commite_read_audit_logs" ON commiteapp.audit_logs
  FOR SELECT TO authenticated
  USING (commiteapp.fn_has_commite_app_access());

DROP POLICY IF EXISTS "commite_sa_write_audit_logs" ON commiteapp.audit_logs;
CREATE POLICY "commite_sa_write_audit_logs" ON commiteapp.audit_logs
  FOR ALL TO authenticated
  USING (commiteapp.fn_is_commite_superadmin())
  WITH CHECK (commiteapp.fn_is_commite_superadmin());

-- =============================================================================
-- 5. Atomic RPCs & Helper Procedures
-- =============================================================================

-- 5.1 PDPA-Safe Personnel Pool RPC (non-PII display columns only)
CREATE OR REPLACE FUNCTION commiteapp.rpc_get_personnel_pool()
RETURNS TABLE (
  id uuid,
  prefix_name text,
  first_name text,
  last_name text,
  full_name text,
  position_type_name text,
  employment_type_name text,
  position_name text,
  position_level_name text,
  bureau_id uuid,
  bureau_name text,
  office_id uuid,
  office_name text,
  department_id uuid,
  department_name text,
  division_id uuid,
  division_name text,
  status_name text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = commiteapp, public
AS $$
DECLARE
  v_is_service boolean := (
    COALESCE(auth.role(), '') = 'service_role'
    OR (auth.uid() IS NULL AND COALESCE(auth.role(), '') = '' AND session_user IN ('postgres', 'supabase_admin'))
  );
BEGIN
  IF NOT v_is_service AND NOT commiteapp.fn_has_commite_app_access() THEN
    RAISE EXCEPTION 'Forbidden: requires active commite-app access' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    pd.id,
    pd.prefix_name,
    pd.first_name,
    pd.last_name,
    pd.full_name,
    pd.position_type_name,
    pd.employment_type_name,
    pd.position_name,
    pd.position_level_name,
    pd.bureau_id,
    pd.bureau_name,
    pd.office_id,
    pd.office_name,
    pd.department_id,
    pd.department_name,
    pd.division_id,
    pd.division_name,
    pd.status_name
  FROM public.v_personnel_directory pd
  ORDER BY pd.full_name ASC;
END;
$$;

-- 5.2 Reindex fy_seq 1..N within a fiscal year ordered by proj_date ASC, created_at ASC
CREATE OR REPLACE FUNCTION commiteapp.fn_reindex_fy_seq(p_fy smallint)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = commiteapp, public
AS $$
DECLARE
  v_is_service boolean := (
    COALESCE(auth.role(), '') = 'service_role'
    OR (auth.uid() IS NULL AND COALESCE(auth.role(), '') = '' AND session_user IN ('postgres', 'supabase_admin'))
  );
  v_updated integer := 0;
BEGIN
  IF NOT v_is_service AND NOT commiteapp.fn_can_write_project() THEN
    RAISE EXCEPTION 'Forbidden: เฉพาะ SuperAdmin หรือ Admin ระดับสำนักงาน/กอง (Lv2) เท่านั้นที่สามารถจัดลำดับโครงการได้'
      USING ERRCODE = '42501';
  END IF;

  IF p_fy IS NULL THEN
    RETURN 0;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('commiteapp.projects.fy_seq.' || p_fy::text));

  WITH ranked AS (
    SELECT
      id,
      row_number() OVER (ORDER BY proj_date ASC, created_at ASC, id ASC)::integer AS rn
    FROM commiteapp.projects
    WHERE fy = p_fy
  )
  UPDATE commiteapp.projects p
  SET fy_seq = r.rn
  FROM ranked r
  WHERE p.id = r.id
    AND p.fy_seq IS DISTINCT FROM r.rn;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;

-- 5.3 Atomic Save Project RPC (Insert or Update + Committees + Members + Reindex + Audit)
CREATE OR REPLACE FUNCTION commiteapp.rpc_save_project(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = commiteapp, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_username text := '';
  v_full_name text := '';
  v_project_id uuid;
  v_is_update boolean := false;
  v_old_fy smallint := NULL;
  v_name text;
  v_detail text;
  v_work_type text;
  v_work_type_other text;
  v_nature text;
  v_proj_date date;
  v_fy smallint;
  v_tags text[] := '{}';
  v_status text;
  v_next_seq integer;
  v_com jsonb;
  v_committee_id uuid;
  v_group_key text;
  v_ctype text;
  v_ctype_other text;
  v_times smallint;
  v_order_no text;
  v_order_date date;
  v_file_id text;
  v_file_url text;
  v_unlock boolean;
  v_seen_groups text[] := '{}';
  v_member_id uuid;
  v_saved_project commiteapp.projects%ROWTYPE;
  v_committees_json jsonb := '[]'::jsonb;
  v_seq_label text;
BEGIN
  IF v_uid IS NULL OR NOT commiteapp.fn_can_write_project() THEN
    RAISE EXCEPTION 'Forbidden: เฉพาะ SuperAdmin หรือ Admin ระดับสำนักงาน/กอง (Lv2) เท่านั้นที่สามารถบันทึกโครงการได้'
      USING ERRCODE = '42501';
  END IF;

  IF p_payload IS NULL THEN
    RAISE EXCEPTION 'ข้อมูลโครงการไม่ถูกต้อง (payload is null)';
  END IF;

  -- Resolve actor identity
  SELECT COALESCE(u.username, ''), COALESCE(pd.full_name, u.username, 'ผู้ใช้งาน')
  INTO v_username, v_full_name
  FROM public.users u
  LEFT JOIN public.v_personnel_directory pd ON pd.id = u.personnel_id
  WHERE u.id = v_uid
  LIMIT 1;
  v_username := COALESCE(v_username, '');
  v_full_name := COALESCE(v_full_name, 'ผู้ใช้งาน');

  -- Parse & validate fields
  v_project_id := NULLIF(trim(COALESCE(p_payload->>'id', '')), '')::uuid;
  v_name := trim(COALESCE(p_payload->>'name', ''));
  IF v_name = '' THEN
    RAISE EXCEPTION 'กรุณากรอกชื่อโครงการ / กิจกรรม';
  END IF;

  v_detail := COALESCE(p_payload->>'detail', '');

  v_work_type := trim(COALESCE(p_payload->>'work_type', 'การจัดซื้อ'));
  IF v_work_type = 'อื่น ๆ' THEN
    v_work_type := 'อื่นๆ';
  END IF;
  IF v_work_type NOT IN ('การจัดซื้อ', 'การจัดจ้าง', 'คำสั่ง', 'อื่นๆ') THEN
    RAISE EXCEPTION 'ประเภทงานไม่ถูกต้อง: %', v_work_type;
  END IF;

  v_work_type_other := CASE
    WHEN v_work_type = 'อื่นๆ' THEN trim(COALESCE(p_payload->>'work_type_other', ''))
    ELSE ''
  END;
  IF v_work_type = 'อื่นๆ' AND v_work_type_other = '' THEN
    RAISE EXCEPTION 'กรุณาระบุรายละเอียดประเภทงาน "อื่นๆ"';
  END IF;

  v_nature := COALESCE(NULLIF(trim(COALESCE(p_payload->>'nature', '')), ''), 'ภายในสังกัด');
  IF v_nature NOT IN ('ภายในสังกัด', 'ภายนอกสังกัด') THEN
    RAISE EXCEPTION 'ลักษณะโครงการไม่ถูกต้อง: %', v_nature;
  END IF;

  IF NULLIF(trim(COALESCE(p_payload->>'proj_date', '')), '') IS NULL THEN
    RAISE EXCEPTION 'กรุณาเลือกวันที่อนุมัติโครงการ';
  END IF;
  v_proj_date := (trim(p_payload->>'proj_date'))::date;

  -- Compute Thai Fiscal Year (Oct 1 starts next FY)
  v_fy := CASE
    WHEN EXTRACT(MONTH FROM v_proj_date) >= 10
      THEN (EXTRACT(YEAR FROM v_proj_date)::integer + 544)::smallint
    ELSE (EXTRACT(YEAR FROM v_proj_date)::integer + 543)::smallint
  END;

  IF jsonb_typeof(p_payload->'tags') = 'array' THEN
    SELECT COALESCE(
      array_agg(DISTINCT trim(t)) FILTER (WHERE trim(t) <> ''),
      '{}'::text[]
    )
    INTO v_tags
    FROM jsonb_array_elements_text(p_payload->'tags') AS t;
  END IF;

  v_status := COALESCE(NULLIF(trim(COALESCE(p_payload->>'status', '')), ''), 'ดำเนินการ');

  IF v_project_id IS NOT NULL THEN
    v_is_update := true;
    SELECT fy INTO v_old_fy
    FROM commiteapp.projects
    WHERE id = v_project_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'ไม่พบโครงการที่ต้องการแก้ไข: %', v_project_id;
    END IF;

    UPDATE commiteapp.projects
    SET
      name = v_name,
      detail = v_detail,
      work_type = v_work_type,
      work_type_other = v_work_type_other,
      nature = v_nature,
      proj_date = v_proj_date,
      fy = v_fy,
      tags = v_tags,
      status = v_status,
      updated_at = now()
    WHERE id = v_project_id;

    DELETE FROM commiteapp.committee_members WHERE project_id = v_project_id;
    DELETE FROM commiteapp.committees WHERE project_id = v_project_id;
  ELSE
    PERFORM pg_advisory_xact_lock(hashtext('commiteapp.projects.seq'));
    SELECT COALESCE(MAX(seq), 0) + 1 INTO v_next_seq FROM commiteapp.projects;

    INSERT INTO commiteapp.projects (
      seq, fy_seq, name, detail, work_type, work_type_other, nature,
      proj_date, fy, tags, status, created_by, created_by_name
    ) VALUES (
      v_next_seq, 1, v_name, v_detail, v_work_type, v_work_type_other, v_nature,
      v_proj_date, v_fy, v_tags, v_status, v_uid, v_full_name
    )
    RETURNING id INTO v_project_id;
  END IF;

  -- Insert committees and their members atomically
  IF jsonb_typeof(p_payload->'committees') = 'array' THEN
    FOR v_com IN SELECT value FROM jsonb_array_elements(p_payload->'committees')
    LOOP
      v_group_key := trim(COALESCE(v_com->>'group_key', 'ก'));
      v_ctype := trim(COALESCE(v_com->>'ctype', ''));
      v_ctype_other := trim(COALESCE(v_com->>'ctype_other', ''));
      v_times := COALESCE(NULLIF(trim(COALESCE(v_com->>'times', '')), '')::smallint, 1);
      v_order_no := trim(COALESCE(v_com->>'order_no', ''));
      v_order_date := NULLIF(trim(COALESCE(v_com->>'order_date', '')), '')::date;
      v_file_id := trim(COALESCE(v_com->>'file_id', ''));
      v_file_url := trim(COALESCE(v_com->>'file_url', ''));
      v_unlock := COALESCE(NULLIF(trim(COALESCE(v_com->>'unlock', '')), '')::boolean, false);

      IF v_group_key NOT IN ('ก', 'ข', 'ค', 'ง') THEN
        RAISE EXCEPTION 'รหัสชุดคณะกรรมการไม่ถูกต้อง: %', v_group_key;
      END IF;
      IF v_group_key = ANY(v_seen_groups) THEN
        RAISE EXCEPTION 'รหัสชุดคณะกรรมการ "%" ซ้ำกันในโครงการเดียวกัน', v_group_key;
      END IF;
      v_seen_groups := array_append(v_seen_groups, v_group_key);

      IF v_times NOT IN (1, 3, 6, 12) THEN
        RAISE EXCEPTION 'จำนวนครั้ง/งวดไม่ถูกต้อง: % (ต้องเป็น 1, 3, 6 หรือ 12)', v_times;
      END IF;

      IF v_ctype = '' THEN
        RAISE EXCEPTION 'กรุณาเลือกประเภทคณะกรรมการ';
      END IF;

      INSERT INTO commiteapp.committees (
        project_id, group_key, ctype, ctype_other, times,
        order_no, order_date, file_id, file_url, unlock
      ) VALUES (
        v_project_id, v_group_key, v_ctype, v_ctype_other, v_times,
        v_order_no, v_order_date, v_file_id, v_file_url, v_unlock
      )
      RETURNING id INTO v_committee_id;

      IF jsonb_typeof(v_com->'members') = 'array' THEN
        FOR v_member_id IN
          SELECT DISTINCT (trim(m))::uuid
          FROM jsonb_array_elements_text(v_com->'members') AS m
          WHERE trim(m) <> ''
        LOOP
          INSERT INTO commiteapp.committee_members (
            committee_id, project_id, person_id, score, fy
          ) VALUES (
            v_committee_id, v_project_id, v_member_id, v_times, v_fy
          );
        END LOOP;
      END IF;
    END LOOP;
  END IF;

  -- Reindex fiscal year sequences
  PERFORM commiteapp.fn_reindex_fy_seq(v_fy);
  IF v_old_fy IS NOT NULL AND v_old_fy <> v_fy THEN
    PERFORM commiteapp.fn_reindex_fy_seq(v_old_fy);
  END IF;

  -- Read back saved project + committees + members
  SELECT * INTO v_saved_project
  FROM commiteapp.projects
  WHERE id = v_project_id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'project_id', c.project_id,
        'group_key', c.group_key,
        'ctype', c.ctype,
        'ctype_other', c.ctype_other,
        'times', c.times,
        'order_no', c.order_no,
        'order_date', c.order_date,
        'file_id', c.file_id,
        'file_url', c.file_url,
        'unlock', c.unlock,
        'created_at', c.created_at,
        'members', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', m.id,
              'committee_id', m.committee_id,
              'project_id', m.project_id,
              'person_id', m.person_id,
              'score', m.score,
              'fy', m.fy,
              'created_at', m.created_at
            )
            ORDER BY m.created_at ASC, m.id ASC
          )
          FROM commiteapp.committee_members m
          WHERE m.committee_id = c.id
        ), '[]'::jsonb)
      )
      ORDER BY array_position(ARRAY['ก', 'ข', 'ค', 'ง'], c.group_key), c.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_committees_json
  FROM commiteapp.committees c
  WHERE c.project_id = v_project_id;

  v_seq_label := v_saved_project.fy_seq::text || '/' || right(v_saved_project.fy::text, 2);

  INSERT INTO commiteapp.audit_logs (
    actor_user_id, username, full_name, action, detail
  ) VALUES (
    v_uid,
    v_username,
    v_full_name,
    CASE WHEN v_is_update THEN 'แก้ไขโครงการ' ELSE 'เพิ่มโครงการ' END,
    v_saved_project.name || ' (' ||
      CASE WHEN v_saved_project.work_type = 'อื่นๆ' THEN v_saved_project.work_type_other ELSE v_saved_project.work_type END ||
      ' · ลำดับ ' || v_seq_label || ')'
  );

  RETURN to_jsonb(v_saved_project) || jsonb_build_object(
    'seq_label', v_seq_label,
    'committees', v_committees_json
  );
END;
$$;

-- 5.4 Atomic Delete Project RPC
CREATE OR REPLACE FUNCTION commiteapp.rpc_delete_project(p_project_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = commiteapp, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_username text := '';
  v_full_name text := '';
  v_proj_name text;
  v_fy smallint;
BEGIN
  IF v_uid IS NULL OR NOT commiteapp.fn_can_write_project() THEN
    RAISE EXCEPTION 'Forbidden: เฉพาะ SuperAdmin หรือ Admin ระดับสำนักงาน/กอง (Lv2) เท่านั้นที่สามารถลบโครงการได้'
      USING ERRCODE = '42501';
  END IF;

  SELECT name, fy
  INTO v_proj_name, v_fy
  FROM commiteapp.projects
  WHERE id = p_project_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ไม่พบโครงการที่ต้องการลบ: %', p_project_id;
  END IF;

  SELECT COALESCE(u.username, ''), COALESCE(pd.full_name, u.username, 'ผู้ใช้งาน')
  INTO v_username, v_full_name
  FROM public.users u
  LEFT JOIN public.v_personnel_directory pd ON pd.id = u.personnel_id
  WHERE u.id = v_uid
  LIMIT 1;

  DELETE FROM commiteapp.projects WHERE id = p_project_id;

  IF v_fy IS NOT NULL THEN
    PERFORM commiteapp.fn_reindex_fy_seq(v_fy);
  END IF;

  INSERT INTO commiteapp.audit_logs (
    actor_user_id, username, full_name, action, detail
  ) VALUES (
    v_uid,
    COALESCE(v_username, ''),
    COALESCE(v_full_name, 'ผู้ใช้งาน'),
    'ลบโครงการ',
    COALESCE(v_proj_name, p_project_id::text)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'id', p_project_id,
    'fy', v_fy
  );
END;
$$;

-- 5.5 Rename Committee Type + Cascade to Committees (SuperAdmin only)
CREATE OR REPLACE FUNCTION commiteapp.rpc_rename_committee_type(
  p_id uuid,
  p_new_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = commiteapp, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_username text := '';
  v_full_name text := '';
  v_old_name text;
  v_new_name text := trim(COALESCE(p_new_name, ''));
  v_affected integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT commiteapp.fn_is_commite_superadmin() THEN
    RAISE EXCEPTION 'Forbidden: เฉพาะผู้ดูแลระบบสูงสุด (SuperAdmin) เท่านั้นที่สามารถแก้ไขประเภทคณะกรรมการได้'
      USING ERRCODE = '42501';
  END IF;

  IF v_new_name = '' THEN
    RAISE EXCEPTION 'กรุณากรอกชื่อประเภทคณะกรรมการ';
  END IF;

  SELECT name INTO v_old_name
  FROM commiteapp.committee_types
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ไม่พบประเภทคณะกรรมการที่ต้องการแก้ไข';
  END IF;

  IF EXISTS (
    SELECT 1 FROM commiteapp.committee_types
    WHERE name = v_new_name AND id <> p_id
  ) THEN
    RAISE EXCEPTION 'มีประเภทคณะกรรมการ "%" อยู่ในระบบแล้ว', v_new_name;
  END IF;

  UPDATE commiteapp.committee_types
  SET name = v_new_name
  WHERE id = p_id;

  IF v_old_name IS DISTINCT FROM v_new_name THEN
    UPDATE commiteapp.committees
    SET ctype = v_new_name
    WHERE ctype = v_old_name;
    GET DIAGNOSTICS v_affected = ROW_COUNT;
  END IF;

  SELECT COALESCE(u.username, ''), COALESCE(pd.full_name, u.username, 'ผู้ดูแลระบบสูงสุด')
  INTO v_username, v_full_name
  FROM public.users u
  LEFT JOIN public.v_personnel_directory pd ON pd.id = u.personnel_id
  WHERE u.id = v_uid
  LIMIT 1;

  INSERT INTO commiteapp.audit_logs (
    actor_user_id, username, full_name, action, detail
  ) VALUES (
    v_uid,
    COALESCE(v_username, ''),
    COALESCE(v_full_name, 'ผู้ดูแลระบบสูงสุด'),
    'แก้ไขประเภทคณะกรรมการ',
    v_old_name || ' → ' || v_new_name || ' (อัปเดต ' || v_affected || ' รายการ)'
  );

  RETURN jsonb_build_object(
    'ok', true,
    'id', p_id,
    'old_name', v_old_name,
    'new_name', v_new_name,
    'affected_committees', v_affected
  );
END;
$$;

-- 5.6 Rename Project Tag + Cascade array_replace on Projects (SuperAdmin only)
CREATE OR REPLACE FUNCTION commiteapp.rpc_rename_project_tag(
  p_id uuid,
  p_new_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = commiteapp, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_username text := '';
  v_full_name text := '';
  v_old_name text;
  v_new_name text := trim(COALESCE(p_new_name, ''));
  v_affected integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT commiteapp.fn_is_commite_superadmin() THEN
    RAISE EXCEPTION 'Forbidden: เฉพาะผู้ดูแลระบบสูงสุด (SuperAdmin) เท่านั้นที่สามารถแก้ไขแท็กโครงการได้'
      USING ERRCODE = '42501';
  END IF;

  IF v_new_name = '' THEN
    RAISE EXCEPTION 'กรุณากรอกชื่อแท็กโครงการ';
  END IF;

  SELECT name INTO v_old_name
  FROM commiteapp.project_tags
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ไม่พบแท็กโครงการที่ต้องการแก้ไข';
  END IF;

  IF EXISTS (
    SELECT 1 FROM commiteapp.project_tags
    WHERE name = v_new_name AND id <> p_id
  ) THEN
    RAISE EXCEPTION 'มีแท็กโครงการ "%" อยู่ในระบบแล้ว', v_new_name;
  END IF;

  UPDATE commiteapp.project_tags
  SET name = v_new_name
  WHERE id = p_id;

  IF v_old_name IS DISTINCT FROM v_new_name THEN
    UPDATE commiteapp.projects
    SET tags = array_replace(tags, v_old_name, v_new_name),
        updated_at = now()
    WHERE v_old_name = ANY(tags);
    GET DIAGNOSTICS v_affected = ROW_COUNT;
  END IF;

  SELECT COALESCE(u.username, ''), COALESCE(pd.full_name, u.username, 'ผู้ดูแลระบบสูงสุด')
  INTO v_username, v_full_name
  FROM public.users u
  LEFT JOIN public.v_personnel_directory pd ON pd.id = u.personnel_id
  WHERE u.id = v_uid
  LIMIT 1;

  INSERT INTO commiteapp.audit_logs (
    actor_user_id, username, full_name, action, detail
  ) VALUES (
    v_uid,
    COALESCE(v_username, ''),
    COALESCE(v_full_name, 'ผู้ดูแลระบบสูงสุด'),
    'แก้ไขแท็กโครงการ',
    v_old_name || ' → ' || v_new_name || ' (อัปเดต ' || v_affected || ' โครงการ)'
  );

  RETURN jsonb_build_object(
    'ok', true,
    'id', p_id,
    'old_name', v_old_name,
    'new_name', v_new_name,
    'affected_projects', v_affected
  );
END;
$$;

-- 5.7 Backfill / Reindex fy_seq across all Fiscal Years (SuperAdmin only)
CREATE OR REPLACE FUNCTION commiteapp.rpc_backfill_fy_seq()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = commiteapp, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_username text := '';
  v_full_name text := '';
  v_fy_rec record;
  v_total_updated integer := 0;
  v_fy_count integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT commiteapp.fn_is_commite_superadmin() THEN
    RAISE EXCEPTION 'Forbidden: เฉพาะผู้ดูแลระบบสูงสุด (SuperAdmin) เท่านั้นที่สามารถจัดลำดับโครงการใหม่ได้'
      USING ERRCODE = '42501';
  END IF;

  FOR v_fy_rec IN
    SELECT DISTINCT fy FROM commiteapp.projects ORDER BY fy ASC
  LOOP
    v_total_updated := v_total_updated + commiteapp.fn_reindex_fy_seq(v_fy_rec.fy);
    v_fy_count := v_fy_count + 1;
  END LOOP;

  SELECT COALESCE(u.username, ''), COALESCE(pd.full_name, u.username, 'ผู้ดูแลระบบสูงสุด')
  INTO v_username, v_full_name
  FROM public.users u
  LEFT JOIN public.v_personnel_directory pd ON pd.id = u.personnel_id
  WHERE u.id = v_uid
  LIMIT 1;

  INSERT INTO commiteapp.audit_logs (
    actor_user_id, username, full_name, action, detail
  ) VALUES (
    v_uid,
    COALESCE(v_username, ''),
    COALESCE(v_full_name, 'ผู้ดูแลระบบสูงสุด'),
    'ปรับปรุงลำดับโครงการ',
    'จัดลำดับโครงการใหม่ ' || v_total_updated || ' รายการ (ครบ ' || v_fy_count || ' ปีงบประมาณ)'
  );

  RETURN jsonb_build_object(
    'ok', true,
    'updated_projects', v_total_updated,
    'fy_count', v_fy_count
  );
END;
$$;

-- 5.8 Purge Old Audit Logs (SuperAdmin or pg_cron / postgres / service_role)
CREATE OR REPLACE FUNCTION commiteapp.rpc_purge_old_logs()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = commiteapp, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (
    COALESCE(auth.role(), '') = 'service_role'
    OR (v_uid IS NULL AND COALESCE(auth.role(), '') = '' AND session_user IN ('postgres', 'supabase_admin'))
  );
  v_username text := 'system';
  v_full_name text := 'ระบบอัตโนมัติ';
  v_keep_days integer := 7;
  v_deleted integer := 0;
  v_kept integer := 0;
BEGIN
  IF NOT v_is_service AND NOT commiteapp.fn_is_commite_superadmin() THEN
    RAISE EXCEPTION 'Forbidden: เฉพาะผู้ดูแลระบบสูงสุด (SuperAdmin) เท่านั้นที่สามารถล้างประวัติการใช้งานได้'
      USING ERRCODE = '42501';
  END IF;

  SELECT GREATEST(
    1,
    COALESCE(
      NULLIF(regexp_replace(value, '[^0-9]', '', 'g'), '')::integer,
      7
    )
  )
  INTO v_keep_days
  FROM commiteapp.app_settings
  WHERE key = 'logKeepDays'
  LIMIT 1;
  v_keep_days := COALESCE(v_keep_days, 7);

  DELETE FROM commiteapp.audit_logs
  WHERE created_at < (now() - make_interval(days => v_keep_days));
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  SELECT count(*)::integer INTO v_kept FROM commiteapp.audit_logs;

  IF v_uid IS NOT NULL THEN
    SELECT COALESCE(u.username, ''), COALESCE(pd.full_name, u.username, 'ผู้ดูแลระบบสูงสุด')
    INTO v_username, v_full_name
    FROM public.users u
    LEFT JOIN public.v_personnel_directory pd ON pd.id = u.personnel_id
    WHERE u.id = v_uid
    LIMIT 1;
  END IF;

  INSERT INTO commiteapp.audit_logs (
    actor_user_id, username, full_name, action, detail, ip, ua
  ) VALUES (
    v_uid,
    COALESCE(v_username, 'system'),
    COALESCE(v_full_name, 'ระบบอัตโนมัติ'),
    'ล้างประวัติการใช้งาน',
    'ลบ ' || v_deleted || ' รายการ (เก่ากว่า ' || v_keep_days || ' วัน) · คงเหลือ ' || v_kept || ' รายการ',
    '-',
    CASE WHEN v_uid IS NULL THEN 'pg_cron' ELSE 'manual' END
  );

  RETURN v_deleted;
END;
$$;

-- 5.9 Interactive `pg_cron` Status & Toggle RPCs (`commiteapp_daily_purge_logs` @ 00:01 Asia/Bangkok)
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

CREATE OR REPLACE FUNCTION commiteapp.fn_get_log_cron_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = commiteapp, public, cron, pg_catalog
AS $$
DECLARE
  v_is_service boolean := (
    COALESCE(auth.role(), '') = 'service_role'
    OR (auth.uid() IS NULL AND COALESCE(auth.role(), '') = '' AND session_user IN ('postgres', 'supabase_admin'))
  );
  v_ext_installed boolean := false;
  v_job_id bigint := NULL;
  v_schedule text := NULL;
  v_active boolean := false;
  v_command text := NULL;
  v_recent_runs jsonb := '[]'::jsonb;
BEGIN
  IF NOT v_is_service AND NOT commiteapp.fn_is_commite_superadmin() THEN
    RAISE EXCEPTION 'Forbidden: requires SuperAdmin role' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pg_cron'
  ) INTO v_ext_installed;

  IF NOT v_ext_installed THEN
    RETURN jsonb_build_object(
      'extension_installed', false,
      'enabled', false,
      'job_id', NULL,
      'schedule', NULL,
      'command', NULL,
      'recent_runs', '[]'::jsonb,
      'checked_at', now()
    );
  END IF;

  EXECUTE $q$
    SELECT jobid, schedule, active, command
    FROM cron.job
    WHERE jobname = 'commiteapp_daily_purge_logs'
    ORDER BY jobid DESC
    LIMIT 1
  $q$
  INTO v_job_id, v_schedule, v_active, v_command;

  IF v_job_id IS NOT NULL THEN
    BEGIN
      EXECUTE $q$
        SELECT COALESCE(
          jsonb_agg(
            jsonb_build_object(
              'runid', r.runid,
              'status', r.status,
              'return_message', r.return_message,
              'start_time', r.start_time,
              'end_time', r.end_time,
              'duration_ms', CASE
                WHEN r.start_time IS NOT NULL AND r.end_time IS NOT NULL
                THEN round(EXTRACT(EPOCH FROM (r.end_time - r.start_time)) * 1000)::bigint
                ELSE NULL
              END
            )
            ORDER BY r.start_time DESC NULLS LAST, r.runid DESC
          ),
          '[]'::jsonb
        )
        FROM (
          SELECT runid, status, return_message, start_time, end_time
          FROM cron.job_run_details
          WHERE jobid = $1::bigint
          ORDER BY start_time DESC NULLS LAST, runid DESC
          LIMIT 5
        ) r
      $q$
      INTO v_recent_runs
      USING v_job_id;
    EXCEPTION WHEN OTHERS THEN
      v_recent_runs := '[]'::jsonb;
    END;
  END IF;

  RETURN jsonb_build_object(
    'extension_installed', true,
    'enabled', (v_job_id IS NOT NULL AND COALESCE(v_active, false)),
    'job_id', v_job_id,
    'schedule', v_schedule,
    'command', v_command,
    'recent_runs', COALESCE(v_recent_runs, '[]'::jsonb),
    'checked_at', now()
  );
END;
$$;

CREATE OR REPLACE FUNCTION commiteapp.fn_set_log_cron_enabled(p_enabled boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = commiteapp, public, cron, pg_catalog
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (
    COALESCE(auth.role(), '') = 'service_role'
    OR (v_uid IS NULL AND COALESCE(auth.role(), '') = '' AND session_user IN ('postgres', 'supabase_admin'))
  );
  v_username text := 'system';
  v_full_name text := 'ระบบอัตโนมัติ';
  v_ext_installed boolean := false;
  v_enable boolean := COALESCE(p_enabled, false);
  v_job_rec record;
BEGIN
  IF NOT v_is_service AND NOT commiteapp.fn_is_commite_superadmin() THEN
    RAISE EXCEPTION 'Forbidden: เฉพาะผู้ดูแลระบบสูงสุด (SuperAdmin) เท่านั้นที่สามารถตั้งค่า pg_cron ได้'
      USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pg_cron'
  ) INTO v_ext_installed;

  IF NOT v_ext_installed THEN
    BEGIN
      CREATE EXTENSION IF NOT EXISTS pg_cron;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'ไม่สามารถเปิดใช้งานส่วนขยาย pg_cron ได้ กรุณาเปิดใช้งาน pg_cron ใน Supabase Dashboard (Database -> Extensions) ก่อน (%)', SQLERRM;
    END;
  END IF;

  FOR v_job_rec IN
    EXECUTE $q$
      SELECT jobid
      FROM cron.job
      WHERE jobname = 'commiteapp_daily_purge_logs'
    $q$
  LOOP
    EXECUTE 'SELECT cron.unschedule($1::bigint)' USING v_job_rec.jobid;
  END LOOP;

  IF v_enable THEN
    -- 17:01 UTC = 00:01 Asia/Bangkok (UTC+7)
    EXECUTE 'SELECT cron.schedule($1::text, $2::text, $3::text)'
    USING
      'commiteapp_daily_purge_logs'::text,
      '1 17 * * *'::text,
      'SELECT commiteapp.rpc_purge_old_logs();'::text;
  END IF;

  IF v_uid IS NOT NULL THEN
    SELECT COALESCE(u.username, ''), COALESCE(pd.full_name, u.username, 'ผู้ดูแลระบบสูงสุด')
    INTO v_username, v_full_name
    FROM public.users u
    LEFT JOIN public.v_personnel_directory pd ON pd.id = u.personnel_id
    WHERE u.id = v_uid
    LIMIT 1;
  END IF;

  INSERT INTO commiteapp.audit_logs (
    actor_user_id, username, full_name, action, detail
  ) VALUES (
    v_uid,
    COALESCE(v_username, 'system'),
    COALESCE(v_full_name, 'ระบบอัตโนมัติ'),
    'ตั้งค่าระบบ',
    'การล้างประวัติอัตโนมัติ (pg_cron 00:01 น.) = ' || CASE WHEN v_enable THEN 'เปิด' ELSE 'ปิด' END
  );

  RETURN commiteapp.fn_get_log_cron_status();
END;
$$;

-- =============================================================================
-- 6. Explicit Grants & Revokes
-- =============================================================================

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA commiteapp TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA commiteapp TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA commiteapp TO authenticated, service_role;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA commiteapp FROM PUBLIC, anon;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA commiteapp TO authenticated, service_role;

-- =============================================================================
-- 7. Initial Seed Data (Idempotent)
-- =============================================================================

-- 7.1 Default Committee Types (4 rows)
INSERT INTO commiteapp.committee_types (seq, name)
VALUES
  (1, 'ร่างขอบเขตฯและราคากลาง'),
  (2, 'ตรวจรับพัสดุ'),
  (3, 'พิจารณาผลการประกวดราคาอิเล็กทรอนิกส์'),
  (4, 'อื่น ๆ')
ON CONFLICT (name) DO NOTHING;

-- 7.2 Default Project Tags (5 rows matching GAS Database.js)
INSERT INTO commiteapp.project_tags (seq, name)
VALUES
  (1, 'วัสดุสำนักงาน'),
  (2, 'วัสดุอุปกรณ์คอมพิวเตอร์'),
  (3, 'ซ่อมอุปกรณ์สำนักงาน'),
  (4, 'จ้างเหมาบริการ'),
  (5, 'ครุภัณฑ์')
ON CONFLICT (name) DO NOTHING;

-- 7.3 Default App Settings (13 GAS keys + gasBridgeUrl + logKeepDays = 15 keys)
INSERT INTO commiteapp.app_settings (key, value, description)
VALUES
  ('orgName', 'สำนักงานตรวจสอบภายใน', 'ชื่อหน่วยงานหลักที่แสดงบนหัวระบบและรายงาน'),
  ('orgSub', 'กรุงเทพมหานคร', 'ชื่อสังกัดรองที่แสดงใต้ชื่อหน่วยงาน'),
  ('logoUrl', '', 'URL รูปภาพโลโก้หน่วยงาน'),
  ('logoBma', '', 'URL รูปภาพตราสัญลักษณ์กรุงเทพมหานคร'),
  ('systemName', 'ระบบบริหารจัดการรายชื่อคณะกรรมการ', 'ชื่อระบบที่แสดงบนหัวหน้าเว็บและรายงาน'),
  ('systemDesc', E'ระบบจัดการรายชื่อคณะกรรมการ\nจัดซื้อจัดจ้าง และตรวจรับพัสดุ', 'คำอธิบายระบบ'),
  ('unlockAll', 'off', 'ปลดล็อกเงื่อนไขการแต่งตั้งคณะกรรมการทั้งระบบ (on / off)'),
  ('docTplOverview', '', 'Google Docs Template ID สำหรับรายงานภาพรวม'),
  ('docTplPerson', '', 'Google Docs Template ID สำหรับรายงานรายบุคคล'),
  ('folderOrder', '', 'Google Drive Folder ID สำหรับเก็บไฟล์คำสั่งแต่งตั้ง (PDF)'),
  ('folderImage', '', 'Google Drive Folder ID สำหรับเก็บรูปภาพ / โลโก้หน่วยงาน'),
  (
    'rptColsOverview',
    '[{"key":"no","label":"ที่","width":6,"enabled":true},{"key":"fullName","label":"ชื่อ-นามสกุล","width":26,"enabled":true},{"key":"position","label":"ตำแหน่ง / ระดับ","width":22,"enabled":true},{"key":"posType","label":"ประเภทบุคลากร","width":16,"enabled":true},{"key":"unit","label":"สังกัด","width":22,"enabled":false},{"key":"jobs","label":"จำนวนแต่งตั้ง","width":10,"enabled":true},{"key":"score","label":"คะแนนรวม","width":10,"enabled":true}]',
    'โครงสร้างคอลัมน์เริ่มต้นของรายงานภาพรวม (JSON)'
  ),
  (
    'rptColsPerson',
    '[{"key":"no","label":"ที่","width":6,"enabled":true},{"key":"fySeq","label":"ลำดับโครงการ","width":10,"enabled":false},{"key":"projDate","label":"วันที่อนุมัติ","width":12,"enabled":true},{"key":"projectName","label":"โครงการ / กิจกรรม","width":28,"enabled":true},{"key":"workType","label":"ประเภทงาน","width":12,"enabled":true},{"key":"ctype","label":"คณะกรรมการ","width":22,"enabled":true},{"key":"tags","label":"แท็ก","width":16,"enabled":false},{"key":"times","label":"ครั้ง","width":8,"enabled":true},{"key":"score","label":"คะแนน","width":8,"enabled":true},{"key":"orderNo","label":"เลขที่คำสั่ง","width":14,"enabled":true},{"key":"orderDate","label":"วันที่คำสั่ง","width":12,"enabled":true}]',
    'โครงสร้างคอลัมน์เริ่มต้นของรายงานรายบุคคล (JSON)'
  ),
  ('gasBridgeUrl', '', 'URL Web App (exec) ของ GAS Bridge สำหรับอัปโหลดไฟล์คำสั่งและสร้างรายงาน Google Docs'),
  ('logKeepDays', '7', 'จำนวนวันที่เก็บรักษาประวัติการใช้งานก่อนล้างอัตโนมัติ')
ON CONFLICT (key) DO NOTHING;
