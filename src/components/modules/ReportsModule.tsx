import { useState } from 'react';
import { FileDown, Save, Copy, Check, Trash2, FileJson } from 'lucide-react';
import {
  computeOverallStatus,
  type DiagnosticIssue,
  type ModuleId,
  type ModuleResult,
  type ReportMetadata,
  type SavedDiagnosticReport,
  type SystemSpecs,
} from '../../types/diagnostics';
import { exportDiagnosticPDF } from '../../utils/pdfReport';
import { MetricCell } from '../shared/MetricCell';
import { StatusText } from '../shared/ModuleHeader';

interface ReportsModuleProps {
  specs: SystemSpecs | null;
  results: Record<Exclude<ModuleId, 'overview' | 'reports'>, ModuleResult>;
  issues: DiagnosticIssue[];
  metadata: ReportMetadata;
  onChangeMetadata: (patch: Partial<ReportMetadata>) => void;
  history: SavedDiagnosticReport[];
  onSaveSnapshot: () => void;
  onDeleteSnapshot: (id: string) => void;
  onExportPDF: () => void;
  onOpenModule: (id: ModuleId) => void;
}

export function ReportsModule({
  specs,
  results,
  issues,
  metadata,
  onChangeMetadata,
  history,
  onSaveSnapshot,
  onDeleteSnapshot,
  onExportPDF,
  onOpenModule,
}: ReportsModuleProps) {
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const list = Object.values(results);
  const passCount = list.filter((r) => r.status === 'pass').length;
  const warnCount = list.filter((r) => r.status === 'warning').length;
  const failCount = list.filter((r) => r.status === 'fail').length;
  const testedCount = list.filter((r) => r.status !== 'untested').length;
  const overall = computeOverallStatus(results, issues);

  const handleSave = () => {
    onSaveSnapshot();
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleCopySummary = async () => {
    const lines = [
      `KenMark AIO Checker — Diagnostic Report`,
      `Date: ${new Date().toLocaleString()}`,
      `Device: ${metadata.deviceModel || 'N/A'} | Asset: ${metadata.assetTag || 'N/A'} | Serial: ${metadata.serialNumber || 'N/A'}`,
      `Technician: ${metadata.technicianName || 'N/A'}`,
      `Overall: ${overall.toUpperCase()} (${passCount} Pass / ${warnCount} Warn / ${failCount} Fail / ${list.length - testedCount} Untested)`,
      '',
      'Specs:',
      specs
        ? `- OS: ${specs.os} | CPU: ${specs.cpuCores} threads | RAM API: ${specs.deviceMemoryGB ?? 'N/A'} GB | GPU: ${specs.gpuRenderer}`
        : '- Unavailable',
      '',
      'Modules:',
      ...list.map((m) => `- ${m.name}: ${m.status.toUpperCase()} — ${m.summary}`),
    ];
    if (issues.length > 0) {
      lines.push('', 'Detected Issues:', ...issues.map((i) => `- [${i.severity.toUpperCase()}] ${i.title}: ${i.detail}`));
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted iframes
    }
  };

  const handleExportJSON = () => {
    if (!specs) return;
    const payload = {
      generatedAt: new Date().toISOString(),
      app: 'KenMark AIO Checker',
      overallStatus: overall,
      metadata,
      specs,
      results,
      issues,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `KenMark_Report_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between pb-5 border-b border-slate-200 dark:border-[#222B3A]">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              Hardware Report & PDF Export
            </h1>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
              ·
            </span>
            <StatusText status={overall} />
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Review every hardware check, attach device/asset details, archive snapshots locally, and download structured PDF diagnostic reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-[#2A3547] bg-white dark:bg-[#141A24] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1B2330] transition-colors whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy Summary'}
          </button>
          <button
            type="button"
            onClick={handleExportJSON}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-[#2A3547] bg-white dark:bg-[#141A24] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1B2330] transition-colors whitespace-nowrap"
          >
            <FileJson className="w-3.5 h-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-cyan-500/50 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20 transition-colors whitespace-nowrap"
          >
            {savedNotice ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            {savedNotice ? 'Saved' : 'Save Snapshot'}
          </button>
          <button
            type="button"
            onClick={onExportPDF}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-cyan-600 hover:bg-cyan-500 text-white transition-colors whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            Download PDF Report
          </button>
        </div>
      </div>

      {/* KPI summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-[#222B3A] border border-slate-200 dark:border-[#222B3A] rounded-lg overflow-hidden">
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell label="Modules Tested" value={`${testedCount}/${list.length}`} tone="accent" />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell label="Passed Checks" value={passCount} tone="pass" />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell label="Warnings / Fails" value={`${warnCount} / ${failCount}`} tone={failCount > 0 ? 'fail' : warnCount > 0 ? 'warning' : 'default'} />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell label="Saved Reports" value={history.length} sublabel="Stored locally" />
        </div>
      </div>

      {/* Metadata Form */}
      <section className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Device & Service Ticket Details
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            { key: 'deviceModel', label: 'Device Model', placeholder: 'e.g. ThinkPad T14 Gen 4' },
            { key: 'serialNumber', label: 'Serial Number', placeholder: 'e.g. PF4ABC12' },
            { key: 'assetTag', label: 'Asset Tag / Ticket #', placeholder: 'e.g. KM-2026-041' },
            { key: 'customerName', label: 'Customer / Department', placeholder: 'Optional' },
            { key: 'technicianName', label: 'Technician Name', placeholder: 'e.g. Ken' },
          ].map((field) => (
            <div key={field.key}>
              <label
                htmlFor={`meta-${field.key}`}
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                {field.label}
              </label>
              <input
                id={`meta-${field.key}`}
                type="text"
                value={metadata[field.key as keyof ReportMetadata]}
                onChange={(e) => onChangeMetadata({ [field.key]: e.target.value })}
                placeholder={field.placeholder}
                className="w-full rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
          ))}
        </div>
        <div>
          <label
            htmlFor="meta-notes"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
          >
            Overall Diagnostic Conclusion
          </label>
          <textarea
            id="meta-notes"
            value={metadata.overallNotes}
            onChange={(e) => onChangeMetadata({ overallNotes: e.target.value })}
            rows={3}
            placeholder="Final repair recommendation, parts required, or sign-off notes included on the PDF report..."
            className="w-full rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
          />
        </div>
      </section>

      {/* Consolidated Module Results */}
      <section className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#222B3A]">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Consolidated Diagnostic Matrix
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#1E2633] text-slate-500 dark:text-slate-400">
                <th className="py-3 px-5">Module</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Summary & Key Measurements</th>
                <th className="py-3 px-4">Notes</th>
                <th className="py-3 px-5 text-right">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1C2432]">
              {list.map((mod) => (
                <tr key={mod.id}>
                  <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {mod.name}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <StatusText status={mod.status} />
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300 font-mono">
                    {mod.summary}
                  </td>
                  <td className="py-3 px-4 text-slate-500 dark:text-slate-400 max-w-xs truncate">
                    {mod.notes || '—'}
                  </td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenModule(mod.id)}
                      className="text-cyan-600 dark:text-cyan-400 hover:underline font-medium"
                    >
                      Open
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Saved Report History */}
      <section className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#222B3A] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Saved Report History (Local Storage)
          </h2>
          <span className="font-mono text-xs text-slate-500">{history.length} saved</span>
        </div>

        {history.length === 0 ? (
          <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
            No saved snapshots yet. Click &ldquo;Save Snapshot&rdquo; above to archive the current device inspection for future PDF re-export.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#1E2633] text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-5">Date</th>
                  <th className="py-2.5 px-4">Device / Asset</th>
                  <th className="py-2.5 px-4">Serial</th>
                  <th className="py-2.5 px-4">Overall</th>
                  <th className="py-2.5 px-4">Issues</th>
                  <th className="py-2.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1C2432]">
                {history.map((snap) => (
                  <tr key={snap.id}>
                    <td className="py-2.5 px-5 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {new Date(snap.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                      {snap.metadata.deviceModel || 'Unnamed Device'}
                      {snap.metadata.assetTag ? ` · ${snap.metadata.assetTag}` : ''}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300">
                      {snap.metadata.serialNumber || '—'}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <StatusText status={snap.overallStatus} />
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {snap.issues.length}
                    </td>
                    <td className="py-2.5 px-5 text-right whitespace-nowrap space-x-3">
                      <button
                        type="button"
                        onClick={() =>
                          exportDiagnosticPDF({
                            metadata: snap.metadata,
                            specs: snap.specs,
                            results: snap.results,
                            issues: snap.issues,
                          })
                        }
                        className="text-cyan-600 dark:text-cyan-400 hover:underline font-medium"
                      >
                        PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSnapshot(snap.id)}
                        className="text-rose-500 hover:text-rose-400 inline-flex items-center"
                        aria-label="Delete saved report"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
