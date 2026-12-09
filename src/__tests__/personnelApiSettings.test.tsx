import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { supabase } from '@/lib/supabaseClient';
import {
  UNSPECIFIED_EMPLOYMENT_TYPE,
  filterPersonnelByEnabledTypes,
  parseEnabledEmploymentTypes,
  portalDirectoryService,
} from '@/services/portalDirectoryService';
import { commiteService } from '@/services/commiteService';
import { PersonnelApiSettingsPage } from '@/pages/PersonnelApiSettingsPage';
import { toast } from '@/stores/useToastStore';
import type { CommitePersonnelPoolRow } from '@/types/commite.types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function flushAsync() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
}

function makePerson(
  id: string,
  fullName: string,
  employmentType: string | null
): CommitePersonnelPoolRow {
  return {
    id,
    prefix_name: null,
    first_name: null,
    last_name: null,
    full_name: fullName,
    position_type_name: null,
    employment_type_name: employmentType,
    position_name: null,
    position_level_name: null,
    bureau_id: null,
    bureau_name: null,
    office_id: null,
    office_name: null,
    department_id: null,
    department_name: null,
    division_id: null,
    division_name: null,
    status_name: 'ปฏิบัติราชการ',
  };
}

describe('parseEnabledEmploymentTypes', () => {
  it('returns [] for null, undefined, empty, invalid JSON, or non-array JSON', () => {
    expect(parseEnabledEmploymentTypes(null)).toEqual([]);
    expect(parseEnabledEmploymentTypes(undefined)).toEqual([]);
    expect(parseEnabledEmploymentTypes('')).toEqual([]);
    expect(parseEnabledEmploymentTypes('   ')).toEqual([]);
    expect(parseEnabledEmploymentTypes('{invalid')).toEqual([]);
    expect(parseEnabledEmploymentTypes('{"a":1}')).toEqual([]);
    expect(parseEnabledEmploymentTypes('[]')).toEqual([]);
  });

  it('trims, deduplicates, and ignores non-string or blank items', () => {
    const raw = JSON.stringify([
      ' ข้าราชการ กทม. ',
      '',
      '   ',
      123,
      null,
      'ข้าราชการ กทม.',
      'ลูกจ้างประจำ',
    ]);
    expect(parseEnabledEmploymentTypes(raw)).toEqual(['ข้าราชการ กทม.', 'ลูกจ้างประจำ']);
  });
});

describe('filterPersonnelByEnabledTypes', () => {
  const sample: CommitePersonnelPoolRow[] = [
    makePerson('p1', 'สมชาย ใจดี', 'ข้าราชการ กทม.'),
    makePerson('p2', 'สมหญิง รักงาน', 'ลูกจ้างประจำ'),
    makePerson('p3', 'มานะ ทำงาน', null),
    makePerson('p4', 'วิชัย สู้ๆ', '   '),
  ];

  it('returns all rows unchanged when enabledTypes is empty', () => {
    expect(filterPersonnelByEnabledTypes(sample, [])).toBe(sample);
  });

  it('filters rows by enabled employment types including unspecified fallback', () => {
    const filtered = filterPersonnelByEnabledTypes(sample, [
      'ข้าราชการ กทม.',
      UNSPECIFIED_EMPLOYMENT_TYPE,
    ]);
    expect(filtered.map((r) => r.id)).toEqual(['p1', 'p3', 'p4']);
  });
});

describe('portalDirectoryService.getPersonnelPool({ includeAll })', () => {
  const samplePool: CommitePersonnelPoolRow[] = [
    makePerson('p1', 'สมชาย ใจดี', 'ข้าราชการ กทม.'),
    makePerson('p2', 'สมหญิง รักงาน', 'ลูกจ้างประจำ'),
  ];

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns unfiltered rows when includeAll is true without querying app_settings', async () => {
    vi.spyOn(supabase, 'rpc').mockResolvedValue({
      data: samplePool,
      error: null,
    } as never);
    const fromSpy = vi.spyOn(supabase, 'from');

    const rows = await portalDirectoryService.getPersonnelPool({ includeAll: true });
    expect(rows).toHaveLength(2);
    expect(fromSpy).not.toHaveBeenCalled();
  });

  it('filters rows using enabledEmploymentTypes when includeAll is omitted', async () => {
    vi.spyOn(supabase, 'rpc').mockResolvedValue({
      data: samplePool,
      error: null,
    } as never);
    vi.spyOn(supabase, 'from').mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({
            data: { value: JSON.stringify(['ข้าราชการ กทม.']) },
            error: null,
          }),
        }),
      }),
    } as never);

    const rows = await portalDirectoryService.getPersonnelPool();
    expect(rows.map((r) => r.id)).toEqual(['p1']);
  });

  it('falls back cleanly to returning all rows when app_settings query throws', async () => {
    vi.spyOn(supabase, 'rpc').mockResolvedValue({
      data: samplePool,
      error: null,
    } as never);
    vi.spyOn(supabase, 'from').mockImplementation(() => {
      throw new Error('offline mock');
    });

    const rows = await portalDirectoryService.getPersonnelPool();
    expect(rows).toHaveLength(2);
  });
});

describe('PersonnelApiSettingsPage', () => {
  const pool: CommitePersonnelPoolRow[] = [
    makePerson('p1', 'ก', 'ข้าราชการ กทม.'),
    makePerson('p2', 'ข', 'ข้าราชการ กทม.'),
    makePerson('p3', 'ค', 'ลูกจ้างประจำ'),
    makePerson('p4', 'ง', null),
  ];

  let container: HTMLDivElement;
  let root: Root;
  let queryClient: QueryClient;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('groups personnel, toggles employment types, prevents saving 0 types, and saves selected array', async () => {
    vi.spyOn(portalDirectoryService, 'getPersonnelPool').mockResolvedValue(pool);
    vi.spyOn(commiteService, 'listSettings').mockResolvedValue({});
    const saveSpy = vi.spyOn(commiteService, 'saveSettings').mockResolvedValue();
    const warnSpy = vi.spyOn(toast, 'warning').mockImplementation(() => 0);
    const successSpy = vi.spyOn(toast, 'success').mockImplementation(() => 0);

    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <PersonnelApiSettingsPage />
        </QueryClientProvider>
      );
    });
    await flushAsync();
    await flushAsync();

    expect(container.textContent).toContain('4 / 4 คน');
    expect(container.textContent).toContain('3 / 3 ประเภท');

    // Toggle off "ลูกจ้างประจำ"
    const employeeSwitch = container.querySelector(
      'button[role="switch"][aria-label*="ลูกจ้างประจำ"]'
    ) as HTMLButtonElement | null;
    expect(employeeSwitch).not.toBeNull();
    expect(employeeSwitch?.getAttribute('aria-checked')).toBe('true');

    await act(async () => {
      employeeSwitch?.click();
    });
    expect(employeeSwitch?.getAttribute('aria-checked')).toBe('false');
    expect(container.textContent).toContain('3 / 4 คน');

    // Save -> should store exact enabled array
    const findButton = (text: string) =>
      Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes(text)
      ) as HTMLButtonElement | undefined;

    await act(async () => {
      findButton('บันทึกการตั้งค่า')?.click();
    });
    await flushAsync();

    expect(saveSpy).toHaveBeenCalledWith({
      enabledEmploymentTypes: JSON.stringify(['ข้าราชการ กทม.', UNSPECIFIED_EMPLOYMENT_TYPE]),
    });
    expect(successSpy).toHaveBeenCalled();

    // Clear all -> clicking Save should warn and NOT call saveSettings again
    saveSpy.mockClear();
    await act(async () => {
      findButton('ยกเลิกทั้งหมด')?.click();
    });
    expect(container.textContent).toContain('0 / 4 คน');

    await act(async () => {
      findButton('บันทึกการตั้งค่า')?.click();
    });
    await flushAsync();
    expect(warnSpy).toHaveBeenCalled();
    expect(saveSpy).not.toHaveBeenCalled();

    // Select all -> clicking Save should store '[]'
    await act(async () => {
      findButton('เลือกทั้งหมด')?.click();
    });
    await act(async () => {
      findButton('บันทึกการตั้งค่า')?.click();
    });
    await flushAsync();
    expect(saveSpy).toHaveBeenCalledWith({ enabledEmploymentTypes: '[]' });
  });
});
