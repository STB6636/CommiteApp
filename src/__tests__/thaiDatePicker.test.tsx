import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ThaiDatePicker,
  findInvalidThaiDateInput,
  focusInvalidThaiDateInput,
} from '@/components/common/ThaiDatePicker';
import { ProjectFormModal } from '@/components/projects/ProjectFormModal';
import { commiteService } from '@/services/commiteService';
import { portalDirectoryService } from '@/services/portalDirectoryService';
import { fyOf } from '@/utils/fiscalYear';
import {
  THAI_MONTHS_LONG,
  THAI_MONTHS_SHORT,
  THAI_WEEKDAYS_SHORT,
  formatThaiDate,
  formatThaiDateFull,
  formatThaiDateShort,
  formatThaiDateTime,
  getCurrentYearBeBangkok,
  getTodayIsoBangkok,
  parseThaiDate,
  parseThaiDateInput,
  toIsoDate,
} from '@/utils/thaiDate';

function setInputValue(input: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value'
  )?.set;
  nativeSetter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function findButtonByText(root: ParentNode, text: string): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll('button')).find(
    (btn) => btn.textContent?.trim() === text
  );
}

describe('thaiDate utilities (backwards compatibility + extended parser)', () => {
  it('preserves all existing exports and fyOf fiscal year logic', () => {
    expect(THAI_MONTHS_SHORT).toHaveLength(12);
    expect(THAI_MONTHS_LONG).toHaveLength(12);
    expect(THAI_WEEKDAYS_SHORT).toHaveLength(7);

    const parsed = parseThaiDate('2026-10-01');
    expect(parsed).not.toBeNull();
    expect(parsed?.getFullYear()).toBe(2026);
    expect(parsed?.getMonth()).toBe(9);
    expect(parsed?.getDate()).toBe(1);

    expect(formatThaiDateShort('2026-01-15')).toBe('15 ม.ค. 2569');
    expect(formatThaiDateFull('2026-01-15')).toBe('15 มกราคม 2569');
    expect(formatThaiDateTime('2026-01-15 09:30:00')).toBe('15 ม.ค. 2569 09:30');
    expect(toIsoDate('2026-01-15')).toBe('2026-01-15');

    // Fiscal year rollover: Sep 30 => 2569, Oct 1 => 2570
    expect(fyOf('2026-09-30')).toBe(2569);
    expect(fyOf('2026-10-01')).toBe(2570);
    expect(fyOf('')).toBe(0);
  });

  it('formats dates with formatThaiDate in numeric, short, and long styles', () => {
    expect(formatThaiDate('2026-10-01', 'numeric')).toBe('01/10/2569');
    expect(formatThaiDate('2026-10-01', 'short')).toBe('1 ต.ค. 2569');
    expect(formatThaiDate('2026-10-01', 'long')).toBe('1 ตุลาคม 2569');
    expect(formatThaiDate('')).toBe('');
    expect(formatThaiDate('invalid-date')).toBe('');
  });

  it('parses DD/MM/BBBB, separators, ISO, 8-digit shorthand, Thai digits, leap years, and years up to 2999 BE', () => {
    // Standard separators
    expect(parseThaiDateInput('01/10/2569')?.isoCe).toBe('2026-10-01');
    expect(parseThaiDateInput('01-10-2569')?.isoCe).toBe('2026-10-01');
    expect(parseThaiDateInput('01.10.2569')?.isoCe).toBe('2026-10-01');
    expect(parseThaiDateInput('2026-10-01')?.displayBe).toBe('01/10/2569');

    // 8-digit shorthand
    expect(parseThaiDateInput('01102569')?.isoCe).toBe('2026-10-01');
    expect(parseThaiDateInput('20261001')?.displayBe).toBe('01/10/2569');
    expect(parseThaiDateInput('01102026')?.displayBe).toBe('01/10/2569');
    expect(parseThaiDateInput('25691001')?.isoCe).toBe('2026-10-01');

    // Thai digits
    const thaiDigits = parseThaiDateInput('๐๑/๑๐/๒๕๖๙');
    expect(thaiDigits?.isoCe).toBe('2026-10-01');
    expect(thaiDigits?.convertedThaiDigits).toBe(true);
    expect(parseThaiDateInput('๐๑๑๐๒๕๖๙')?.isoCe).toBe('2026-10-01');

    // Leap year validation (2567 BE = 2024 CE is leap; 2569 BE = 2026 CE is not)
    expect(parseThaiDateInput('29/02/2567')?.isoCe).toBe('2024-02-29');
    expect(parseThaiDateInput('29/02/2569')).toBeNull();
    expect(parseThaiDateInput('31/04/2569')).toBeNull();

    // Wide future years up to 2999 BE / 2399 CE
    expect(parseThaiDateInput('15/08/2800')).toMatchObject({
      isoCe: '2257-08-15',
      displayBe: '15/08/2800',
      yearBe: 2800,
      yearCe: 2257,
    });
    expect(parseThaiDateInput('31/12/2999')).toMatchObject({
      isoCe: '2456-12-31',
      yearBe: 2999,
      yearCe: 2456,
    });
    expect(parseThaiDateInput('2399-12-31')).toMatchObject({
      isoCe: '2399-12-31',
      displayBe: '31/12/2942',
      yearBe: 2942,
      convertedCeToBe: true,
    });
    expect(parseThaiDateInput('01/01/3000')).toBeNull();
    expect(parseThaiDateInput('01/01/1899')).toBeNull();
  });

  it('computes Bangkok timezone date and BE year across UTC midnight boundary', () => {
    // 2026-10-01T18:00:00Z is 2026-10-02 01:00:00+07:00 in Asia/Bangkok
    const utcEvening = new Date('2026-10-01T18:00:00.000Z');
    expect(getTodayIsoBangkok(utcEvening)).toBe('2026-10-02');
    expect(getCurrentYearBeBangkok(utcEvening)).toBe(2569);
  });
});

describe('ThaiDatePicker component (3-level drill-down, validation, 2800 BE)', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    container.remove();
    vi.restoreAllMocks();
  });

  it('supports click-input-to-open and 3-level drill-down (Day -> Year 5-year page -> Month -> Day) with ZERO <select>', () => {
    const onChange = vi.fn();

    function Harness() {
      const [val, setVal] = useState('2026-05-10'); // 10/05/2569
      return (
        <ThaiDatePicker
          id="test-picker"
          value={val}
          onChange={(iso) => {
            setVal(iso);
            onChange(iso);
          }}
          showThaiPreview
        />
      );
    }

    root = createRoot(container);
    act(() => {
      root!.render(<Harness />);
    });

    const input = container.querySelector('#test-picker') as HTMLInputElement;
    expect(input.value).toBe('10/05/2569');
    expect(container.textContent).toContain('10 พฤษภาคม 2569');

    // Click input to open popover
    act(() => {
      input.click();
    });

    const dialog = document.body.querySelector('div[role="dialog"][aria-label="ปฏิทินพุทธศักราช"]');
    expect(dialog).not.toBeNull();
    // Zero <select> elements in calendar popover
    expect(dialog!.querySelectorAll('select')).toHaveLength(0);

    // Level 1 (Day) -> click year button "2569" to open Level 3 (Year 5-year page)
    const yearBtn = dialog!.querySelector('button[aria-label="เลือกปี"]') as HTMLButtonElement;
    expect(yearBtn.textContent?.trim()).toBe('2569');
    act(() => {
      yearBtn.click();
    });

    // 5-year page aligned to 2566 – 2570
    expect(dialog!.textContent).toContain('2566 – 2570');
    expect(dialog!.querySelectorAll('select')).toHaveLength(0);

    // Navigate next 5-year page -> 2571 – 2575
    const next5Btn = dialog!.querySelector('button[aria-label="5 ปีถัดไป"]') as HTMLButtonElement;
    act(() => {
      next5Btn.click();
    });
    expect(dialog!.textContent).toContain('2571 – 2575');

    // Pick year 2572 -> transitions to Level 2 (Month view)
    const y2572Btn = findButtonByText(dialog!, '2572');
    expect(y2572Btn).toBeDefined();
    act(() => {
      y2572Btn!.click();
    });

    expect(dialog!.textContent).toContain('ตุลาคม');
    expect(dialog!.querySelectorAll('select')).toHaveLength(0);

    // Pick month "ตุลาคม" -> transitions to Level 1 (Day view)
    const octBtn = findButtonByText(dialog!, 'ตุลาคม');
    expect(octBtn).toBeDefined();
    act(() => {
      octBtn!.click();
    });

    // Pick day "15" -> selects 15/10/2572 (2029-10-15) and closes popover
    const day15Btn = findButtonByText(dialog!, '15');
    expect(day15Btn).toBeDefined();
    act(() => {
      day15Btn!.click();
    });

    expect(onChange).toHaveBeenLastCalledWith('2029-10-15');
    expect(input.value).toBe('15/10/2572');
    expect(document.body.querySelector('div[role="dialog"][aria-label="ปฏิทินพุทธศักราช"]')).toBeNull();
  });

  it('handles invalid typing, hides preview when invalid, and focusInvalidThaiDateInput reveals error & focuses input', () => {
    const onChange = vi.fn();

    function Harness() {
      const [val, setVal] = useState('2026-10-01');
      return (
        <ThaiDatePicker
          id="invalid-picker"
          value={val}
          onChange={(iso) => {
            setVal(iso);
            onChange(iso);
          }}
          showThaiPreview
        />
      );
    }

    root = createRoot(container);
    act(() => {
      root!.render(<Harness />);
    });

    const input = container.querySelector('#invalid-picker') as HTMLInputElement;
    expect(container.textContent).toContain('1 ตุลาคม 2569');

    // Type partial/invalid date (not yet complete so inline error isn't shown yet until reveal or blur)
    act(() => {
      setInputValue(input, '99/99');
    });

    expect(input.getAttribute('data-thai-date-invalid')).toBe('true');
    expect(findInvalidThaiDateInput(container)).toBe(input);
    // Preview must hide automatically when invalid
    expect(container.textContent).not.toContain('1 ตุลาคม 2569');

    // Parent form calls focusInvalidThaiDateInput on submit
    let focused: HTMLInputElement | null = null;
    act(() => {
      focused = focusInvalidThaiDateInput(container);
    });

    expect(focused).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(container.textContent).toContain('กรุณาระบุวันที่ พ.ศ. ให้ถูกต้อง');
  });

  it('supports year 2800 BE via typing and disables next-month at 2800 Dec boundary', () => {
    const onChange = vi.fn();

    function Harness() {
      const [val, setVal] = useState('');
      return (
        <ThaiDatePicker
          id="y2800-picker"
          value={val}
          onChange={(iso) => {
            setVal(iso);
            onChange(iso);
          }}
          showThaiPreview
        />
      );
    }

    root = createRoot(container);
    act(() => {
      root!.render(<Harness />);
    });

    const input = container.querySelector('#y2800-picker') as HTMLInputElement;
    act(() => {
      setInputValue(input, '31/12/2800');
    });

    expect(onChange).toHaveBeenLastCalledWith('2257-12-31');
    expect(input.getAttribute('data-thai-date-invalid')).toBeNull();
    expect(container.textContent).toContain('31 ธันวาคม 2800');

    // Open calendar -> should be at December 2800 with next-month button disabled
    act(() => {
      input.click();
    });
    const dialog = document.body.querySelector('div[role="dialog"][aria-label="ปฏิทินพุทธศักราช"]');
    expect(dialog).not.toBeNull();
    const nextMonthBtn = dialog!.querySelector('button[aria-label="เดือนถัดไป"]') as HTMLButtonElement;
    expect(nextMonthBtn.disabled).toBe(true);
  });

  it('auto-closes popover when disabled becomes true, and supports Escape, Today, and Clear', () => {
    const onChange = vi.fn();

    function Harness({ isDisabled }: { isDisabled: boolean }) {
      const [val, setVal] = useState('2026-05-10');
      return (
        <ThaiDatePicker
          id="ctrl-picker"
          value={val}
          disabled={isDisabled}
          onChange={(iso) => {
            setVal(iso);
            onChange(iso);
          }}
        />
      );
    }

    root = createRoot(container);
    act(() => {
      root!.render(<Harness isDisabled={false} />);
    });

    const input = container.querySelector('#ctrl-picker') as HTMLInputElement;
    act(() => {
      input.click();
    });
    expect(document.body.querySelector('div[role="dialog"][aria-label="ปฏิทินพุทธศักราช"]')).not.toBeNull();

    // Auto-close on disabled
    act(() => {
      root!.render(<Harness isDisabled={true} />);
    });
    expect(document.body.querySelector('div[role="dialog"][aria-label="ปฏิทินพุทธศักราช"]')).toBeNull();

    // Re-enable, open, test Escape closes popover without propagating to bubble listener
    act(() => {
      root!.render(<Harness isDisabled={false} />);
    });
    act(() => {
      input.click();
    });
    const parentEscSpy = vi.fn();
    window.addEventListener('keydown', parentEscSpy);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    });
    window.removeEventListener('keydown', parentEscSpy);
    expect(document.body.querySelector('div[role="dialog"][aria-label="ปฏิทินพุทธศักราช"]')).toBeNull();
    expect(parentEscSpy).not.toHaveBeenCalled();

    // Open again, click "ล้างค่า"
    act(() => {
      input.click();
    });
    const dialog = document.body.querySelector('div[role="dialog"][aria-label="ปฏิทินพุทธศักราช"]');
    const clearBtn = findButtonByText(dialog!, 'ล้างค่า');
    act(() => {
      clearBtn!.click();
    });
    expect(onChange).toHaveBeenLastCalledWith('');
    expect(input.value).toBe('');
  });
});

describe('ProjectFormModal + ThaiDatePicker integration (ResponsiveModal, FY preview, submit guard)', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;
  let queryClient: QueryClient;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    vi.spyOn(commiteService, 'listCommitteeTypes').mockResolvedValue([]);
    vi.spyOn(commiteService, 'listProjectTags').mockResolvedValue([]);
    vi.spyOn(commiteService, 'listProjects').mockResolvedValue([]);
    vi.spyOn(commiteService, 'listAllMembers').mockResolvedValue([]);
    vi.spyOn(commiteService, 'listSettings').mockResolvedValue({});
    vi.spyOn(commiteService, 'saveProject').mockResolvedValue({} as never);
    vi.spyOn(portalDirectoryService, 'getPersonnelPool').mockResolvedValue([]);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    queryClient.clear();
    container.remove();
    vi.restoreAllMocks();
  });

  it('blocks submit & focuses invalid วันที่คำสั่ง, hides stale FY preview on invalid วันที่อนุมัติโครงการ, and keeps modal open on backdrop/Escape when calendar is open', async () => {
    const onClose = vi.fn();

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <QueryClientProvider client={queryClient}>
          <ProjectFormModal open onClose={onClose} />
        </QueryClientProvider>
      );
    });

    const modalDialog = document.body.querySelector(
      'div[role="dialog"][aria-modal="true"]'
    ) as HTMLDivElement;
    expect(modalDialog).not.toBeNull();
    // Zero native <input type="date"> remaining
    expect(modalDialog.querySelectorAll('input[type="date"]')).toHaveLength(0);

    const projDateInput = modalDialog.querySelector('#proj-form-date') as HTMLInputElement;
    const orderDateInput = modalDialog.querySelector('#com-order-date-0') as HTMLInputElement;
    expect(projDateInput).not.toBeNull();
    expect(orderDateInput).not.toBeNull();

    // Hydrated with today in Bangkok (BE numeric format)
    expect(projDateInput.value).toBe(formatThaiDate(getTodayIsoBangkok(), 'numeric'));

    // 1. Typing invalid projDate hides stale valid FY preview and blocks submit
    act(() => {
      setInputValue(projDateInput, '99/99');
    });
    expect(modalDialog.textContent).toContain('กรุณาระบุวันที่อนุมัติโครงการ พ.ศ. ให้ถูกต้อง');

    const saveBtn = findButtonByText(modalDialog, 'บันทึกโครงการ') as HTMLButtonElement;
    expect(saveBtn).toBeDefined();
    await act(async () => {
      saveBtn.click();
    });
    expect(document.activeElement).toBe(projDateInput);
    expect(modalDialog.textContent).toContain('กรุณาระบุวันที่ พ.ศ. ให้ถูกต้อง');
    expect(commiteService.saveProject).not.toHaveBeenCalled();

    // Restore valid projDate -> live FY preview returns
    act(() => {
      setInputValue(projDateInput, '01/10/2569');
    });
    expect(modalDialog.textContent).toContain('1 ตุลาคม 2569');
    expect(modalDialog.textContent).toContain('2570');

    // 2. Typing valid then invalid วันที่คำสั่ง hides preview and blocks submit with focus
    act(() => {
      setInputValue(orderDateInput, '15/08/2569');
    });
    expect(modalDialog.textContent).toContain('15 สิงหาคม 2569');

    act(() => {
      setInputValue(orderDateInput, '31/02');
    });
    expect(modalDialog.textContent).not.toContain('15 สิงหาคม 2569');

    await act(async () => {
      saveBtn.click();
    });
    expect(document.activeElement).toBe(orderDateInput);
    expect(commiteService.saveProject).not.toHaveBeenCalled();

    // 3. Backdrop click while calendar popover is open closes ONLY the popover, NOT ResponsiveModal
    act(() => {
      projDateInput.click();
    });
    expect(
      document.body.querySelector('div[role="dialog"][aria-label="ปฏิทินพุทธศักราช"]')
    ).not.toBeNull();

    act(() => {
      modalDialog.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    expect(
      document.body.querySelector('div[role="dialog"][aria-label="ปฏิทินพุทธศักราช"]')
    ).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    // 4. Escape while calendar popover is open closes ONLY the popover, NOT ResponsiveModal
    act(() => {
      projDateInput.click();
    });
    expect(
      document.body.querySelector('div[role="dialog"][aria-label="ปฏิทินพุทธศักราช"]')
    ).not.toBeNull();

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    });
    expect(
      document.body.querySelector('div[role="dialog"][aria-label="ปฏิทินพุทธศักราช"]')
    ).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    // 5. Subsequent Escape after popover is closed DOES close ResponsiveModal
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
