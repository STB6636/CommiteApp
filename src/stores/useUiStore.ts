import { create } from 'zustand';
import { getCurrentThaiFY } from '@/utils/fiscalYear';

export const STB_FY_STORAGE_KEY = 'stb_fy';

export const DEFAULT_LOGO_BMA =
  'https://pr-bangkok.com/wp-content/uploads/2025/06/231116_BMA-Emblem_Edited_Green-600x600.png';
export const DEFAULT_LOGO_DEPT =
  'https://upload.wikimedia.org/wikipedia/commons/3/35/Patch_of_Bangkok_City_Law_Enforcement_Department.png';

export function normalizeFYInput(fy: string | number | null | undefined): string {
  if (fy === null || fy === undefined) return 'all';
  const raw = String(fy).trim();
  if (!raw || raw === 'all') return 'all';
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 2400 ? String(parsed) : 'all';
}

function readPersistedFY(): string {
  try {
    if (typeof window === 'undefined') return 'all';
    return normalizeFYInput(window.localStorage.getItem(STB_FY_STORAGE_KEY));
  } catch {
    return 'all';
  }
}

function persistFY(fy: string): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STB_FY_STORAGE_KEY, fy);
  } catch {
    // ignore storage quota errors
  }
}

export interface BlockingLoaderState {
  open: boolean;
  message?: string;
  seq: number;
}

export interface UiState {
  selectedFY: string;
  availableFYs: number[];
  unlockAll: boolean;
  systemName: string;
  orgName: string;
  orgSub: string;
  logoUrl: string;
  logoBma: string;
  blockingLoader: BlockingLoaderState;
  activePersonProfileId: string | null;
  activeProjectProfileId: string | null;

  setSelectedFY: (fy: string | number) => void;
  setAvailableFYs: (years: number[]) => void;
  setUnlockAll: (unlockAll: boolean) => void;
  setBranding: (branding: {
    systemName?: string;
    orgName?: string;
    orgSub?: string;
    logoUrl?: string;
    logoBma?: string;
  }) => void;
  showBlockingLoader: (message?: string) => void;
  hideBlockingLoader: () => void;
  setActivePersonProfileId: (id: string | null) => void;
  setActiveProjectProfileId: (id: string | null) => void;
}

function normalizeAvailableFYs(years: number[]): number[] {
  const set = new Set<number>([getCurrentThaiFY()]);
  for (const y of years) {
    const n = Number(y);
    if (Number.isFinite(n) && n > 2400) {
      set.add(Math.trunc(n));
    }
  }
  return Array.from(set).sort((a, b) => b - a);
}

export const useUiStore = create<UiState>((set) => ({
  selectedFY: readPersistedFY(),
  availableFYs: normalizeAvailableFYs([]),
  unlockAll: false,
  systemName: 'ระบบบริหารจัดการรายชื่อคณะกรรมการ',
  orgName: 'สำนักเทศกิจ กรุงเทพมหานคร',
  orgSub: 'กรุงเทพมหานคร',
  logoUrl: DEFAULT_LOGO_DEPT,
  logoBma: DEFAULT_LOGO_BMA,
  blockingLoader: { open: false, seq: 0 },
  activePersonProfileId: null,
  activeProjectProfileId: null,

  setSelectedFY: (fy) => {
    const next = normalizeFYInput(fy);
    persistFY(next);
    set({ selectedFY: next });
  },

  setAvailableFYs: (years) => {
    set({ availableFYs: normalizeAvailableFYs(years) });
  },

  setUnlockAll: (unlockAll) => set({ unlockAll }),

  setBranding: (branding) =>
    set((state) => ({
      systemName: branding.systemName ?? state.systemName,
      orgName: branding.orgName ?? state.orgName,
      orgSub: branding.orgSub ?? state.orgSub,
      logoUrl: branding.logoUrl ?? state.logoUrl,
      logoBma: branding.logoBma ?? state.logoBma,
    })),

  showBlockingLoader: (message) =>
    set((state) => ({
      blockingLoader: {
        open: true,
        message: message ?? 'กำลังดำเนินการ...',
        seq: state.blockingLoader.seq + 1,
      },
    })),

  hideBlockingLoader: () =>
    set((state) => ({
      blockingLoader: {
        open: false,
        message: undefined,
        seq: state.blockingLoader.seq,
      },
    })),

  setActivePersonProfileId: (id) => set({ activePersonProfileId: id }),

  setActiveProjectProfileId: (id) => set({ activeProjectProfileId: id }),
}));
