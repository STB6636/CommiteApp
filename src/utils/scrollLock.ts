let lockCount = 0;

/**
 * Reference-counted body scroll lock (`bma-modal-open`) shared by
 * ResponsiveModal, ConfirmDialog, and mobile navigation drawer so
 * overlapping overlays never prematurely unlock scrolling.
 */
export function acquireBodyScrollLock(): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }

  let released = false;
  lockCount += 1;
  if (lockCount === 1) {
    document.body.classList.add('bma-modal-open');
  }

  return () => {
    if (released) return;
    released = true;
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount === 0) {
      document.body.classList.remove('bma-modal-open');
    }
  };
}

export function getBodyScrollLockCount(): number {
  return lockCount;
}
