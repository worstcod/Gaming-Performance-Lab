import React, { useState } from 'react';
import { Info } from 'lucide-react';
import { ConfidenceLevel } from '../types/models';

export const Card: React.FC<{
  children: React.ReactNode;
  className?: string;
  elevated?: boolean;
}> = ({ children, className = '', elevated = false }) => (
  <div
    className={`rounded-xl border border-[#2A3142] ${
      elevated
        ? 'bg-gradient-to-b from-[#1E2534] to-[#171C27]'
        : 'bg-gradient-to-b from-[#191E29] to-[#141822]'
    } p-5 shadow-[0_10px_28px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.04)] ${className}`}
  >
    {children}
  </div>
);

export const SectionHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, action }) => (
  <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-[#F1F3F7]">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-[#9299A8]">{subtitle}</p>}
    </div>
    {action && <div className="flex items-center gap-2">{action}</div>}
  </div>
);

export type BadgeTone = 'blue' | 'purple' | 'green' | 'amber' | 'red' | 'neutral';

const TONE_CLASSES: Record<BadgeTone, string> = {
  blue: 'bg-[#4D8DFF]/15 text-[#7AAEFF] border-[#4D8DFF]/30',
  purple: 'bg-[#8B7CFF]/15 text-[#A99EFF] border-[#8B7CFF]/30',
  green: 'bg-[#35C98B]/15 text-[#35C98B] border-[#35C98B]/30',
  amber: 'bg-[#E7AC50]/15 text-[#E7AC50] border-[#E7AC50]/30',
  red: 'bg-[#F16B72]/15 text-[#F16B72] border-[#F16B72]/30',
  neutral: 'bg-[#1D2330] text-[#9299A8] border-[#292F3B]',
};

export const Badge: React.FC<{
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}> = ({ children, tone = 'neutral', className = '' }) => (
  <span
    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]} ${className}`}
  >
    {children}
  </span>
);

export const ConfidencePill: React.FC<{ level: ConfidenceLevel; provisional?: boolean }> = ({
  level,
  provisional,
}) => {
  const tone: BadgeTone = level === 'high' ? 'green' : level === 'moderate' ? 'blue' : 'amber';
  return (
    <span className="inline-flex items-center gap-1.5">
      <Badge tone={tone}>{level.toUpperCase()} CONFIDENCE</Badge>
      {provisional && <Badge tone="amber">PROVISIONAL</Badge>}
    </span>
  );
};

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    size?: 'sm' | 'md' | 'lg';
  }
> = ({ variant = 'primary', size = 'md', className = '', children, ...rest }) => {
  const variantCls =
    variant === 'primary'
      ? 'bg-gradient-to-b from-[#5896FF] to-[#3A7AEF] text-white hover:from-[#68A2FF] hover:to-[#4785F5] border-[#7AAEFF]/30 shadow-[0_2px_12px_rgba(77,141,255,0.28)]'
      : variant === 'secondary'
      ? 'bg-[#1D2330] text-[#F1F3F7] hover:bg-[#262F42] border-[#313A4C]'
      : variant === 'danger'
      ? 'bg-[#F16B72]/15 text-[#F16B72] hover:bg-[#F16B72]/25 border-[#F16B72]/40'
      : 'bg-transparent text-[#9299A8] hover:text-[#F1F3F7] hover:bg-[#1D2330] border-transparent';

  const sizeCls =
    size === 'sm'
      ? 'px-3 py-1.5 text-xs'
      : size === 'lg'
      ? 'px-5 py-2.5 text-sm'
      : 'px-4 py-2 text-sm';

  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-lg border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${variantCls} ${sizeCls} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};

export const MetricTile: React.FC<{
  label: string;
  value: string | number;
  unit?: string;
  sublabel?: string;
  tone?: BadgeTone;
}> = ({ label, value, unit, sublabel, tone = 'neutral' }) => {
  const valueColor =
    tone === 'green'
      ? 'text-[#35C98B]'
      : tone === 'amber'
      ? 'text-[#E7AC50]'
      : tone === 'red'
      ? 'text-[#F16B72]'
      : tone === 'blue'
      ? 'text-[#4D8DFF]'
      : 'text-[#F1F3F7]';

  const borderTop =
    tone === 'green'
      ? 'border-t-[#35C98B]/60'
      : tone === 'amber'
      ? 'border-t-[#E7AC50]/60'
      : tone === 'red'
      ? 'border-t-[#F16B72]/60'
      : tone === 'blue'
      ? 'border-t-[#4D8DFF]/60'
      : 'border-t-[#292F3B]';

  return (
    <div className={`rounded-lg border border-[#292F3B] border-t-2 ${borderTop} bg-gradient-to-b from-[#141923] to-[#10131B] p-3.5`}>
      <div className="text-xs font-medium text-[#9299A8]">{label}</div>
      <div className={`mt-1 flex items-baseline gap-1 text-2xl font-semibold tabular-nums ${valueColor}`}>
        <span>{value}</span>
        {unit && <span className="text-xs font-normal text-[#9299A8]">{unit}</span>}
      </div>
      {sublabel && <div className="mt-1 text-xs text-[#9299A8]">{sublabel}</div>}
    </div>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <Card className="flex flex-col items-center justify-center py-12 text-center">
    <h3 className="text-base font-semibold text-[#F1F3F7]">{title}</h3>
    <p className="mt-2 max-w-md text-sm text-[#9299A8]">{description}</p>
    {action && <div className="mt-5">{action}</div>}
  </Card>
);

export const TestInfoTooltip: React.FC<{
  title: string;
  about: string;
  checks: string;
  howToDo: string[];
}> = ({ title, about, checks, howToDo }) => {
  const [open, setOpen] = useState(false);

  return (
    <div
      className="relative inline-flex shrink-0"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={`Test info: ${title}`}
        className="flex h-6 w-6 items-center justify-center rounded-full border border-[#292F3B] bg-[#11141B] text-[#7AAEFF] transition-colors hover:border-[#4D8DFF] hover:bg-[#4D8DFF]/15 hover:text-[#F1F3F7]"
      >
        <Info className="h-3.5 w-3.5" />
      </button>

      {open && (
        <div
          role="tooltip"
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 top-full z-50 mt-2 w-80 rounded-xl border border-[#4D8DFF]/40 bg-[#171B24] p-3.5 text-left shadow-2xl"
        >
          <div className="text-xs font-semibold text-[#F1F3F7]">{title}</div>
          <div className="mt-2 space-y-2 text-[11px] leading-relaxed">
            <div>
              <span className="font-semibold text-[#7AAEFF]">About: </span>
              <span className="text-[#9299A8]">{about}</span>
            </div>
            <div>
              <span className="font-semibold text-[#35C98B]">What it checks: </span>
              <span className="text-[#9299A8]">{checks}</span>
            </div>
            <div>
              <span className="font-semibold text-[#E7AC50]">What you need to do:</span>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[#F1F3F7]">
                {howToDo.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
