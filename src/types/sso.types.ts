export type PortalCoreRole = 'SUPERADMIN' | 'ADMIN' | 'USER';

export interface PortalAdminScope {
  scope_level_no: 2 | 3;
  org_unit_id: string;
  org_unit_name?: string | null;
  parent_office_id?: string | null;
}

export interface PortalAppPermission {
  role_code: string;
  role_name_th: string;
  hierarchy_level: number;
  admin_scope?: PortalAdminScope | null;
}

export interface PortalPersonnelSummary {
  id: string;
  full_name?: string;
  prefix_name?: string;
  first_name?: string;
  last_name?: string;
  position_name?: string;
  position_level_name?: string;
  position_display?: string;
  office_id?: string | null;
  office_name?: string | null;
  department_id?: string | null;
  department_name?: string | null;
  division_id?: string | null;
  division_name?: string | null;
  photo_path?: string | null;
  email?: string | null;
  phone_number?: string | null;
}

export interface PortalSsoUser {
  id: string;
  username?: string;
  email?: string | null;
  role: PortalCoreRole;
  status?: string;
  personnel_id?: string | null;
  must_change_credential?: boolean;
  admin_scope?: PortalAdminScope | null;
}

export interface PortalSsoExchangeResponse {
  success: boolean;
  user: PortalSsoUser;
  personnel: PortalPersonnelSummary | null;
  app_permission: PortalAppPermission | null;
  otp_hash?: string | null;
}

export interface PortalMeResponse {
  success: boolean;
  user: PortalSsoUser;
  personnel: PortalPersonnelSummary | null;
  app_permission: PortalAppPermission | null;
}

export interface PortalOrgUnitLevelRow {
  id: string;
  level_no: number;
  code?: string | null;
  name_th?: string | null;
}

export interface PortalOrgUnitRow {
  id: string;
  level_id?: string | null;
  parent_id: string | null;
  level_no: number;
  code?: string | null;
  name_th: string;
  short_name?: string | null;
  sort_order?: number | null;
  is_active?: boolean;
}

export interface PortalPersonnelDirectoryRow {
  id: string;
  full_name: string;
  prefix_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  position_type_name?: string | null;
  employment_type_name?: string | null;
  position_name?: string | null;
  position_level_name?: string | null;
  position_display?: string | null;
  bureau_id?: string | null;
  bureau_name?: string | null;
  office_id?: string | null;
  office_name?: string | null;
  department_id?: string | null;
  department_name?: string | null;
  division_id?: string | null;
  division_name?: string | null;
  status_id?: string | null;
  status_name?: string | null;
  allows_account_provision?: boolean | null;
}
