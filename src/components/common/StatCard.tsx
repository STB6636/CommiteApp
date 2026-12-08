import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { GRAD_D, GRAD_L } from '@/utils/formatters';

export interface StatCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon | React.ReactNode;
  gradientIndex?: number;
  subtitle?: string;
  onClick?: () => void;
  className?: string;
}

function isLucideComponent(icon: LucideIcon | React.ReactNode): icon is LucideIcon {
  return (
    typeof icon === 'function' ||
    (typeof icon === 'object' && icon !== null && '$$typeof' in icon && !React.isValidElement(icon))
  );
}

export function StatCard({
  title,
  value,
  icon,
  gradientIndex = 0,
  subtitle = 'รายการ',
  onClick,
  className = '',
}: StatCardProps) {
  const theme = useOptionalTheme();
  const palette = theme?.isDark ? GRAD_D : GRAD_L;
  const [fromColor, toColor] = palette[Math.abs(Math.trunc(gradientIndex)) % palette.length];

  const iconEl = isLucideComponent(icon)
    ? React.createElement(icon, { className: 'w-5 h-5' })
    : icon;

  const Comp = onClick ? 'button' : 'div';

  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      style={{ background: `linear-gradient(135deg, ${fromColor}, ${toColor})` }}
      className={`stat-card ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      <div className="deco-1" aria-hidden="true" />
      <div className="deco-2" aria-hidden="true" />
      <div className="stat-content">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold text-white/90 break-words leading-snug">{title}</p>
          <div className="stat-icon-box">{iconEl}</div>
        </div>
        <p className="text-3xl font-extrabold mt-2 tracking-tight text-white">
          {typeof value === 'number' ? value.toLocaleString('th-TH') : value}
        </p>
        {subtitle && <p className="text-[11px] text-white/80 mt-0.5">{subtitle}</p>}
      </div>
    </Comp>
  );
}
