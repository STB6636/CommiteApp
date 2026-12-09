import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CommiteDbHealth,
  CommitePurgeResult,
  SaveProjectPayload,
} from '@/types/commite.types';

const rpcMock = vi.fn();

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpcMock(...args),
  },
}));

import { commiteService } from '@/services/commiteService';

describe('commiteService v2.3 DB management & allow_same_tor_inspect', () => {
  beforeEach(() => {
    rpcMock.mockReset();
  });

  it('getDbHealth calls rpc_get_db_health and returns health payload', async () => {
    const mockHealth: CommiteDbHealth = {
      counts: {
        projects: 12,
        committees: 24,
        committee_members: 72,
        committee_types: 6,
        project_tags: 4,
        app_settings: 5,
        user_preferences: 3,
        audit_logs: 40,
      },
      integrity: {
        orphan_projects: 0,
        empty_committees: 1,
        total_fys: 2,
        missing_fy_seq: 0,
      },
      checked_at: '2026-04-10T00:00:00.000Z',
    };
    rpcMock.mockResolvedValueOnce({ data: mockHealth, error: null });

    const res = await commiteService.getDbHealth();
    expect(rpcMock).toHaveBeenCalledWith('rpc_get_db_health');
    expect(res).toEqual(mockHealth);
  });

  it('getDbHealth throws when RPC returns an error', async () => {
    const err = new Error('Forbidden');
    rpcMock.mockResolvedValueOnce({ data: null, error: err });
    await expect(commiteService.getDbHealth()).rejects.toThrow('Forbidden');
  });

  it('purgeTestData calls rpc_purge_test_data with p_mode=test_transactions', async () => {
    const mockResult: CommitePurgeResult = {
      ok: true,
      mode: 'test_transactions',
      deleted: {
        projects: 5,
        committees: 10,
        committee_members: 30,
        audit_logs: 12,
      },
    };
    rpcMock.mockResolvedValueOnce({ data: mockResult, error: null });

    const res = await commiteService.purgeTestData('test_transactions');
    expect(rpcMock).toHaveBeenCalledWith('rpc_purge_test_data', {
      p_mode: 'test_transactions',
    });
    expect(res).toEqual(mockResult);
  });

  it('purgeTestData calls rpc_purge_test_data with p_mode=audit_logs_only', async () => {
    const mockResult: CommitePurgeResult = {
      ok: true,
      mode: 'audit_logs_only',
      deleted: {
        audit_logs: 18,
      },
    };
    rpcMock.mockResolvedValueOnce({ data: mockResult, error: null });

    const res = await commiteService.purgeTestData('audit_logs_only');
    expect(rpcMock).toHaveBeenCalledWith('rpc_purge_test_data', {
      p_mode: 'audit_logs_only',
    });
    expect(res).toEqual(mockResult);
  });

  it('saveProject forwards allow_same_tor_inspect and hydrates boolean flag', async () => {
    const payload: SaveProjectPayload = {
      name: 'โครงการทดสอบ',
      work_type: 'การจัดซื้อ',
      nature: 'ภายในสังกัด',
      proj_date: '2026-04-10',
      allow_same_tor_inspect: true,
      committees: [],
    };
    rpcMock.mockResolvedValueOnce({
      data: {
        id: 'proj-1',
        seq: 1,
        fy_seq: 1,
        name: 'โครงการทดสอบ',
        detail: '',
        work_type: 'การจัดซื้อ',
        work_type_other: '',
        nature: 'ภายในสังกัด',
        proj_date: '2026-04-10',
        fy: 2569,
        tags: [],
        status: 'ดำเนินการ',
        allow_same_tor_inspect: true,
        created_by: 'u-1',
        created_by_name: 'Admin',
        created_at: '2026-04-10T00:00:00.000Z',
        updated_at: '2026-04-10T00:00:00.000Z',
        committees: [],
      },
      error: null,
    });

    const saved = await commiteService.saveProject(payload);
    expect(rpcMock).toHaveBeenCalledWith('rpc_save_project', { p_payload: payload });
    expect(saved.allow_same_tor_inspect).toBe(true);
  });
});
