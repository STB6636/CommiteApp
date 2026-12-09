import { supabase } from '@/lib/supabaseClient';
import { formatFySeqLabel } from '@/utils/fiscalYear';
import type {
  CommiteAuditLog,
  CommiteCommittee,
  CommiteDbHealth,
  CommiteMember,
  CommiteProject,
  CommitePurgeResult,
  CommiteSettingRow,
  CommiteUserPreferences,
  CommitteeGroupKey,
  CommitteeTypeItem,
  LogCronStatus,
  ProjectTagItem,
  SaveProjectPayload,
} from '@/types/commite.types';

const GROUP_ORDER: ReadonlyArray<CommitteeGroupKey> = ['ก', 'ข', 'ค', 'ง'];

function sortCommittees(committees: CommiteCommittee[] | undefined): CommiteCommittee[] {
  if (!Array.isArray(committees)) return [];
  return [...committees].sort((a, b) => {
    const ia = GROUP_ORDER.indexOf(a.group_key);
    const ib = GROUP_ORDER.indexOf(b.group_key);
    const rankA = ia >= 0 ? ia : 99;
    const rankB = ib >= 0 ? ib : 99;
    if (rankA !== rankB) return rankA - rankB;
    return String(a.created_at || '').localeCompare(String(b.created_at || ''));
  });
}

function hydrateProjectRow(raw: CommiteProject): CommiteProject {
  const committees = sortCommittees(raw.committees).map((c) => ({
    ...c,
    unlock: Boolean(c.unlock),
    members: Array.isArray(c.members) ? c.members : [],
  }));
  return {
    ...raw,
    allow_same_tor_inspect: Boolean(raw.allow_same_tor_inspect),
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    seq_label: raw.seq_label || formatFySeqLabel(raw.fy_seq, raw.fy),
    committees,
  };
}

function parseFyFilter(fy?: string | number | null): number | null {
  if (fy === undefined || fy === null || fy === '' || fy === 'all') return null;
  const num = Number(fy);
  return Number.isFinite(num) && num > 2400 ? Math.trunc(num) : null;
}

export interface RenameCommitteeTypeResult {
  ok: boolean;
  id: string;
  old_name: string;
  new_name: string;
  affected_committees: number;
}

export interface RenameProjectTagResult {
  ok: boolean;
  id: string;
  old_name: string;
  new_name: string;
  affected_projects: number;
}

export interface DeleteProjectResult {
  ok: boolean;
  id: string;
  fy: number | null;
}

export interface BackfillFySeqResult {
  ok: boolean;
  updated_projects: number;
  fy_count: number;
}

export const commiteService = {
  /** Lists projects (optionally filtered by fiscal year) with nested committees & members. */
  async listProjects(fy?: string): Promise<CommiteProject[]> {
    let query = supabase
      .from('projects')
      .select('*, committees(*, members:committee_members(*))')
      .order('seq', { ascending: true });

    const fyNum = parseFyFilter(fy);
    if (fyNum !== null) {
      query = query.eq('fy', fyNum);
    }

    const { data, error } = await query;
    if (error) throw error;
    return ((data ?? []) as CommiteProject[]).map(hydrateProjectRow);
  },

  /** Fetches a single project by UUID with nested committees & members. */
  async getProjectById(id: string): Promise<CommiteProject | null> {
    const trimmed = String(id || '').trim();
    if (!trimmed) return null;

    const { data, error } = await supabase
      .from('projects')
      .select('*, committees(*, members:committee_members(*))')
      .eq('id', trimmed)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;
    return hydrateProjectRow(data as CommiteProject);
  },

  /** Atomically creates or updates a project, its committees, members, fy_seq & audit log. */
  async saveProject(payload: SaveProjectPayload): Promise<CommiteProject> {
    const { data, error } = await supabase.rpc('rpc_save_project', {
      p_payload: payload,
    });
    if (error) throw error;
    return hydrateProjectRow(data as CommiteProject);
  },

  /** Atomically deletes a project, reindexes fy_seq, and writes an audit log entry. */
  async deleteProject(id: string): Promise<DeleteProjectResult> {
    const { data, error } = await supabase.rpc('rpc_delete_project', {
      p_project_id: id,
    });
    if (error) throw error;
    return data as DeleteProjectResult;
  },

  /** Lists committee_members rows (optionally filtered by fiscal year). */
  async listAllMembers(fy?: string): Promise<CommiteMember[]> {
    let query = supabase
      .from('committee_members')
      .select('*')
      .order('created_at', { ascending: true });

    const fyNum = parseFyFilter(fy);
    if (fyNum !== null) {
      query = query.eq('fy', fyNum);
    }

    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []) as CommiteMember[];
  },

  // ---------------------------------------------------------------------------
  // Committee Types Master (`commiteapp.committee_types`)
  // ---------------------------------------------------------------------------
  async listCommitteeTypes(): Promise<CommitteeTypeItem[]> {
    const { data, error } = await supabase
      .from('committee_types')
      .select('*')
      .order('seq', { ascending: true })
      .order('name', { ascending: true });

    if (error) throw error;
    return (data ?? []) as CommitteeTypeItem[];
  },

  async saveCommitteeTypesBatch(names: string[]): Promise<CommitteeTypeItem[]> {
    const cleaned = Array.from(
      new Set(names.map((n) => String(n || '').trim()).filter(Boolean))
    );
    if (cleaned.length === 0) return [];

    const existing = await this.listCommitteeTypes();
    const existingNames = new Set(existing.map((item) => item.name.trim()));
    let maxSeq = existing.reduce((acc, item) => Math.max(acc, Number(item.seq || 0)), 0);

    const toInsert = cleaned
      .filter((name) => !existingNames.has(name))
      .map((name) => {
        maxSeq += 1;
        return { name, seq: maxSeq, is_active: true };
      });

    if (toInsert.length === 0) return [];

    const { data, error } = await supabase
      .from('committee_types')
      .insert(toInsert)
      .select('*');

    if (error) throw error;
    return (data ?? []) as CommitteeTypeItem[];
  },

  async renameCommitteeType(id: string, newName: string): Promise<RenameCommitteeTypeResult> {
    const { data, error } = await supabase.rpc('rpc_rename_committee_type', {
      p_id: id,
      p_new_name: newName.trim(),
    });
    if (error) throw error;
    return data as RenameCommitteeTypeResult;
  },

  async deleteCommitteeType(id: string): Promise<void> {
    const { error } = await supabase.from('committee_types').delete().eq('id', id);
    if (error) throw error;
  },

  async reorderCommitteeTypes(orderedIds: string[]): Promise<void> {
    const updates = orderedIds
      .map((id) => String(id || '').trim())
      .filter(Boolean)
      .map((id, idx) =>
        supabase
          .from('committee_types')
          .update({ seq: idx + 1 })
          .eq('id', id)
      );

    const results = await Promise.all(updates);
    const failed = results.find((r) => r.error);
    if (failed?.error) throw failed.error;
  },

  // ---------------------------------------------------------------------------
  // Project Tags Master (`commiteapp.project_tags`)
  // ---------------------------------------------------------------------------
  async listProjectTags(): Promise<ProjectTagItem[]> {
    const { data, error } = await supabase
      .from('project_tags')
      .select('*')
      .order('seq', { ascending: true })
      .order('name', { ascending: true });

    if (error) throw error;
    return (data ?? []) as ProjectTagItem[];
  },

  async saveProjectTagsBatch(names: string[]): Promise<ProjectTagItem[]> {
    const cleaned = Array.from(
      new Set(names.map((n) => String(n || '').trim()).filter(Boolean))
    );
    if (cleaned.length === 0) return [];

    const existing = await this.listProjectTags();
    const existingNames = new Set(existing.map((item) => item.name.trim()));
    let maxSeq = existing.reduce((acc, item) => Math.max(acc, Number(item.seq || 0)), 0);

    const toInsert = cleaned
      .filter((name) => !existingNames.has(name))
      .map((name) => {
        maxSeq += 1;
        return { name, seq: maxSeq, is_active: true };
      });

    if (toInsert.length === 0) return [];

    const { data, error } = await supabase
      .from('project_tags')
      .insert(toInsert)
      .select('*');

    if (error) throw error;
    return (data ?? []) as ProjectTagItem[];
  },

  async renameProjectTag(id: string, newName: string): Promise<RenameProjectTagResult> {
    const { data, error } = await supabase.rpc('rpc_rename_project_tag', {
      p_id: id,
      p_new_name: newName.trim(),
    });
    if (error) throw error;
    return data as RenameProjectTagResult;
  },

  async deleteProjectTag(id: string): Promise<void> {
    const { error } = await supabase.from('project_tags').delete().eq('id', id);
    if (error) throw error;
  },

  async reorderProjectTags(orderedIds: string[]): Promise<void> {
    const updates = orderedIds
      .map((id) => String(id || '').trim())
      .filter(Boolean)
      .map((id, idx) =>
        supabase
          .from('project_tags')
          .update({ seq: idx + 1 })
          .eq('id', id)
      );

    const results = await Promise.all(updates);
    const failed = results.find((r) => r.error);
    if (failed?.error) throw failed.error;
  },

  // ---------------------------------------------------------------------------
  // App Settings (`commiteapp.app_settings`)
  // ---------------------------------------------------------------------------
  async listSettingRows(): Promise<CommiteSettingRow[]> {
    const { data, error } = await supabase
      .from('app_settings')
      .select('*')
      .order('key', { ascending: true });

    if (error) throw error;
    return (data ?? []) as CommiteSettingRow[];
  },

  async listSettings(): Promise<Record<string, string>> {
    const rows = await this.listSettingRows();
    const map: Record<string, string> = {};
    for (const row of rows) {
      map[row.key] = row.value ?? '';
    }
    return map;
  },

  async saveSettings(entries: Record<string, string>): Promise<void> {
    const keys = Object.keys(entries);
    if (keys.length === 0) return;

    const { data: sessionData } = await supabase.auth.getSession();
    const uid = sessionData.session?.user?.id ?? null;

    const rows = keys.map((key) => ({
      key,
      value: String(entries[key] ?? ''),
      updated_by: uid,
    }));

    const { error } = await supabase
      .from('app_settings')
      .upsert(rows, { onConflict: 'key' });

    if (error) throw error;
  },

  // ---------------------------------------------------------------------------
  // Audit Logs, Cron & Maintenance RPCs
  // ---------------------------------------------------------------------------
  async listAuditLogs(limit = 300): Promise<CommiteAuditLog[]> {
    const safeLimit = Math.min(2000, Math.max(1, Math.trunc(Number(limit) || 300)));
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(safeLimit);

    if (error) throw error;
    return (data ?? []) as CommiteAuditLog[];
  },

  async purgeOldLogs(): Promise<number> {
    const { data, error } = await supabase.rpc('rpc_purge_old_logs');
    if (error) throw error;
    return Number(data ?? 0);
  },

  async getLogCronStatus(): Promise<LogCronStatus> {
    const { data, error } = await supabase.rpc('fn_get_log_cron_status');
    if (error) throw error;
    return data as LogCronStatus;
  },

  async setLogCronEnabled(enabled: boolean): Promise<LogCronStatus> {
    const { data, error } = await supabase.rpc('fn_set_log_cron_enabled', {
      p_enabled: Boolean(enabled),
    });
    if (error) throw error;
    return data as LogCronStatus;
  },

  async backfillFySeq(): Promise<BackfillFySeqResult> {
    const { data, error } = await supabase.rpc('rpc_backfill_fy_seq');
    if (error) throw error;
    return data as BackfillFySeqResult;
  },

  async getDbHealth(): Promise<CommiteDbHealth> {
    const { data, error } = await supabase.rpc('rpc_get_db_health');
    if (error) throw error;
    return data as CommiteDbHealth;
  },

  async purgeTestData(
    mode: 'test_transactions' | 'audit_logs_only'
  ): Promise<CommitePurgeResult> {
    const { data, error } = await supabase.rpc('rpc_purge_test_data', {
      p_mode: mode,
    });
    if (error) throw error;
    return data as CommitePurgeResult;
  },

  // ---------------------------------------------------------------------------
  // User Preferences (`commiteapp.user_preferences`)
  // ---------------------------------------------------------------------------
  async getUserPreferences(): Promise<CommiteUserPreferences | null> {
    const { data: sessionData } = await supabase.auth.getSession();
    const uid = sessionData.session?.user?.id;
    if (!uid) return null;

    const { data, error } = await supabase
      .from('user_preferences')
      .select('*')
      .eq('user_id', uid)
      .maybeSingle();

    if (error) throw error;
    return (data as CommiteUserPreferences | null) ?? null;
  },

  async saveUserPreferences(prefs: {
    theme: 'light' | 'dark';
    default_fy: string;
  }): Promise<CommiteUserPreferences | null> {
    const { data: sessionData } = await supabase.auth.getSession();
    const uid = sessionData.session?.user?.id;
    if (!uid) return null;

    const { data, error } = await supabase
      .from('user_preferences')
      .upsert(
        {
          user_id: uid,
          theme: prefs.theme === 'dark' ? 'dark' : 'light',
          default_fy: String(prefs.default_fy || 'all'),
        },
        { onConflict: 'user_id' }
      )
      .select('*')
      .single();

    if (error) throw error;
    return data as CommiteUserPreferences;
  },
};
