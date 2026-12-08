import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ToastContainer } from '@/components/common/ToastContainer';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { CommiteShell } from '@/components/layout/CommiteShell';
import { confirmDialog, useConfirmStore } from '@/stores/useConfirmStore';
import { toast, useToastStore } from '@/stores/useToastStore';
import { useUiStore } from '@/stores/useUiStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { getBodyScrollLockCount } from '@/utils/scrollLock';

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

describe('Phase 2: DOM Interactions (ConfirmDialog, ResponsiveModal, ToastContainer, BmaFlipLoader, CommiteShell)', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(window, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
    container = document.createElement('div');
    document.body.appendChild(container);
    useToastStore.getState().clearToasts();
    useConfirmStore.setState({ current: null });
    useUiStore.getState().hideBlockingLoader();
    useUiStore.getState().setSelectedFY('all');
    useUiStore.getState().setUnlockAll(false);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    container.remove();
    document.body.classList.remove('bma-modal-open');
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('Escape closes ConfirmDialog first without closing underlying ResponsiveModal, and preserves body scroll lock', async () => {
    const onModalClose = vi.fn();
    root = createRoot(container);

    act(() => {
      root!.render(
        <>
          <ResponsiveModal open={true} onClose={onModalClose} title="แก้ไขข้อมูลโครงการ">
            <div>Modal Body</div>
          </ResponsiveModal>
          <ConfirmDialog />
        </>
      );
    });

    expect(document.body.classList.contains('bma-modal-open')).toBe(true);
    expect(getBodyScrollLockCount()).toBe(1);

    let confirmPromise!: Promise<boolean>;
    act(() => {
      confirmPromise = confirmDialog({
        variant: 'danger',
        title: 'ยืนยันการลบโครงการ?',
      });
    });

    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(getBodyScrollLockCount()).toBe(2);

    // First Escape: must close ONLY ConfirmDialog; ResponsiveModal stays open
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    });

    await expect(confirmPromise).resolves.toBe(false);
    expect(onModalClose).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(document.body.classList.contains('bma-modal-open')).toBe(true);
    expect(getBodyScrollLockCount()).toBe(1);

    // Second Escape: now closes ResponsiveModal
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    });
    expect(onModalClose).toHaveBeenCalledTimes(1);

    // Unmount modal -> scroll lock fully released
    act(() => {
      root!.render(<ConfirmDialog />);
    });
    expect(document.body.classList.contains('bma-modal-open')).toBe(false);
    expect(getBodyScrollLockCount()).toBe(0);
  });

  it('BmaFlipLoader mask resets watchdog on repeated showBlockingLoader and auto-dismisses with warning toast', () => {
    vi.useFakeTimers();
    root = createRoot(container);

    act(() => {
      root!.render(
        <>
          <BmaFlipLoader mode="mask" watchdogMs={60_000} />
          <ToastContainer />
        </>
      );
    });

    expect(document.querySelector('[aria-busy="true"]')).toBeNull();

    act(() => {
      useUiStore.getState().showBlockingLoader('ขั้นตอนที่ 1');
    });
    expect(document.querySelector('[aria-busy="true"]')?.textContent).toContain('ขั้นตอนที่ 1');

    // Advance 40s then call showBlockingLoader again -> timer must reset to full 60s
    act(() => {
      vi.advanceTimersByTime(40_000);
      useUiStore.getState().showBlockingLoader('ขั้นตอนที่ 2');
    });

    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(useUiStore.getState().blockingLoader.open).toBe(true);

    // Advance remaining 30s -> watchdog fires
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(useUiStore.getState().blockingLoader.open).toBe(false);
    expect(document.querySelector('#bmaToastWrapper')?.textContent).toContain(
      'การทำงานใช้เวลานานผิดปกติ'
    );
  });

  it('BmaFlipLoader scopes custom logo props to spinner element without mutating documentElement', () => {
    root = createRoot(container);
    const beforeBma = document.documentElement.style.getPropertyValue('--logo-bma');

    act(() => {
      root!.render(
        <BmaFlipLoader
          mode="inline"
          logoBma="https://example.com/custom-bma.png"
          logoDept="https://example.com/custom-dept.png"
        />
      );
    });

    const spinner = container.querySelector('.bma-flip-loader') as HTMLElement | null;
    expect(spinner).not.toBeNull();
    expect(spinner!.style.getPropertyValue('--logo-bma')).toContain('custom-bma.png');
    expect(spinner!.style.getPropertyValue('--logo-dept')).toContain('custom-dept.png');
    expect(document.documentElement.style.getPropertyValue('--logo-bma')).toBe(beforeBma);
  });

  it('ToastContainer renders #bmaToastWrapper and dismiss button removes toast', () => {
    root = createRoot(container);
    act(() => {
      root!.render(<ToastContainer />);
      toast.success('บันทึกข้อมูลเรียบร้อย', { duration: 0 });
    });

    const wrapper = document.querySelector('#bmaToastWrapper');
    expect(wrapper).not.toBeNull();
    expect(wrapper?.textContent).toContain('บันทึกข้อมูลเรียบร้อย');

    const closeBtn = wrapper?.querySelector('button[aria-label="ปิดการแจ้งเตือน"]') as HTMLButtonElement;
    expect(closeBtn).not.toBeNull();

    act(() => {
      closeBtn.click();
    });
    expect(document.querySelector('#bmaToastWrapper')).toBeNull();
  });

  it('CommiteShell renders persisted FY option, invalidates queries on FY change, toggles SuperAdmin accordion, and opens logout ConfirmDialog', () => {
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    useAuthStore.setState({
      hydrated: true,
      ssoVerified: true,
      user: {
        id: 'u-1',
        username: 'superadmin',
        email: 'super@bma.go.th',
        role: 'SUPERADMIN',
      },
      personnel: {
        id: 'p-1',
        full_name: 'นายสมชาย ใจดี',
        department_name: 'สำนักเทศกิจ',
      },
      appPermission: {
        role_code: 'COMMITE_SUPERADMIN',
        role_name_th: 'ผู้ดูแลระบบสูงสุด',
        hierarchy_level: 100,
      },
    });
    // Simulate a persisted FY (2567) that is not yet in availableFYs
    useUiStore.getState().setAvailableFYs([2569]);
    useUiStore.getState().setSelectedFY('2567');
    useUiStore.getState().setUnlockAll(true);

    root = createRoot(container);
    act(() => {
      root!.render(
        <ThemeProvider>
          <QueryClientProvider client={queryClient}>
            <MemoryRouter initialEntries={['/dashboard']}>
              <Routes>
                <Route element={<CommiteShell />}>
                  <Route path="/dashboard" element={<div>Dashboard Content</div>} />
                </Route>
              </Routes>
            </MemoryRouter>
            <ConfirmDialog />
            <ToastContainer />
          </QueryClientProvider>
        </ThemeProvider>
      );
    });

    // Persisted FY 2567 is preserved as a valid <option> and selected in #fyPick
    const fySelect = container.querySelector('#fyPick') as HTMLSelectElement;
    expect(fySelect).not.toBeNull();
    expect(fySelect.value).toBe('2567');
    expect(container.textContent).toContain('ปลดล็อกทั้งระบบ');

    // Changing FY invalidates React Query caches
    act(() => {
      fySelect.value = '2569';
      fySelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(useUiStore.getState().selectedFY).toBe('2569');
    expect(invalidateSpy).toHaveBeenCalledTimes(1);

    // SuperAdmin settings accordion toggles its 6 children
    const accordionBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('ตั้งค่าระบบ')
    );
    expect(accordionBtn).not.toBeNull();
    expect(accordionBtn?.getAttribute('aria-expanded')).toBe('false');
    act(() => {
      accordionBtn!.click();
    });
    expect(accordionBtn?.getAttribute('aria-expanded')).toBe('true');
    expect(container.textContent).toContain('โครงสร้างหน่วยงาน');
    expect(container.textContent).toContain('ตั้งค่าทั่วไป');

    // Logout button triggers ConfirmDialog (variant='logout') with userCard
    const logoutBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('ออกจากระบบ')
    );
    expect(logoutBtn).not.toBeNull();
    act(() => {
      logoutBtn!.click();
    });
    const dialog = document.querySelector('[role="alertdialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('ต้องการออกจากระบบหรือไม่?');
    expect(dialog?.textContent).toContain('นายสมชาย ใจดี');
  });
});
