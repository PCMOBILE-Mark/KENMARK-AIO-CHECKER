interface MetricCellProps {
  label: string;
  value: string | number;
  unit?: string;
  sublabel?: string;
  tone?: 'default' | 'accent' | 'pass' | 'warning' | 'fail';
}

export function MetricCell({ label, value, unit, sublabel, tone = 'default' }: MetricCellProps) {
  const toneClass =
    tone === 'accent'
      ? 'text-cyan-600 dark:text-cyan-400'
      : tone === 'pass'
        ? 'text-emerald-600 dark:text-emerald-400'
        : tone === 'warning'
          ? 'text-amber-600 dark:text-amber-400'
          : tone === 'fail'
            ? 'text-rose-600 dark:text-rose-400'
            : 'text-slate-900 dark:text-slate-50';

  return (
    <div className="min-w-0">
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">{label}</div>
      <div className="mt-1 flex items-baseline gap-1.5 min-w-0">
        <span className={`font-mono text-2xl font-semibold tabular-nums truncate ${toneClass}`}>
          {value}
        </span>
        {unit && (
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 shrink-0">
            {unit}
          </span>
        )}
      </div>
      {sublabel && (
        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-500 truncate">{sublabel}</div>
      )}
    </div>
  );
}
