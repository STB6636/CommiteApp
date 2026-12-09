/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PersonnelDirectoryPage } from '@/pages/PersonnelDirectoryPage';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import type { ScoredPersonnelRow } from '@/services/personnelScoreService';

function makeRow(overrides: Partial<ScoredPersonnelRow> & { id: string; first_name: string; last_name: string }): ScoredPersonnelRow {
  return {
    id: overrides.id,
    prefix_name: overrides.prefix_name ?? 'นาย',
    first_name: overrides.first_name,
    last_name: overrides.last_name,
    full_name: `${overrides.prefix_name ?? 'นาย'}${overrides.first_name} ${overrides.last_name}`,
    position_name: overrides.position_name ?? 'นักวิชาการ',
    position_level_name: overrides.position_level_name ?? 'ชำนาญการ',
    position_type_name: overrides.position_type_name ?? 'ข้าราชการ',
    employment_type_name: overrides.employment_type_name ?? 'ข้าราชการ',
    bureau_id: overrides.bureau_id ?? 'b-1',
    bureau_name: overrides.bureau_name ?? 'สำนักเทศกิจ',
    office_id: overrides.office_id ?? 'o-1',
    office_name: overrides.office_name ?? 'สำนักงานอำนวยการ',
    department_id: overrides.department_id ?? 'd-1',
    department_name: overrides.department_name ?? 'ฝ่ายบริหารงานทั่วไป',
    division_id: overrides.division_id ?? 'div-1',
    division_name: overrides.division_name ?? 'กลุ่มงานสารบรรณ',
    status_name: overrides.status_name ?? 'ปฏิบัติงาน',
    isOut: overrides.isOut ?? false,
    score: overrides.score ?? 0,
    jobs: overrides.jobs ?? 0,
    projectCount: overrides.projectCount ?? 0,
    byType: overrides.byType ?? {},
    history: overrides.history ?? [],
    isLocked: overrides.isLocked ?? false,
    lastServe: overrides.lastServe ?? null,
  };
}

const mockRows: ScoredPersonnelRow[] = [
  makeRow({
    id: 'p-1',
    prefix_name: 'นาย',
    first_name: 'ขจร',
    last_name: 'ใจดี',
    office_id: 'o-1',
    department_id: 'd-1',
    score: 10,
    jobs: 2,
    isLocked: true,
    lastServe: {
      lastCtype: 'คณะกรรมการตรวจรับ',
      lastFySeqLabel: '1/2569',
      lastProjectId: 'proj-1',
      lastProjectName: 'โครงการทดสอบ',
      lastProjDate: '2026-01-10',
    } as ScoredPersonnelRow['lastServe'],
  }),
  makeRow({
    id: 'p-2',
    prefix_name: 'นางสาว',
    first_name: 'กานดา',
    last_name: 'รักงาน',
    office_id: 'o-1',
    department_id: 'd-1',
    score: 25,
    jobs: 0,
    isLocked: false,
    lastServe: null,
  }),
  makeRow({
    id: 'p-3',
    prefix_name: 'นาย',
    first_name: 'สมชาย',
    last_name: 'ต่างฝ่าย',
    office_id: 'o-2',
    office_name: 'กองตรวจการ',
    department_id: 'd-2',
    department_name: 'ฝ่ายกฎหมาย',
    score: 5,
    jobs: 1,
    isLocked: false,
    lastServe: null,
  }),
];

vi.mock('@/services/personnelScoreService', () => ({
  personnelScoreService: {
    getScoredPersonnel: vi.fn(async () => ({
      rows: mockRows,
      availableFYs: [2569],
    })),
  },
}));

vi.mock('@/services/portalDirectoryService', () => ({
  portalDirectoryService: {
    listOrgUnits: vi.fn(async () => []),
  },
}));

async function flushUi() {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 15));
    });
  }
}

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

describe('PersonnelDirectoryPage (Phase 2 unified page)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(window, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
    });
    useUiStore.setState({
      selectedFY: '2569',
      availableFYs: [2569],
      activePersonProfileId: null,
    });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  async function renderPage() {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    await act(async () => {
      root.render(
        <QueryClientProvider client={qc}>
          <PersonnelDirectoryPage />
        </QueryClientProvider>
      );
    });
    await flushUi();
  }

  it('scopes User to own department, hides Excel export, shows Print & Rule 3 lock badge, and opens PersonProfileModal on row click', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    useAuthStore.setState({
      user: { id: 'u-1', username: 'user1', role: 'user' } as never,
      personnel: { id: 'p-1', department_id: 'd-1', office_id: 'o-1' } as never,
      appPermission: { role: 'user' } as never,
    });

    window.localStorage.setItem('stb_psnview', 'table');
    await renderPage();

    const text = container.textContent || '';
    expect(text).toContain('นายขจร ใจดี');
    expect(text).toContain('นางสาวกานดา รักงาน');
    expect(text).not.toContain('นายสมชาย ต่างฝ่าย');

    // Excel export hidden for User
    expect(text).not.toContain('ส่งออก Excel');

    // Print visible and calls window.print()
    const printBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('พิมพ์หน้านี้')
    );
    expect(printBtn).toBeTruthy();
    await act(async () => {
      printBtn!.click();
    });
    expect(printSpy).toHaveBeenCalledTimes(1);

    // Rule 3 lock badge present
    expect(text).toContain('ติดเงื่อนไขเว้นโครงการ');

    // Click row -> sets activePersonProfileId
    const firstRow = container.querySelector('tbody tr');
    expect(firstRow).toBeTruthy();
    await act(async () => {
      (firstRow as HTMLElement).click();
    });
    expect(useUiStore.getState().activePersonProfileId).toBe('p-1');

    printSpy.mockRestore();
  });

  it('allows SuperAdmin to see all personnel, export Excel, toggle sort mode (score vs name), and filter by status', async () => {
    useAuthStore.setState({
      user: { id: 'sa-1', username: 'superadmin', role: 'SUPERADMIN' } as never,
      personnel: { id: 'p-1', department_id: 'd-1', office_id: 'o-1' } as never,
      appPermission: { role_code: 'SUPERADMIN', hierarchy_level: 100 } as never,
    });

    window.localStorage.setItem('stb_psnview', 'table');
    await renderPage();

    expect(container.textContent).toContain('ส่งออก Excel');

    const getRowOrder = () =>
      Array.from(container.querySelectorAll('tbody tr')).map((tr) => tr.textContent || '');

    // Default sortMode === 'score': p-3 (5) -> p-1 (10) -> p-2 (25)
    let order = getRowOrder();
    expect(order.length).toBe(3);
    expect(order[0]).toContain('สมชาย');
    expect(order[1]).toContain('ขจร');
    expect(order[2]).toContain('กานดา');

    // Toggle sortMode to 'name' (ก–ฮ): กานดา -> ขจร -> สมชาย
    const sortNameBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('เรียงตามชื่อ')
    );
    expect(sortNameBtn).toBeTruthy();
    await act(async () => {
      sortNameBtn!.click();
    });
    order = getRowOrder();
    expect(order[0]).toContain('กานดา');
    expect(order[1]).toContain('ขจร');
    expect(order[2]).toContain('สมชาย');

    // Filter status -> 'lock': only p-1 (ขจร)
    const select = container.querySelector(
      'select[aria-label="กรองสถานะเงื่อนไขเว้นโครงการ"]'
    ) as HTMLSelectElement;
    expect(select).toBeTruthy();
    await act(async () => {
      select.value = 'lock';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    order = getRowOrder();
    expect(order.length).toBe(1);
    expect(order[0]).toContain('ขจร');

    // Filter status -> 'free': p-2 (กานดา) and p-3 (สมชาย)
    await act(async () => {
      select.value = 'free';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    order = getRowOrder();
    expect(order.length).toBe(2);
    expect(order[0]).toContain('กานดา');
    expect(order[1]).toContain('สมชาย');
  });
});
