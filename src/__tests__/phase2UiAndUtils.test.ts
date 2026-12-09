import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatThaiDateShort,
  formatThaiDateFull,
  formatThaiDateTime,
  toIsoDate,
} from '@/utils/thaiDate';
import { fyOf, formatFySeqLabel, getCurrentThaiFY } from '@/utils/fiscalYear';
import {
  nv,
  normalizeCommitteeDisplayName,
  GRAD_L,
  GRAD_D,
  COM_PALETTE,
  getComPalettePair,
  WORK_COLOR,
  TW,
  formatFullName,
} from '@/utils/formatters';
import { useUiStore, STB_FY_STORAGE_KEY } from '@/stores/useUiStore';
import { confirmDialog, useConfirmStore } from '@/stores/useConfirmStore';
import { toast, useToastStore } from '@/stores/useToastStore';
import { buildCommiteMenuEntries, extractPublicSettingsMap } from '@/components/layout/CommiteShell';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('Phase 2: Pure Utils, Stores & Navigation Tree', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
    useToastStore.getState().clearToasts();
    useConfirmStore.setState({ current: null });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('thaiDate utilities', () => {
    it('formats short, full, datetime, and ISO dates correctly', () => {
      expect(formatThaiDateShort('2026-01-15')).toBe('15 ม.ค. 2569');
      expect(formatThaiDateFull('2026-10-01')).toBe('1 ตุลาคม 2569');
      expect(formatThaiDateTime('2026-01-15 09:05:00')).toBe('15 ม.ค. 2569 09:05');
      expect(toIsoDate('2026-01-15 14:30:00')).toBe('2026-01-15');
      expect(toIsoDate(new Date(2026, 0, 5))).toBe('2026-01-05');
    });

    it('handles empty, null, invalid calendar dates, and UTC ISO timezone consistency', () => {
      expect(formatThaiDateShort(null)).toBe('-');
      expect(formatThaiDateShort('', 'ว่าง')).toBe('ว่าง');
      expect(formatThaiDateFull('2026-02-31')).toBe('-');
      expect(formatThaiDateTime('not-a-date')).toBe('-');
      expect(toIsoDate('2026-02-31')).toBe('');
      expect(toIsoDate(undefined)).toBe('');

      // UTC ISO timestamp must convert consistently between toIsoDate and local Date
      const utcIso = '2026-01-15T20:00:00Z';
      const localDate = new Date(utcIso);
      const expectedIso = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, '0')}-${String(localDate.getDate()).padStart(2, '0')}`;
      expect(toIsoDate(utcIso)).toBe(expectedIso);
    });
  });

  describe('fiscalYear utilities', () => {
    it('computes Thai FY accurately across Sep 30 / Oct 1 boundary', () => {
      expect(fyOf('2025-09-30')).toBe(2568);
      expect(fyOf('2025-10-01')).toBe(2569);
      expect(fyOf('2025-12-31')).toBe(2569);
      expect(fyOf('2026-01-01')).toBe(2569);
      expect(fyOf('2026-09-30')).toBe(2569);
      expect(fyOf('2026-10-01')).toBe(2570);
      expect(fyOf('')).toBe(0);
    });

    it('formats fySeq/fy labels as "1/69" and handles edge cases', () => {
      expect(formatFySeqLabel(1, 2569)).toBe('1/69');
      expect(formatFySeqLabel('12', '2570')).toBe('12/70');
      expect(formatFySeqLabel(3, 69)).toBe('3/69');
      expect(formatFySeqLabel(0, 2569)).toBe('-');
      expect(formatFySeqLabel(null, 2569)).toBe('-');
    });

    it('returns current Thai FY from Date', () => {
      expect(getCurrentThaiFY(new Date(2026, 9, 15))).toBe(2570);
      expect(getCurrentThaiFY(new Date(2026, 2, 15))).toBe(2569);
    });
  });

  describe('formatters utilities', () => {
    it('nv hides placeholder tokens and strings starting with "ไม่มี"', () => {
      for (const hidden of [
        'ไม่มี',
        'ไม่มีระดับ',
        'ไม่ระบุ',
        'ไม่มีข้อมูล',
        '-',
        '—',
        'N/A',
        'n/a',
        'ไม่มีตำแหน่งเพิ่มเติม',
        '',
        null,
        undefined,
      ]) {
        expect(nv(hidden)).toBe('');
      }
      expect(nv('  นักวิชาการคอมพิวเตอร์  ')).toBe('นักวิชาการคอมพิวเตอร์');
    });

    it('normalizeCommitteeDisplayName strips leading Thai sort prefix and adds คณะกรรมการ', () => {
      expect(normalizeCommitteeDisplayName('ก ตรวจรับพัสดุ')).toBe('คณะกรรมการตรวจรับพัสดุ');
      expect(normalizeCommitteeDisplayName('ข พิจารณาผลการประกวดราคา')).toBe(
        'คณะกรรมการพิจารณาผลการประกวดราคา'
      );
      expect(normalizeCommitteeDisplayName('คณะกรรมการกำหนดราคากลาง')).toBe(
        'คณะกรรมการกำหนดราคากลาง'
      );
      expect(normalizeCommitteeDisplayName('อื่นๆ', 'ตรวจสอบข้อเท็จจริง')).toBe(
        'คณะกรรมการตรวจสอบข้อเท็จจริง'
      );
      expect(normalizeCommitteeDisplayName('ง อื่นๆ', 'ตรวจสอบพิเศษ')).toBe(
        'คณะกรรมการตรวจสอบพิเศษ'
      );
      expect(normalizeCommitteeDisplayName('')).toBe('คณะกรรมการ');
    });

    it('exports expected palette, work color, and 21 column width tokens', () => {
      expect(GRAD_L).toHaveLength(8);
      expect(GRAD_D).toHaveLength(8);
      expect(COM_PALETTE).toHaveLength(4);
      expect(getComPalettePair(4, false)).toEqual(COM_PALETTE[0].light);
      expect(getComPalettePair(5, true)).toEqual(COM_PALETTE[1].dark);
      expect(Object.keys(WORK_COLOR)).toEqual(['การจัดซื้อ', 'การจัดจ้าง', 'คำสั่ง', 'อื่นๆ']);
      expect(Object.keys(TW)).toHaveLength(21);
    });

    it('formatFullName builds clean full name from parts or direct full_name', () => {
      expect(formatFullName({ full_name: 'นายสมชาย ใจดี' })).toBe('นายสมชาย ใจดี');
      expect(
        formatFullName({ prefix_name: 'นางสาว', first_name: 'สมหญิง', last_name: 'รักดี' })
      ).toBe('นางสาวสมหญิง รักดี');
      expect(formatFullName({ prefix_name: 'ไม่มี', first_name: 'ทดสอบ', last_name: 'ระบบ' })).toBe(
        'ทดสอบ ระบบ'
      );
    });
  });

  describe('useUiStore', () => {
    it('persists selectedFY to localStorage stb_fy and sorts availableFYs DESC', () => {
      useUiStore.getState().setSelectedFY('2569');
      expect(useUiStore.getState().selectedFY).toBe('2569');
      expect(window.localStorage.getItem(STB_FY_STORAGE_KEY)).toBe('2569');

      useUiStore.getState().setSelectedFY('all');
      expect(window.localStorage.getItem(STB_FY_STORAGE_KEY)).toBe('all');

      // Invalid / non-BE inputs normalize safely back to 'all'
      useUiStore.getState().setSelectedFY('invalid');
      expect(useUiStore.getState().selectedFY).toBe('all');
      expect(window.localStorage.getItem(STB_FY_STORAGE_KEY)).toBe('all');

      useUiStore.getState().setSelectedFY(2026);
      expect(useUiStore.getState().selectedFY).toBe('all');

      useUiStore.getState().setAvailableFYs([2567, 2569, 2568, 2569]);
      const list = useUiStore.getState().availableFYs;
      expect(list[0]).toBeGreaterThanOrEqual(2569);
      expect(list).toEqual([...list].sort((a, b) => b - a));
    });

    it('toggles blockingLoader and active profile IDs', () => {
      const seqBefore = useUiStore.getState().blockingLoader.seq;
      useUiStore.getState().showBlockingLoader('กำลังบันทึก...');
      expect(useUiStore.getState().blockingLoader).toEqual({
        open: true,
        message: 'กำลังบันทึก...',
        seq: seqBefore + 1,
      });
      useUiStore.getState().hideBlockingLoader();
      expect(useUiStore.getState().blockingLoader.open).toBe(false);

      useUiStore.getState().setActivePersonProfileId('person-1');
      useUiStore.getState().setActiveProjectProfileId('proj-9');
      expect(useUiStore.getState().activePersonProfileId).toBe('person-1');
      expect(useUiStore.getState().activeProjectProfileId).toBe('proj-9');
    });
  });

  describe('useConfirmStore & useToastStore', () => {
    it('resolves confirmDialog promises on confirm, cancel, and supersede', async () => {
      const p1 = confirmDialog({ variant: 'primary', title: 'Confirm 1' });
      const p2 = confirmDialog({ variant: 'danger', title: 'Confirm 2' });
      await expect(p1).resolves.toBe(false);

      useConfirmStore.getState().respond(true);
      await expect(p2).resolves.toBe(true);
    });

    it('adds, auto-dismisses, and manually dismisses toasts', () => {
      vi.useFakeTimers();
      const id1 = toast.success('บันทึกสำเร็จ', { duration: 1000 });
      const id2 = toast.error('เกิดข้อผิดพลาด', { duration: 5000 });
      expect(useToastStore.getState().toasts).toHaveLength(2);

      vi.advanceTimersByTime(1000);
      expect(useToastStore.getState().toasts.map((t) => t.id)).toEqual([id2]);

      toast.dismiss(id2);
      expect(useToastStore.getState().toasts).toHaveLength(0);
      expect(id1).toBeGreaterThan(0);
    });
  });

  describe('CommiteShell role-based menu tree', () => {
    it('builds exact User, Admin, and SuperAdmin menus matching JsLayout.html', () => {
      const userIds = buildCommiteMenuEntries('User').map((e) => e.id);
      expect(userIds).toEqual(['my_profile', 'my_report', 'dashboard', 'ranking', 'projects']);

      const adminIds = buildCommiteMenuEntries('Admin').map((e) => e.id);
      expect(adminIds).toEqual([
        'dashboard',
        'ranking',
        'projects',
        'personnel',
        'rpt_overview',
        'rpt_person',
      ]);

      const superEntries = buildCommiteMenuEntries('SuperAdmin');
      expect(superEntries.map((e) => e.id)).toEqual([
        'dashboard',
        'ranking',
        'projects',
        'personnel',
        'rpt_overview',
        'rpt_person',
        'set',
        'logs',
      ]);

      const settingsAccordion = superEntries.find((e) => e.id === 'set');
      expect(settingsAccordion && 'children' in settingsAccordion).toBe(true);
      if (settingsAccordion && 'children' in settingsAccordion) {
        expect(settingsAccordion.children.map((c) => c.id)).toEqual([
          'set_personnel_api',
          'set_committee',
          'set_project',
          'set_report',
          'set_system',
        ]);
      }
    });

    it('extracts Portal SSO public settings from fn_get_public_settings table rows and updates useUiStore orgSub', () => {
      expect(useUiStore.getState().orgSub).toBe('กรุงเทพมหานคร');

      const map = extractPublicSettingsMap([
        { key: 'bureau_name', value: 'สำนักเทศกิจ' },
        { key: 'organization_name', value: 'กรุงเทพมหานคร (ทดสอบ)' },
        { key: 'logo_url', value: 'https://example.com/logo.png' },
        { key: 'ignored_null', value: null },
      ]);

      expect(map).toEqual({
        bureau_name: 'สำนักเทศกิจ',
        organization_name: 'กรุงเทพมหานคร (ทดสอบ)',
        logo_url: 'https://example.com/logo.png',
      });
      expect(extractPublicSettingsMap(null)).toEqual({});

      useUiStore.getState().setBranding({
        orgName: map.bureau_name,
        orgSub: map.organization_name,
        logoUrl: map.logo_url,
      });
      expect(useUiStore.getState().orgName).toBe('สำนักเทศกิจ');
      expect(useUiStore.getState().orgSub).toBe('กรุงเทพมหานคร (ทดสอบ)');
      expect(useUiStore.getState().logoUrl).toBe('https://example.com/logo.png');
    });
  });
});
