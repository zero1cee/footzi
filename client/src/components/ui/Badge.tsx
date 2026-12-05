import React from 'react';
import { cn } from '@/lib/utils';
import { useSettingsStore } from '@/store/useSettingsStore';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'sand' | 'outline' | 'subtle';
}

export const Badge: React.FC<BadgeProps> = ({
  className,
  variant = 'default',
  children,
  ...props
}) => {
  const isV62 = useSettingsStore((s) => s.settings.storefrontTheme) !== 'classic';

  const variants = isV62
    ? {
        default: 'bg-[#111311] text-white border-[#111311]',
        sand: 'bg-[#F5EFE0] text-[#7A5D2E] border-[#E7DCC1] font-semibold',
        outline: 'bg-transparent text-[#181A18] border-[#D4D9D2]',
        subtle: 'bg-[#E3F2E7] text-[#2F6242] border-[#C5DEC9]',
      }
    : {
        default: 'bg-charcoal-900 text-ivory-50 border-charcoal-900',
        sand: 'bg-sand-100 text-sand-700 border-sand-300 font-medium',
        outline: 'bg-transparent text-charcoal-800 border-charcoal-300',
        subtle: 'bg-ivory-200 text-charcoal-700 border-ivory-300',
      };

  return (
    <span
      className={cn(
        'inline-flex items-center px-2.5 py-0.5 text-[10px] uppercase tracking-widest font-medium border select-none',
        isV62 ? 'rounded-full' : 'rounded-xs',
        variants[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
};
