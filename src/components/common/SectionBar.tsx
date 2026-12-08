import React from 'react';
import { List, type LucideIcon } from 'lucide-react';

export interface SectionBarProps {
  title: string;
  subtitle?: string;
  icon?: LucideIcon | React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}

function isLucideComponent(icon: LucideIcon | React.ReactNode): icon is LucideIcon {
  return (
    typeof icon === 'function' ||
    (typeof icon === 'object' && icon !== null && '$$typeof' in icon && !React.isValidElement(icon))
  );
}

export function SectionBar({
  title,
  subtitle,
  icon = List,
  right,
  className = '',
}: SectionBarProps) {
  const iconEl = isLucideComponent(icon)
    ? React.createElement(icon, { className: 'w-[18px] h-[18px]' })
    : icon;

  return (
    <div className={`flex flex-wrap items-center gap-3 mb-4 ${className}`}>
      <div
        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
        style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
      >
        {iconEl}
      </div>
      <div className="min-w-0">
        <h2 className="font-bold text-base leading-tight text-[var(--text)]">{title}</h2>
        {subtitle && <p className="text-xs text-[var(--muted)] mt-0.5">{subtitle}</p>}
      </div>
      {right && <div className="ml-auto flex flex-wrap gap-2 items-center">{right}</div>}
    </div>
  );
}
