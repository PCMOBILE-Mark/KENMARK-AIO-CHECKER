import { CheckCircle2, AlertTriangle, XCircle, Minus, RotateCcw } from 'lucide-react';
import type { TestStatus } from '../../types/diagnostics';

interface ModuleHeaderProps {
  title: string;
  description: string;
  status: TestStatus;
  onSetStatus: (status: TestStatus) => void;
  onReset?: () => void;
  extraActions?: React.ReactNode;
}

export function StatusText({ status }: { status: TestStatus }) {
  if (status === 'pass') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Pass
      </span>
    );
  }
  if (status === 'warning') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">
        <AlertTriangle className="w-3.5 h-3.5" />
        Warning
      </span>
    );
  }
  if (status === 'fail') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 whitespace-nowrap shrink-0">
        <XCircle className="w-3.5 h-3.5" />
        Fail
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
      <Minus className="w-3.5 h-3.5" />
      Not Tested
    </span>
  );
}

export function ModuleHeader({
  title,
  description,
  status,
  onSetStatus,
  onReset,
  extraActions,
}: ModuleHeaderProps) {
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between pb-5 border-b border-slate-200 dark:border-[#222B3A]">
      <div className="min-w-0">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            {title}
          </h1>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <StatusText status={status} />
        </div>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
          {description}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {extraActions}
        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-[#2A3547] bg-white dark:bg-[#141A24] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1B2330] transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        )}
        <div
          className="inline-flex items-center p-0.5 rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-100 dark:bg-[#0D1117]"
          role="group"
          aria-label="Mark test result"
        >
          <button
            type="button"
            onClick={() => onSetStatus('pass')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              status === 'pass'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400'
            }`}
          >
            Pass
          </button>
          <button
            type="button"
            onClick={() => onSetStatus('warning')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              status === 'warning'
                ? 'bg-amber-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400'
            }`}
          >
            Warn
          </button>
          <button
            type="button"
            onClick={() => onSetStatus('fail')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              status === 'fail'
                ? 'bg-rose-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400'
            }`}
          >
            Fail
          </button>
        </div>
      </div>
    </div>
  );
}
