import React from 'react';
import { CalendarRange } from 'lucide-react';
import { useUiStore } from '@/stores/useUiStore';
import { fyLabel, fyRangeText } from '@/utils/fiscalYear';

export interface FyNoteBannerProps {
  fy?: string | number;
  extra?: React.ReactNode;
  className?: string;
}

export function FyNoteBanner({ fy, extra, className = '' }: FyNoteBannerProps) {
  const storeFY = useUiStore((s) => s.selectedFY);
  const activeFY = fy !== undefined ? fy : storeFY;

  return (
    <div
      className={`bma-card px-3.5 py-2.5 mb-4 text-xs flex flex-wrap items-center gap-2 ${className}`}
      style={{
        borderLeft: '4px solid var(--brand-2)',
        color: 'var(--muted)',
      }}
    >
      <CalendarRange className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-1)' }} />
      <strong className="font-bold" style={{ color: 'var(--brand-1)' }}>
        {fyLabel(activeFY)}
      </strong>
      <span>· {fyRangeText(activeFY)}</span>
      {extra && <div className="ml-auto flex items-center gap-2">{extra}</div>}
    </div>
  );
}
