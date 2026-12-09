-- =============================================================================
-- Commite App v2.3 — Migration 003: Rules & Database Management
--
-- Boundaries & Rules:
--   1. ALL objects live strictly inside lowercase schema `commiteapp`.
--   2. ZERO DDL alterations to `public` schema.
--   3. 100% Idempotent (safe to re-run).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Add `allow_same_tor_inspect` column to `commiteapp.projects`
-- -----------------------------------------------------------------------------
ALTER TABLE commiteapp.projects
  ADD COLUMN IF NOT EXISTS allow_same_tor_inspect boolean NOT NULL DEFAULT false;

-- -----------------------------------------------------------------------------
-- 2. Update `commiteapp.rpc_save_project(p_payload jsonb)` to persist
--    `allow_same_tor_inspect` on INSERT and UPDATE
-- -----------------------------------------------------------------------------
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
  v_allow_same_tor_inspect boolean := false;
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
  v_allow_same_tor_inspect := COALESCE(
    NULLIF(trim(COALESCE(p_payload->>'allow_same_tor_inspect', '')), '')::boolean,
    false
  );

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
      allow_same_tor_inspect = v_allow_same_tor_inspect,
      updated_at = now()
    WHERE id = v_project_id;

    DELETE FROM commiteapp.committee_members WHERE project_id = v_project_id;
    DELETE FROM commiteapp.committees WHERE project_id = v_project_id;
  ELSE
    PERFORM pg_advisory_xact_lock(hashtext('commiteapp.projects.seq'));
    SELECT COALESCE(MAX(seq), 0) + 1 INTO v_next_seq FROM commiteapp.projects;

    INSERT INTO commiteapp.projects (
      seq, fy_seq, name, detail, work_type, work_type_other, nature,
      proj_date, fy, tags, status, allow_same_tor_inspect, created_by, created_by_name
    ) VALUES (
      v_next_seq, 1, v_name, v_detail, v_work_type, v_work_type_other, v_nature,
      v_proj_date, v_fy, v_tags, v_status, v_allow_same_tor_inspect, v_uid, v_full_name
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

-- -----------------------------------------------------------------------------
-- 3. Remove obsolete Google Doc Template keys from `commiteapp.app_settings`
-- -----------------------------------------------------------------------------
DELETE FROM commiteapp.app_settings
WHERE key IN ('docTplOverview', 'docTplPerson');

-- -----------------------------------------------------------------------------
-- 4. Database Health RPC (`commiteapp.rpc_get_db_health()`)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION commiteapp.rpc_get_db_health()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = commiteapp, public
AS $$
DECLARE
  v_projects integer := 0;
  v_committees integer := 0;
  v_committee_members integer := 0;
  v_committee_types integer := 0;
  v_project_tags integer := 0;
  v_app_settings integer := 0;
  v_user_preferences integer := 0;
  v_audit_logs integer := 0;
  v_orphan_projects integer := 0;
  v_empty_committees integer := 0;
  v_total_fys integer := 0;
  v_missing_fy_seq integer := 0;
BEGIN
  IF auth.uid() IS NULL OR commiteapp.fn_my_app_role_level() < 100 THEN
    RAISE EXCEPTION 'Forbidden: เฉพาะผู้ดูแลระบบสูงสุด (SuperAdmin) เท่านั้นที่สามารถตรวจสอบสถานะฐานข้อมูลได้'
      USING ERRCODE = '42501';
  END IF;

  SELECT count(*)::integer INTO v_projects FROM commiteapp.projects;
  SELECT count(*)::integer INTO v_committees FROM commiteapp.committees;
  SELECT count(*)::integer INTO v_committee_members FROM commiteapp.committee_members;
  SELECT count(*)::integer INTO v_committee_types FROM commiteapp.committee_types;
  SELECT count(*)::integer INTO v_project_tags FROM commiteapp.project_tags;
  SELECT count(*)::integer INTO v_app_settings FROM commiteapp.app_settings;
  SELECT count(*)::integer INTO v_user_preferences FROM commiteapp.user_preferences;
  SELECT count(*)::integer INTO v_audit_logs FROM commiteapp.audit_logs;

  SELECT count(*)::integer INTO v_orphan_projects
  FROM commiteapp.projects p
  WHERE NOT EXISTS (
    SELECT 1 FROM commiteapp.committees c WHERE c.project_id = p.id
  );

  SELECT count(*)::integer INTO v_empty_committees
  FROM commiteapp.committees c
  WHERE NOT EXISTS (
    SELECT 1 FROM commiteapp.committee_members m WHERE m.committee_id = c.id
  );

  SELECT count(DISTINCT fy)::integer INTO v_total_fys
  FROM commiteapp.projects;

  SELECT count(*)::integer INTO v_missing_fy_seq
  FROM commiteapp.projects
  WHERE fy_seq IS NULL OR fy_seq <= 0;

  RETURN jsonb_build_object(
    'counts', jsonb_build_object(
      'projects', v_projects,
      'committees', v_committees,
      'committee_members', v_committee_members,
      'committee_types', v_committee_types,
      'project_tags', v_project_tags,
      'app_settings', v_app_settings,
      'user_preferences', v_user_preferences,
      'audit_logs', v_audit_logs
    ),
    'integrity', jsonb_build_object(
      'orphan_projects', v_orphan_projects,
      'empty_committees', v_empty_committees,
      'total_fys', v_total_fys,
      'missing_fy_seq', v_missing_fy_seq
    ),
    'checked_at', now()
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Purge Test Data / Audit Logs RPC (`commiteapp.rpc_purge_test_data(text)`)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION commiteapp.rpc_purge_test_data(p_mode text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = commiteapp, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_username text := '';
  v_full_name text := '';
  v_del_members integer := 0;
  v_del_committees integer := 0;
  v_del_projects integer := 0;
  v_del_audit_logs integer := 0;
BEGIN
  IF v_uid IS NULL OR commiteapp.fn_my_app_role_level() < 100 THEN
    RAISE EXCEPTION 'Forbidden: เฉพาะผู้ดูแลระบบสูงสุด (SuperAdmin) เท่านั้นที่สามารถล้างข้อมูลได้'
      USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(u.username, ''), COALESCE(pd.full_name, u.username, 'ผู้ดูแลระบบสูงสุด')
  INTO v_username, v_full_name
  FROM public.users u
  LEFT JOIN public.v_personnel_directory pd ON pd.id = u.personnel_id
  WHERE u.id = v_uid
  LIMIT 1;
  v_username := COALESCE(v_username, '');
  v_full_name := COALESCE(v_full_name, 'ผู้ดูแลระบบสูงสุด');

  IF p_mode = 'test_transactions' THEN
    DELETE FROM commiteapp.committee_members WHERE true;
    GET DIAGNOSTICS v_del_members = ROW_COUNT;

    DELETE FROM commiteapp.committees WHERE true;
    GET DIAGNOSTICS v_del_committees = ROW_COUNT;

    DELETE FROM commiteapp.projects WHERE true;
    GET DIAGNOSTICS v_del_projects = ROW_COUNT;

    DELETE FROM commiteapp.audit_logs WHERE true;
    GET DIAGNOSTICS v_del_audit_logs = ROW_COUNT;

    INSERT INTO commiteapp.audit_logs (
      actor_user_id, username, full_name, action, detail
    ) VALUES (
      v_uid,
      v_username,
      v_full_name,
      'PURGE_TEST_DATA',
      'ล้างข้อมูลทดสอบทั้งหมด: โครงการ ' || v_del_projects ||
        ', คณะกรรมการ ' || v_del_committees ||
        ', รายชื่อกรรมการ ' || v_del_members ||
        ', ประวัติการใช้งาน ' || v_del_audit_logs || ' รายการ'
    );

    RETURN jsonb_build_object(
      'ok', true,
      'mode', p_mode,
      'deleted', jsonb_build_object(
        'projects', v_del_projects,
        'committees', v_del_committees,
        'committee_members', v_del_members,
        'audit_logs', v_del_audit_logs
      )
    );
  ELSIF p_mode = 'audit_logs_only' THEN
    DELETE FROM commiteapp.audit_logs WHERE true;
    GET DIAGNOSTICS v_del_audit_logs = ROW_COUNT;

    INSERT INTO commiteapp.audit_logs (
      actor_user_id, username, full_name, action, detail
    ) VALUES (
      v_uid,
      v_username,
      v_full_name,
      'PURGE_AUDIT_LOGS',
      'ล้างประวัติการใช้งานทั้งหมด: ' || v_del_audit_logs || ' รายการ'
    );

    RETURN jsonb_build_object(
      'ok', true,
      'mode', p_mode,
      'deleted', jsonb_build_object(
        'audit_logs', v_del_audit_logs
      )
    );
  ELSE
    RAISE EXCEPTION 'Invalid purge mode';
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Grants
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION commiteapp.rpc_get_db_health() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION commiteapp.rpc_get_db_health() TO authenticated, service_role;

REVOKE ALL ON FUNCTION commiteapp.rpc_purge_test_data(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION commiteapp.rpc_purge_test_data(text) TO authenticated, service_role;
