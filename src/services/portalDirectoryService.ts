import { isSupabaseConfigured, supabase } from '@/lib/supabaseClient';
import { createPortalClient } from '@/lib/portalClient';
import { PortalApiError } from '@/lib/portal-sso-sdk';
import { useAuthStore } from '@/stores/useAuthStore';
import { SESSION_REVOKED_MESSAGE } from '@/services/ssoService';
import type {
  PortalOrgUnitLevelRow,
  PortalOrgUnitRow,
  PortalPersonnelDirectoryRow,
} from '@/types/sso.types';
import type { CommitePersonnelPoolRow } from '@/types/commite.types';

interface RawPortalOrgUnit {
  id: string;
  level_id?: string | null;
  level_no?: number | null;
  parent_id?: string | null;
  code?: string | null;
  name_th: string;
  short_name?: string | null;
  sort_order?: number | null;
  is_active?: boolean;
}

interface RawOrgUnitsApiResponse {
  success?: boolean;
  levels?: PortalOrgUnitLevelRow[];
  data?: RawPortalOrgUnit[];
}

/**
 * Resolves `level_no` (1..4) for `public.org_units` rows returned by Portal SSO
 * `GET /portal-api/org-units` or direct `public.org_units` queries.
 */
export function normalizePortalOrgUnits(
  payload: RawOrgUnitsApiResponse | null | undefined
): PortalOrgUnitRow[] {
  const units = Array.isArray(payload?.data) ? payload.data : [];
  if (units.length === 0) return [];

  const levelNoById = new Map<string, number>();
  for (const lvl of payload?.levels ?? []) {
    if (lvl?.id && Number.isFinite(Number(lvl.level_no))) {
      levelNoById.set(lvl.id, Number(lvl.level_no));
    }
  }

  const unitById = new Map(units.map((u) => [u.id, u]));
  const inferDepth = (unit: RawPortalOrgUnit): number => {
    let depth = 1;
    let cursor = unit.parent_id ?? null;
    const seen = new Set<string>([unit.id]);
    while (cursor && !seen.has(cursor) && depth < 4) {
      seen.add(cursor);
      const parent = unitById.get(cursor);
      if (!parent) break;
      depth += 1;
      cursor = parent.parent_id ?? null;
    }
    return depth;
  };

  return units.map((u) => {
    const resolvedLevel =
      (u.level_id ? levelNoById.get(u.level_id) : undefined) ??
      (Number.isFinite(Number(u.level_no)) && Number(u.level_no) > 0
        ? Number(u.level_no)
        : inferDepth(u));

    return {
      id: u.id,
      level_id: u.level_id ?? null,
      parent_id: u.parent_id ?? null,
      level_no: resolvedLevel,
      code: u.code ?? null,
      name_th: u.name_th,
      short_name: u.short_name ?? null,
      sort_order: u.sort_order ?? null,
      is_active: u.is_active,
    };
  });
}

let refreshInFlight: Promise<string | null> | null = null;

async function refreshSessionSingleFlight(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = supabase.auth
      .refreshSession()
      .then(({ data, error }) => (error ? null : data.session?.access_token ?? null))
      .catch(() => null)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

async function getSessionAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? '';
}

async function withPortalAuthRetry<T>(
  runner: (token: string) => Promise<T>,
  emptyValue: T
): Promise<T> {
  const token = await getSessionAccessToken();
  if (!token) return emptyValue;

  try {
    return await runner(token);
  } catch (err) {
    if (!(err instanceof PortalApiError) || err.status !== 401) {
      throw err;
    }

    const refreshedToken = await refreshSessionSingleFlight();
    if (refreshedToken && refreshedToken !== token) {
      try {
        return await runner(refreshedToken);
      } catch (retryErr) {
        if (!(retryErr instanceof PortalApiError) || retryErr.status !== 401) {
          throw retryErr;
        }
      }
    }

    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    useAuthStore.getState().setBlocked('SESSION_EXPIRED', SESSION_REVOKED_MESSAGE);
    throw err;
  }
}

export const UNSPECIFIED_EMPLOYMENT_TYPE = 'ไม่ระบุประเภทบุคลากร';

/**
 * Parses the JSON-encoded `enabledEmploymentTypes` app setting into a
 * deduplicated list of non-empty trimmed employment type labels.
 * Returns `[]` on empty or invalid JSON, which means "all types enabled".
 */
export function parseEnabledEmploymentTypes(raw: string | undefined | null): string[] {
  const text = String(raw ?? '').trim();
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      out.push(trimmed);
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Filters a personnel pool by the enabled employment type names.
 * When `enabledTypes` is empty, all rows are returned unchanged.
 */
export function filterPersonnelByEnabledTypes(
  rows: CommitePersonnelPoolRow[],
  enabledTypes: ReadonlyArray<string>
): CommitePersonnelPoolRow[] {
  if (enabledTypes.length === 0) return rows;
  const allowed = new Set(enabledTypes);
  return rows.filter((row) => {
    const label = (row.employment_type_name || '').trim() || UNSPECIFIED_EMPLOYMENT_TYPE;
    return allowed.has(label);
  });
}

async function readEnabledEmploymentTypesSafe(): Promise<string[]> {
  if (!isSupabaseConfigured && !('mock' in supabase.from)) {
    return [];
  }
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'enabledEmploymentTypes')
      .maybeSingle();
    if (error) return [];
    return parseEnabledEmploymentTypes((data as { value?: string | null } | null)?.value);
  } catch {
    return [];
  }
}

export const portalDirectoryService = {
  /**
   * Loads organizational hierarchy (`public.org_units`) from Portal SSO
   * via `GET /portal-api/org-units` with direct `public.org_units` fallback.
   */
  async listOrgUnits(): Promise<PortalOrgUnitRow[]> {
    // Direct PostgREST query to public.org_units first (avoids Edge Function cold-start & double-hop)
    if (isSupabaseConfigured) {
      try {
        const [{ data: levels, error: levelsErr }, { data: units, error: unitsErr }] =
          await Promise.all([
            supabase.schema('public').from('org_unit_levels').select('id, level_no, code, name_th'),
            supabase
              .schema('public')
              .from('org_units')
              .select('id, level_id, parent_id, code, name_th, short_name, sort_order, is_active')
              .eq('is_active', true)
              .order('sort_order', { ascending: true }),
          ]);
        if (!levelsErr && !unitsErr && Array.isArray(units) && units.length > 0) {
          return normalizePortalOrgUnits({
            levels: (levels ?? []) as PortalOrgUnitLevelRow[],
            data: units as RawPortalOrgUnit[],
          });
        }
      } catch {
        // Fall back to Portal API below
      }
    }

    return await withPortalAuthRetry(async (token) => {
      const client = createPortalClient(token);
      const res = (await client.getOrgUnits()) as RawOrgUnitsApiResponse;
      return normalizePortalOrgUnits(res);
    }, []);
  },

  /**
   * Loads active personnel directory (`public.v_personnel_directory`) from Portal SSO
   * for committee member selection.
   */
  async listPersonnel(): Promise<PortalPersonnelDirectoryRow[]> {
    try {
      return await withPortalAuthRetry(async (token) => {
        const client = createPortalClient(token);
        const res = (await client.getPersonnel()) as {
          success?: boolean;
          data?: PortalPersonnelDirectoryRow[];
        };
        return Array.isArray(res?.data) ? res.data : [];
      }, []);
    } catch (err) {
      if (err instanceof PortalApiError && err.status === 401) throw err;
      const { data, error } = await supabase
        .schema('public')
        .from('v_personnel_directory')
        .select(
          'id, full_name, prefix_name, first_name, last_name, position_type_name, employment_type_name, position_name, position_level_name, position_display, bureau_id, bureau_name, office_id, office_name, department_id, department_name, division_id, division_name, status_id, status_name, allows_account_provision'
        )
        .order('full_name', { ascending: true });
      if (error) throw error;
      return (data ?? []) as PortalPersonnelDirectoryRow[];
    }
  },

  /**
   * Loads the full non-PII personnel pool for committee selection via
   * `commiteapp.rpc_get_personnel_pool()`, falling back to `listPersonnel()`.
   * When `options?.includeAll` is true, returns all rows unfiltered; otherwise
   * applies `enabledEmploymentTypes` from `commiteapp.app_settings`.
   */
  async getPersonnelPool(options?: { includeAll?: boolean }): Promise<CommitePersonnelPoolRow[]> {
    const fetchRpcPool = async (): Promise<CommitePersonnelPoolRow[] | null> => {
      try {
        const { data, error } = await supabase.rpc('rpc_get_personnel_pool');
        if (error) throw error;
        if (Array.isArray(data)) {
          return data as CommitePersonnelPoolRow[];
        }
      } catch {
        // Fallback to Portal SSO / public directory query
      }
      return null;
    };

    // Run RPC pool fetch and enabledEmploymentTypes fetch in parallel to eliminate sequential waterfall
    const [rpcPool, enabledTypes] = await Promise.all([
      fetchRpcPool(),
      options?.includeAll ? Promise.resolve([] as string[]) : readEnabledEmploymentTypesSafe(),
    ]);

    let pool = rpcPool;
    if (!pool) {
      const rows = await this.listPersonnel();
      pool = rows.map((row) => ({
        id: row.id,
        prefix_name: row.prefix_name ?? null,
        first_name: row.first_name ?? null,
        last_name: row.last_name ?? null,
        full_name: row.full_name,
        position_type_name: row.position_type_name ?? null,
        employment_type_name: row.employment_type_name ?? null,
        position_name: row.position_name ?? null,
        position_level_name: row.position_level_name ?? null,
        bureau_id: row.bureau_id ?? null,
        bureau_name: row.bureau_name ?? null,
        office_id: row.office_id ?? null,
        office_name: row.office_name ?? null,
        department_id: row.department_id ?? null,
        department_name: row.department_name ?? null,
        division_id: row.division_id ?? null,
        division_name: row.division_name ?? null,
        status_name: row.status_name ?? null,
      }));
    }

    if (options?.includeAll) {
      return pool;
    }

    return filterPersonnelByEnabledTypes(pool, enabledTypes);
  },
};
