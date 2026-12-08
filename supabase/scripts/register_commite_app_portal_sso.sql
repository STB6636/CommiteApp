-- =============================================================================
-- Portal SSO-VR Registration Script for `commite-app` (3 Canonical Roles)
--
-- Canonical Roles ONLY:
--   1. SUPERADMIN — ผู้ดูแลระบบสูงสุด (SuperAdmin) [hierarchy_level = 100]
--   2. ADMIN      — ผู้ดูแลระบบ (Admin สำนักงาน/กอง, ส่วน/ฝ่าย) [hierarchy_level = 50]
--   3. USER       — ผู้ใช้งานทั่วไป (ดูข้อมูลและรายงาน) [hierarchy_level = 10]
--
-- Idempotent DATA-ONLY script (ZERO DDL alterations to `public` schema).
-- =============================================================================

DO $$
DECLARE
  v_webapp_id uuid;
BEGIN
  -- 1. Upsert `commite-app` into public.webapps (preserves customized production url on conflict)
  INSERT INTO public.webapps (
    app_code,
    name,
    description,
    url,
    icon,
    color,
    status,
    auto_grant_on_provision,
    sort_order
  ) VALUES (
    'commite-app',
    'ระบบบริหารจัดการรายชื่อคณะกรรมการ',
    'ระบบบริหารจัดการรายชื่อคณะกรรมการจัดซื้อจัดจ้าง ตรวจรับพัสดุ ตรวจสอบเงื่อนไขเว้น 1 โครงการ และออกรายงาน (Schema: commiteapp)',
    'https://commite-stb.pages.dev/sso-callback',
    'fa-users-gear',
    '#007B3E',
    'ACTIVE',
    false,
    30
  )
  ON CONFLICT (app_code) DO UPDATE
  SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    icon = EXCLUDED.icon,
    color = EXCLUDED.color,
    status = 'ACTIVE',
    updated_at = now()
  RETURNING id INTO v_webapp_id;

  -- 2. Upsert the 3 canonical `commite-app` roles: SUPERADMIN (100), ADMIN (50), USER (10)
  INSERT INTO public.webapp_roles (
    webapp_id, role_code, role_name_th, description, hierarchy_level, color_hex,
    is_default_on_grant, is_app_admin, allow_scoped_admin_grant, sort_order, is_active
  ) VALUES
    (
      v_webapp_id,
      'SUPERADMIN',
      'ผู้ดูแลระบบสูงสุด (SuperAdmin)',
      'จัดการโครงการและคณะกรรมการทั้งหมด จัดการประเภทคณะกรรมการ แท็ก ตั้งค่าระบบ ปลดล็อกเงื่อนไข และดูประวัติการใช้งาน',
      100,
      '#BE123C',
      false,
      true,
      false,
      1,
      true
    ),
    (
      v_webapp_id,
      'ADMIN',
      'ผู้ดูแลระบบ (Admin สำนักงาน/กอง, ส่วน/ฝ่าย)',
      'ระดับสำนักงาน/กอง (Lv2) สามารถเพิ่ม/แก้ไข/ลบโครงการและคณะกรรมการได้ ระดับส่วน/ฝ่าย (Lv3) ดูข้อมูลและรายงาน',
      50,
      '#D97706',
      false,
      false,
      true,
      2,
      true
    ),
    (
      v_webapp_id,
      'USER',
      'ผู้ใช้งานทั่วไป',
      'ดูภาพรวมโครงการ รายชื่อคณะกรรมการ คะแนนสะสม และพิมพ์รายงาน',
      10,
      '#007B3E',
      true,
      false,
      true,
      3,
      true
    )
  ON CONFLICT (webapp_id, role_code) DO UPDATE
  SET
    role_name_th = EXCLUDED.role_name_th,
    description = EXCLUDED.description,
    hierarchy_level = EXCLUDED.hierarchy_level,
    color_hex = EXCLUDED.color_hex,
    is_default_on_grant = EXCLUDED.is_default_on_grant,
    is_app_admin = EXCLUDED.is_app_admin,
    allow_scoped_admin_grant = EXCLUDED.allow_scoped_admin_grant,
    sort_order = EXCLUDED.sort_order,
    is_active = true,
    updated_at = now();

  -- 3. Attach PDPA Least-Privilege API scopes
  INSERT INTO public.webapp_scopes (webapp_id, scope_code)
  VALUES
    (v_webapp_id, 'permission:read'),
    (v_webapp_id, 'reference:read'),
    (v_webapp_id, 'position:read'),
    (v_webapp_id, 'personnel:read')
  ON CONFLICT (webapp_id, scope_code) DO NOTHING;

  -- 4. Register allowed SPA origins (Cloudflare Pages + GitHub Pages + Local Dev)
  INSERT INTO public.webapp_allowed_origins (webapp_id, origin_url)
  VALUES
    (v_webapp_id, 'https://commite-stb.pages.dev'),
    (v_webapp_id, 'https://stb6636.github.io'),
    (v_webapp_id, 'http://localhost:5175')
  ON CONFLICT (webapp_id, origin_url) DO NOTHING;
END $$;
