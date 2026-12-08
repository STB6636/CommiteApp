import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveRouterConfig } from '@/lib/routerConfig';
import {
  PORTAL_HANDSHAKE_SESSION_KEY,
  hasPortalHandshakeFlag,
  markPortalHandshakeFlag,
  useAuthStore,
  isCommiteSuperAdmin,
  isCommiteAdminOrAbove,
} from '@/stores/useAuthStore';
import {
  normalizePortalOrgUnits,
  portalDirectoryService,
} from '@/services/portalDirectoryService';
import { verifyExistingPortalSession } from '@/services/ssoService';
import { supabase } from '@/lib/supabaseClient';
import { extractSsoTokenFromLocation, stripSsoTokenFromUrl } from '@/lib/portalClient';

describe('Commite App Bootstrap Verification', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    useAuthStore.setState({
      hydrated: false,
      ssoVerified: false,
      user: null,
      personnel: null,
      appPermission: null,
      blockReason: null,
      blockMessage: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('routerConfig', () => {
    it('resolves explicit browser mode with normalized basename', () => {
      expect(resolveRouterConfig('browser', '/CommiteApp/', 'example.pages.dev')).toEqual({
        mode: 'browser',
        basename: '/CommiteApp',
      });
    });

    it('resolves explicit hash mode and normalizes relative base path', () => {
      expect(resolveRouterConfig('hash', './', 'stb6636.github.io')).toEqual({
        mode: 'hash',
        basename: '/',
      });
    });

    it('infers hash mode on github.io and browser mode on custom/cloudflare hosts when mode is omitted', () => {
      expect(resolveRouterConfig(undefined, '/', 'stb6636.github.io')).toEqual({
        mode: 'hash',
        basename: '/',
      });
      expect(resolveRouterConfig(undefined, '/', 'commite.pages.dev')).toEqual({
        mode: 'browser',
        basename: '/',
      });
    });
  });

  describe('useAuthStore portal handshake flag & roles', () => {
    it('toggles sessionStorage portal handshake flag cleanly', () => {
      expect(hasPortalHandshakeFlag()).toBe(false);
      markPortalHandshakeFlag(true);
      expect(window.sessionStorage.getItem(PORTAL_HANDSHAKE_SESSION_KEY)).toBe('1');
      expect(hasPortalHandshakeFlag()).toBe(true);

      markPortalHandshakeFlag(false);
      expect(hasPortalHandshakeFlag()).toBe(false);
    });

    it('sets and clears handshake flag via setSession and clearAuth', () => {
      useAuthStore.getState().setSession({
        user: { id: 'u1', username: 'admin01', role: 'ADMIN' },
        personnel: { id: 'p1', full_name: 'นายทดสอบ ระบบ' },
        appPermission: { role_code: 'ADMIN', role_name_th: 'ผู้ดูแลระบบ', hierarchy_level: 50 },
      });

      expect(useAuthStore.getState().ssoVerified).toBe(true);
      expect(hasPortalHandshakeFlag()).toBe(true);
      expect(isCommiteAdminOrAbove(useAuthStore.getState().user, useAuthStore.getState().appPermission)).toBe(true);
      expect(isCommiteSuperAdmin(useAuthStore.getState().user, useAuthStore.getState().appPermission)).toBe(false);

      useAuthStore.getState().clearAuth('SIGNED_OUT', 'Signed out');
      expect(useAuthStore.getState().ssoVerified).toBe(false);
      expect(hasPortalHandshakeFlag()).toBe(false);
    });
  });

  describe('portalDirectoryService & SSO URL helpers', () => {
    it('exports listOrgUnits, listPersonnel, and listPositionNames', () => {
      expect(typeof portalDirectoryService.listOrgUnits).toBe('function');
      expect(typeof portalDirectoryService.listPersonnel).toBe('function');
      expect(typeof portalDirectoryService.listPositionNames).toBe('function');
    });

    it('normalizes org_units level_no from levels lookup or parent hierarchy', () => {
      const normalized = normalizePortalOrgUnits({
        levels: [
          { id: 'lvl-1', level_no: 1 },
          { id: 'lvl-2', level_no: 2 },
        ],
        data: [
          { id: 'org-1', level_id: 'lvl-1', parent_id: null, name_th: 'สำนักเทศกิจ' },
          { id: 'org-2', level_id: 'lvl-2', parent_id: 'org-1', name_th: 'สำนักงานตรวจและบังคับการ' },
          { id: 'org-3', level_id: null, parent_id: 'org-2', name_th: 'ฝ่ายบริหารงานทั่วไป' },
        ],
      });

      expect(normalized.map((u) => [u.id, u.level_no])).toEqual([
        ['org-1', 1],
        ['org-2', 2],
        ['org-3', 3],
      ]);
      expect(normalizePortalOrgUnits(null)).toEqual([]);
    });

    it('extracts and strips sso_token from search and hash URLs', () => {
      expect(extractSsoTokenFromLocation('?sso_token=abc123', '')).toBe('abc123');
      expect(extractSsoTokenFromLocation('', '#/sso-callback?sso_token=xyz789&foo=bar')).toBe('xyz789');
      expect(stripSsoTokenFromUrl('http://localhost:5175/#/sso-callback?sso_token=xyz789&foo=bar')).toBe(
        '/#/sso-callback?foo=bar'
      );
    });

    it('listPersonnel fallback queries valid v_personnel_directory columns without nonexistent status column', async () => {
      vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
        data: { session: { access_token: 'mock-jwt' } as never },
        error: null,
      });
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Portal API unreachable'));

      let selectedColumns = '';
      const orderMock = vi.fn().mockResolvedValue({
        data: [{ id: 'p-1', full_name: 'นายทดสอบ ระบบ', status_id: 's-1', status_name: 'ปฏิบัติงาน' }],
        error: null,
      });
      const selectMock = vi.fn((cols: string) => {
        selectedColumns = cols;
        return { order: orderMock };
      });
      const fromMock = vi.fn().mockReturnValue({ select: selectMock });
      vi.spyOn(supabase, 'schema').mockReturnValue({ from: fromMock } as never);

      const rows = await portalDirectoryService.listPersonnel();

      expect(rows).toHaveLength(1);
      expect(rows[0]?.full_name).toBe('นายทดสอบ ระบบ');
      expect(fromMock).toHaveBeenCalledWith('v_personnel_directory');
      const cols = selectedColumns.split(',').map((c) => c.trim());
      expect(cols).toContain('status_id');
      expect(cols).toContain('status_name');
      expect(cols).toContain('allows_account_provision');
      expect(cols).not.toContain('status');
    });

    it('verifyExistingPortalSession blocks direct access and deduplicates concurrent calls', async () => {
      const [first, second] = await Promise.all([
        verifyExistingPortalSession(),
        verifyExistingPortalSession(),
      ]);

      expect(first).toBe(false);
      expect(second).toBe(false);
      expect(useAuthStore.getState().hydrated).toBe(true);
      expect(useAuthStore.getState().ssoVerified).toBe(false);
      expect(useAuthStore.getState().blockReason).toBe('DIRECT_ACCESS_BLOCKED');
    });
  });
});
