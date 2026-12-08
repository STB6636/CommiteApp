import { create } from 'zustand';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: number;
  variant: ToastVariant;
  message: string;
  title?: string;
  duration: number;
  createdAt: number;
}

export interface ToastOptions {
  title?: string;
  duration?: number;
}

interface ToastStoreState {
  toasts: ToastItem[];
  addToast: (variant: ToastVariant, message: string, options?: ToastOptions) => number;
  dismissToast: (id: number) => void;
  clearToasts: () => void;
}

const DEFAULT_DURATIONS: Record<ToastVariant, number> = {
  success: 3200,
  info: 3600,
  warning: 4500,
  error: 5200,
};

let toastSeq = 0;
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function clearTimer(id: number) {
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
  }
}

export const useToastStore = create<ToastStoreState>((set, get) => ({
  toasts: [],

  addToast: (variant, message, options) => {
    toastSeq += 1;
    const id = toastSeq;
    const duration = options?.duration ?? DEFAULT_DURATIONS[variant];
    const item: ToastItem = {
      id,
      variant,
      message,
      title: options?.title,
      duration,
      createdAt: Date.now(),
    };

    set((state) => ({
      toasts: [...state.toasts.slice(-4), item],
    }));

    if (duration > 0) {
      const timer = setTimeout(() => {
        timers.delete(id);
        get().dismissToast(id);
      }, duration);
      timers.set(id, timer);
    }

    return id;
  },

  dismissToast: (id) => {
    clearTimer(id);
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },

  clearToasts: () => {
    for (const id of timers.keys()) {
      clearTimer(id);
    }
    set({ toasts: [] });
  },
}));

export const toast = {
  success: (message: string, options?: ToastOptions) =>
    useToastStore.getState().addToast('success', message, options),
  error: (message: string, options?: ToastOptions) =>
    useToastStore.getState().addToast('error', message, options),
  warning: (message: string, options?: ToastOptions) =>
    useToastStore.getState().addToast('warning', message, options),
  info: (message: string, options?: ToastOptions) =>
    useToastStore.getState().addToast('info', message, options),
  dismiss: (id: number) => useToastStore.getState().dismissToast(id),
  clear: () => useToastStore.getState().clearToasts(),
};
