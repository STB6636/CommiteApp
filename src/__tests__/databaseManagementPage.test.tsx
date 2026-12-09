/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DatabaseManagementPage } from '@/pages/DatabaseManagementPage';
import type { CommiteDbHealth, CommitePurgeResult } from '@/types/commite.types';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const getDbHealthMock = vi.fn();
const backfillFySeqMock = vi.fn();
const purgeTestDataMock = vi.fn();
const getPersonnelPoolMock = vi.fn();
const confirmDialogMock = vi.fn();
const toastSuccessMock = vi.fn();
const toastErrorMock = vi.fn();

vi.mock('@/services/commiteService', () => ({
  commiteService: {
    getDbHealth: (...args: unknown[]) => getDbHealthMock(...args),
    backfillFySeq: (...args: unknown[]) => backfillFySeqMock(...args),
    purgeTestData: (...args: unknown[]) => purgeTestDataMock(...args),
  },
}));

vi.mock('@/services/portalDirectoryService', () => ({
  portalDirectoryService: {
    getPersonnelPool: (...args: unknown[]) => getPersonnelPoolMock(...args),
  },
}));

vi.mock('@/stores/useConfirmStore', () => ({
  confirmDialog: (...args: unknown[]) => confirmDialogMock(...args),
}));

vi.mock('@/stores/useToastStore', () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccessMock(...args),
    error: (...args: unknown[]) => toastErrorMock(...args),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

const sampleHealth: CommiteDbHealth = {
  counts: {
    projects: 14,
    committees: 28,
    committee_members: 84,
    committee_types: 6,
    project_tags: 5,
    app_settings: 7,
    user_preferences: 3,
    audit_logs: 42,
  },
  integrity: {
    orphan_projects: 0,
    empty_committees: 1,
    total_fys: 2,
    missing_fy_seq: 0,
  },
  checked_at: '2026-04-10T08:30:00.000Z',
};

function setInputValue(input: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value'
  )?.set;
  nativeSetter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

async function flushPromises() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

describe('DatabaseManagementPage', () => {
  let container: HTMLDivElement;
  let root: Root;
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    getDbHealthMock.mockResolvedValue(sampleHealth);
    getPersonnelPoolMock.mockResolvedValue([
      { id: 'p-1', full_name: 'นาย ก' },
      { id: 'p-2', full_name: 'นาง ข' },
    ]);
    backfillFySeqMock.mockResolvedValue({ ok: true, updated_projects: 14, fy_count: 2 });
    purgeTestDataMock.mockResolvedValue({
      ok: true,
      mode: 'test_transactions',
      deleted: { projects: 14, committees: 28, committee_members: 84, audit_logs: 42 },
    } satisfies CommitePurgeResult);

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    queryClient.clear();
  });

  const renderPage = async () => {
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <DatabaseManagementPage />
        </QueryClientProvider>
      );
    });
    await flushPromises();
  };

  it('renders health stats for all 8 commiteapp tables, Portal SSO count, and integrity checks', async () => {
    await renderPage();

    expect(getDbHealthMock).toHaveBeenCalledTimes(1);
    expect(getPersonnelPoolMock).toHaveBeenCalledWith({ includeAll: true });

    const text = container.textContent ?? '';
    expect(text).toContain('จัดการฐานข้อมูล');
    expect(text).toContain('commiteapp.projects');
    expect(text).toContain('commiteapp.committees');
    expect(text).toContain('commiteapp.committee_members');
    expect(text).toContain('commiteapp.committee_types');
    expect(text).toContain('commiteapp.project_tags');
    expect(text).toContain('commiteapp.app_settings');
    expect(text).toContain('commiteapp.user_preferences');
    expect(text).toContain('commiteapp.audit_logs');
    expect(text).toContain('public.personnel (pool)');
    expect(text).toContain('orphan_projects');
    expect(text).toContain('empty_committees');
    expect(text).toContain('missing_fy_seq');
    expect(text).toContain('total_fys');
    expect(text).toContain('84');
    expect(text).toContain('42');
  });

  it('keeps purge button disabled until exact phrase DELETE TEST DATA is typed and calls purgeTestData after confirm', async () => {
    confirmDialogMock.mockResolvedValueOnce(true);
    await renderPage();

    const input = container.querySelector('#purge-confirm-input') as HTMLInputElement | null;
    expect(input).not.toBeNull();

    const purgeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('ล้างข้อมูลตามโหมดที่เลือก')
    );
    expect(purgeBtn).toBeDefined();
    expect(purgeBtn!.disabled).toBe(true);

    // Wrong phrase keeps button disabled
    await act(async () => {
      setInputValue(input!, 'delete test data');
    });
    expect(purgeBtn!.disabled).toBe(true);

    // Exact phrase enables button
    await act(async () => {
      setInputValue(input!, 'DELETE TEST DATA');
    });
    expect(purgeBtn!.disabled).toBe(false);

    // Click purge -> opens danger confirmDialog -> calls purgeTestData('test_transactions')
    await act(async () => {
      purgeBtn!.click();
    });
    await flushPromises();

    expect(confirmDialogMock).toHaveBeenCalledWith(
      expect.objectContaining({ variant: 'danger' })
    );
    expect(purgeTestDataMock).toHaveBeenCalledWith('test_transactions');
    expect(toastSuccessMock).toHaveBeenCalled();
    expect(input!.value).toBe('');
  });

  it('does not call purgeTestData when confirmDialog is cancelled', async () => {
    confirmDialogMock.mockResolvedValueOnce(false);
    await renderPage();

    const input = container.querySelector('#purge-confirm-input') as HTMLInputElement;
    const purgeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('ล้างข้อมูลตามโหมดที่เลือก')
    )!;

    await act(async () => {
      setInputValue(input, 'DELETE TEST DATA');
    });
    await act(async () => {
      purgeBtn.click();
    });
    await flushPromises();

    expect(confirmDialogMock).toHaveBeenCalledTimes(1);
    expect(purgeTestDataMock).not.toHaveBeenCalled();
  });

  it('calls backfillFySeq when backfill button is confirmed', async () => {
    confirmDialogMock.mockResolvedValueOnce(true);
    await renderPage();

    const backfillBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('จัดเรียงลำดับ fy_seq ใหม่')
    );
    expect(backfillBtn).toBeDefined();

    await act(async () => {
      backfillBtn!.click();
    });
    await flushPromises();

    expect(confirmDialogMock).toHaveBeenCalledTimes(1);
    expect(backfillFySeqMock).toHaveBeenCalledTimes(1);
    expect(toastSuccessMock).toHaveBeenCalled();
  });

  it('supports switching purge mode to audit_logs_only and calls purgeTestData with audit_logs_only', async () => {
    confirmDialogMock.mockResolvedValueOnce(true);
    purgeTestDataMock.mockResolvedValueOnce({
      ok: true,
      mode: 'audit_logs_only',
      deleted: { audit_logs: 42 },
    } satisfies CommitePurgeResult);
    await renderPage();

    const auditRadio = container.querySelector(
      'input[type="radio"][value="audit_logs_only"]'
    ) as HTMLInputElement | null;
    expect(auditRadio).not.toBeNull();

    await act(async () => {
      auditRadio!.click();
    });
    expect(auditRadio!.checked).toBe(true);

    const input = container.querySelector('#purge-confirm-input') as HTMLInputElement;
    const purgeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('ล้างข้อมูลตามโหมดที่เลือก')
    )!;

    await act(async () => {
      setInputValue(input, 'DELETE TEST DATA');
    });
    await act(async () => {
      purgeBtn.click();
    });
    await flushPromises();

    expect(purgeTestDataMock).toHaveBeenCalledWith('audit_logs_only');
    expect(toastSuccessMock).toHaveBeenCalled();
  });
});
