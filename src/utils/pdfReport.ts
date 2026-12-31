import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  DiagnosticIssue,
  ModuleId,
  ModuleResult,
  ReportMetadata,
  SystemSpecs,
  TestStatus,
} from '../types/diagnostics';
import { computeOverallStatus } from '../types/diagnostics';

function statusLabel(status: TestStatus): string {
  switch (status) {
    case 'pass':
      return 'PASS';
    case 'warning':
      return 'WARNING';
    case 'fail':
      return 'FAIL';
    default:
      return 'NOT TESTED';
  }
}

export function exportDiagnosticPDF(params: {
  metadata: ReportMetadata;
  specs: SystemSpecs;
  results: Record<Exclude<ModuleId, 'overview' | 'reports'>, ModuleResult>;
  issues: DiagnosticIssue[];
}): void {
  const { metadata, specs, results, issues } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  const overall = computeOverallStatus(results, issues);

  // Dark slate instrument header banner
  doc.setFillColor(10, 13, 18);
  doc.rect(0, 0, pageWidth, 108, 'F');

  doc.setFillColor(6, 182, 212);
  doc.rect(0, 105, pageWidth, 3, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('KenMark AIO Checker', margin, 44);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  doc.text('Comprehensive Hardware Diagnostic & Verification Report', margin, 62);
  doc.text(`Generated: ${new Date().toLocaleString()}`, margin, 80);

  // Overall status box on right of header
  const badgeColor: [number, number, number] =
    overall === 'pass'
      ? [16, 185, 129]
      : overall === 'warning'
        ? [245, 158, 11]
        : overall === 'fail'
          ? [239, 68, 68]
          : [100, 116, 139];

  doc.setFillColor(badgeColor[0], badgeColor[1], badgeColor[2]);
  doc.roundedRect(pageWidth - margin - 120, 34, 120, 38, 4, 4, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('OVERALL RESULT', pageWidth - margin - 60, 48, { align: 'center' });
  doc.setFontSize(12);
  doc.text(statusLabel(overall), pageWidth - margin - 60, 64, { align: 'center' });

  let y = 132;

  // Device & Service Metadata table
  const resultList = Object.values(results);
  const testedCount = resultList.filter((r) => r.status !== 'untested').length;
  const passCount = resultList.filter((r) => r.status === 'pass').length;
  const warnCount = resultList.filter((r) => r.status === 'warning').length;
  const failCount = resultList.filter((r) => r.status === 'fail').length;

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('1. Device & Inspection Summary', margin, y);
  y += 8;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 6, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 110 },
      1: { cellWidth: 150 },
      2: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 110 },
      3: { cellWidth: 'auto' },
    },
    body: [
      [
        'Device Model',
        metadata.deviceModel || 'Not specified',
        'Asset Tag',
        metadata.assetTag || 'Not specified',
      ],
      [
        'Serial Number',
        metadata.serialNumber || 'Not specified',
        'Customer / Owner',
        metadata.customerName || 'Not specified',
      ],
      [
        'Technician',
        metadata.technicianName || 'Not specified',
        'Modules Checked',
        `${testedCount} / ${resultList.length}`,
      ],
      [
        'Pass / Warn / Fail',
        `${passCount} Pass · ${warnCount} Warn · ${failCount} Fail`,
        'Detected Issues',
        `${issues.length} item${issues.length === 1 ? '' : 's'}`,
      ],
    ],
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = (doc as any).lastAutoTable.finalY + 22;

  // System Specifications table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Detected Hardware Specifications', margin, y);
  y += 8;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 5, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 130 },
      1: { cellWidth: 'auto' },
    },
    body: [
      ['Operating System', `${specs.os} (${specs.osVersionDetail})`],
      ['Device Form Factor', `${specs.formFactor} · ${specs.deviceType} · Model Hint: ${specs.deviceModelHint}`],
      ['Browser Engine', specs.browser],
      ['CPU Architecture & Threads', `${specs.architecture} (${specs.bitness}) · ${specs.cpuCores > 0 ? `${specs.cpuCores} logical threads` : 'Unavailable'}`],
      [
        'Memory & JS Heap',
        `${specs.deviceMemoryGB !== null ? `~${specs.deviceMemoryGB} GB (browser cap 8 GB)` : 'Unavailable'}${
          specs.jsHeapLimitMB !== null ? ` · JS Heap Max: ${specs.jsHeapLimitMB} MB` : ''
        }`,
      ],
      ['Graphics / GPU Renderer', `${specs.gpuRenderer} (${specs.gpuClass})`],
      ['GPU Vendor & APIs', `${specs.gpuVendor} · ${specs.webglVersion} · ${specs.glslVersion}`],
      [
        'WebGPU & Texture Limits',
        `${specs.webgpuSupported ? specs.webgpuAdapterInfo : 'Unavailable'} · Max Tex: ${specs.maxTextureSize ?? 'n/a'} px · Aniso: ${
          specs.maxAnisotropy ? `${specs.maxAnisotropy}×` : 'n/a'
        }`,
      ],
      [
        'Display Resolution & Refresh',
        `Logical ${specs.screenWidth}×${specs.screenHeight} · Physical ${specs.physicalWidth}×${specs.physicalHeight} (${specs.devicePixelRatio}× DPR) · ${
          specs.estimatedRefreshHz ? `~${specs.estimatedRefreshHz} Hz (${specs.measuredFrameMs ?? '—'} ms)` : 'Refresh n/a'
        }`,
      ],
      [
        'Color Gamut / HDR / Screens',
        `${specs.colorGamut} · ${specs.hdrSupport} · ${specs.colorDepth}-bit · Extended: ${
          specs.isExtendedDisplay === null ? 'n/a' : specs.isExtendedDisplay ? 'Yes' : 'No'
        }`,
      ],
      [
        'Browser Storage Quota',
        specs.storageQuotaGB !== null
          ? `${specs.storageQuotaGB} GB allocated (${specs.storageUsageGB ?? 0} GB used)`
          : 'Unavailable',
      ],
      [
        'Audio & Media Devices',
        `${specs.audioInputCount} mic(s) · ${specs.videoInputCount} cam(s) · ${specs.audioOutputCount} output(s) · ${
          specs.audioSampleRateHz ? `${specs.audioSampleRateHz} Hz` : 'Rate n/a'
        }`,
      ],
      [
        'Peripheral APIs & Battery',
        `BT:${specs.bluetoothSupported ? 'Y' : 'N'} USB:${specs.usbSupported ? 'Y' : 'N'} HID:${specs.hidSupported ? 'Y' : 'N'} Serial:${specs.serialSupported ? 'Y' : 'N'}${
          specs.batteryLevelPct !== null ? ` · Battery: ${specs.batteryLevelPct}% (${specs.batteryCharging ? 'AC' : 'DC'})` : ''
        }`,
      ],
      [
        'Network Status',
        `${specs.online ? 'Online' : 'Offline'} · Type: ${specs.connectionType} · Profile: ${specs.effectiveType}${
          specs.downlinkMbps !== null ? ` · Downlink: ${specs.downlinkMbps} Mbps` : ''
        }${specs.rttMs !== null ? ` · RTT: ${specs.rttMs} ms` : ''}`,
      ],
    ],
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = (doc as any).lastAutoTable.finalY + 22;

  // Diagnostic Module Results Table
  if (y > 620) {
    doc.addPage();
    y = 48;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('3. Hardware Diagnostic Results', margin, y);
  y += 8;

  const moduleRows = resultList.map((mod) => {
    const metricEntries = Object.entries(mod.metrics)
      .slice(0, 4)
      .map(([k, v]) => `${k}: ${v}`)
      .join(' | ');
    const details = [mod.summary, metricEntries, mod.notes ? `Note: ${mod.notes}` : '']
      .filter(Boolean)
      .join('\n');
    return [mod.name, statusLabel(mod.status), details];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    head: [['Module', 'Status', 'Measured Details & Technician Notes']],
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 9 },
    styles: { fontSize: 8, cellPadding: 6, textColor: [30, 41, 59], lineColor: [226, 232, 240], overflow: 'linebreak' },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 118 },
      1: { fontStyle: 'bold', halign: 'center', cellWidth: 74 },
      2: { cellWidth: 'auto' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 1) {
        const text = String(data.cell.raw);
        if (text === 'PASS') data.cell.styles.textColor = [5, 150, 105];
        else if (text === 'WARNING') data.cell.styles.textColor = [217, 119, 6];
        else if (text === 'FAIL') data.cell.styles.textColor = [220, 38, 38];
        else data.cell.styles.textColor = [100, 116, 139];
      }
    },
    body: moduleRows,
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = (doc as any).lastAutoTable.finalY + 22;

  // Detected Issues & Recommendations
  if (y > 650) {
    doc.addPage();
    y = 48;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('4. Detected Issues & Recommendations', margin, y);
  y += 8;

  if (issues.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(5, 150, 105);
    doc.text('No critical hardware problems or warnings were automatically detected.', margin, y + 12);
    y += 28;
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      head: [['Severity', 'Component', 'Issue & Recommendation']],
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontSize: 9 },
      styles: { fontSize: 8, cellPadding: 6, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 68, halign: 'center' },
        1: { fontStyle: 'bold', cellWidth: 100 },
        2: { cellWidth: 'auto' },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 0) {
          const val = String(data.cell.raw);
          if (val === 'CRITICAL') data.cell.styles.textColor = [220, 38, 38];
          else if (val === 'WARNING') data.cell.styles.textColor = [217, 119, 6];
          else data.cell.styles.textColor = [2, 132, 199];
        }
      },
      body: issues.map((issue) => [
        issue.severity.toUpperCase(),
        issue.component,
        `${issue.title}\n${issue.detail}\nAction: ${issue.recommendation}`,
      ]),
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    y = (doc as any).lastAutoTable.finalY + 20;
  }

  // Overall technician notes
  if (metadata.overallNotes.trim()) {
    if (y > 680) {
      doc.addPage();
      y = 48;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('5. Technician Summary Notes', margin, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    const wrapped = doc.splitTextToSize(metadata.overallNotes.trim(), pageWidth - margin * 2);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 12 + 20;
  }

  // Footer note on every page
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageHeight - 36, pageWidth - margin, pageHeight - 36);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'KenMark AIO Checker · Browser-executed hardware diagnostics (OS thermal sensors require native tools).',
      margin,
      pageHeight - 20
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, pageHeight - 20, { align: 'right' });
  }

  const safeTag = (metadata.assetTag || metadata.deviceModel || 'device')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 32);
  const dateStamp = new Date().toISOString().slice(0, 10);
  doc.save(`KenMark_Diagnostic_${safeTag}_${dateStamp}.pdf`);
}
