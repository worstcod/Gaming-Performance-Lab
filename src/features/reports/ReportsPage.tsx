import React, { useState } from 'react';
import { Archive, Download, FileText, RotateCcw, Upload } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { computeDomainSummaries, DOMAIN_LABELS } from '../../core/analytics-engine/scoringEngine';
import { PlayerExportBundleSchema } from '../../types/models';
import { getGplApi, IS_WEB_DEMO } from '../../services/gplClient';
import { buildPdfReportBase64 } from '../../services/pdfReportService';
import { Badge, Button, Card, EmptyState, SectionHeader } from '../../components/ui';

export const ReportsPage: React.FC = () => {
  const {
    activePlayer,
    latestDevice,
    assessmentSessions,
    latestDiagnostic,
    activeTrainingPlan,
    progressSnapshots,
    backups,
    exportPlayerBundle,
    importPlayerBundle,
    createBackup,
    restoreBackup,
    setActiveNav,
  } = useApp();

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (IS_WEB_DEMO) {
    return (
      <EmptyState
        title="PDF Reports & SQLite Backups — Windows Desktop App"
        description="Printable PDF scientific reports, full validated JSON player bundles, and local SQLite snapshot backup & restore are available in the offline Windows Desktop App."
        action={
          <Button onClick={() => setActiveNav('download')}>
            <Download className="h-4 w-4" />
            Install Full Windows Desktop App
          </Button>
        }
      />
    );
  }

  if (!activePlayer) {
    return (
      <EmptyState
        title="No Active Player Profile"
        description="Create or select a player profile to generate reports and manage local backups."
      />
    );
  }

  const domainScores = computeDomainSummaries(assessmentSessions);
  const latestSnap =
    progressSnapshots.length > 0 ? progressSnapshots[progressSnapshots.length - 1] : null;

  const handleExportPdf = async () => {
    try {
      setErrorMsg(null);
      const base64 = buildPdfReportBase64({
        player: activePlayer,
        deviceProfile: latestDevice,
        domainScores,
        integratedScore: latestSnap?.integratedScore ?? null,
        integratedProvisional: latestSnap?.integratedProvisional ?? true,
        latestSessions: assessmentSessions.slice(0, 10),
        diagnosticReport: latestDiagnostic,
        trainingPlan: activeTrainingPlan,
      });
      const res = await getGplApi().saveFileWithDialog({
        defaultFilename: `GPL-Report-${activePlayer.name.replace(/\s+/g, '_')}.pdf`,
        filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
        contentBase64: base64,
      });
      if (res.saved) {
        setStatusMsg(`PDF report exported to ${res.filePath}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExportJson = async () => {
    try {
      setErrorMsg(null);
      const bundle = await exportPlayerBundle(activePlayer.id);
      const jsonText = JSON.stringify(bundle, null, 2);
      const bytes = new TextEncoder().encode(jsonText);
      let bin = '';
      bytes.forEach((b) => {
        bin += String.fromCharCode(b);
      });
      const base64 = btoa(bin);

      const res = await getGplApi().saveFileWithDialog({
        defaultFilename: `GPL-Profile-${activePlayer.name.replace(/\s+/g, '_')}.json`,
        filters: [{ name: 'JSON Bundle', extensions: ['json'] }],
        contentBase64: base64,
      });
      if (res.saved) {
        setStatusMsg(`Complete player JSON backup exported to ${res.filePath}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setErrorMsg(null);
      const text = await file.text();
      const parsedJson = JSON.parse(text);
      const validated = PlayerExportBundleSchema.parse(parsedJson);
      await importPlayerBundle(validated);
      setStatusMsg(`Imported player profile "${validated.player.name}" cleanly.`);
    } catch (err) {
      setErrorMsg(
        `Invalid import file: ${err instanceof Error ? err.message : 'Schema validation failed'}`
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleCreateBackup = async () => {
    try {
      setErrorMsg(null);
      const entry = await createBackup('manual');
      setStatusMsg(`SQLite backup created: ${entry.filename}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRestoreBackup = async (filename: string) => {
    try {
      setErrorMsg(null);
      await restoreBackup(filename);
      setStatusMsg(`Database restored from ${filename} (pre-restore safety backup saved).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Reports, Export & Local Backup"
        subtitle="Generate scientific PDF reports, export/import validated JSON player bundles, and manage SQLite backups offline."
        action={
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void handleExportPdf()}>
              <FileText className="h-4 w-4" />
              Export PDF Report
            </Button>
            <Button variant="secondary" onClick={() => void handleExportJson()}>
              <Download className="h-4 w-4" />
              Export JSON Bundle
            </Button>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#292F3B] bg-[#1D2330] px-4 py-2 text-sm font-medium text-[#F1F3F7] hover:bg-[#252D3D]">
              <Upload className="h-4 w-4" />
              <span>Import JSON</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleImportJson(e)}
                className="hidden"
              />
            </label>
          </div>
        }
      />

      {statusMsg && (
        <div className="rounded-lg border border-[#35C98B]/40 bg-[#35C98B]/10 p-3 text-xs text-[#35C98B]">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-[#F16B72]/40 bg-[#F16B72]/10 p-3 text-xs text-[#F16B72]">
          {errorMsg}
        </div>
      )}

      {/* Report Preview */}
      <Card>
        <h3 className="text-base font-semibold text-[#F1F3F7]">
          Assessment & Diagnostic Report Preview
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
          <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-4">
            <div className="font-semibold text-[#7AAEFF]">Player & Device Context</div>
            <div className="mt-2 space-y-1 text-[#9299A8]">
              <div>Player: {activePlayer.name}</div>
              <div>
                Genre / Game: {activePlayer.preferredGenre.toUpperCase()}{' '}
                {activePlayer.preferredGame ? `(${activePlayer.preferredGame})` : ''}
              </div>
              <div>
                Display:{' '}
                {latestDevice
                  ? `${latestDevice.display.detectedWidth}x${latestDevice.display.detectedHeight} @ ${latestDevice.display.userEnteredRefreshRateHz}Hz`
                  : 'Not calibrated'}
              </div>
              <div>
                Mouse DPI:{' '}
                {latestDevice ? `${latestDevice.mouse.userEnteredDpi} DPI` : 'Not specified'}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-4">
            <div className="font-semibold text-[#7AAEFF]">Domain Summary</div>
            <div className="mt-2 grid grid-cols-2 gap-1.5 text-[#9299A8]">
              {domainScores.map((d) => (
                <div key={d.domain} className="flex justify-between pr-2">
                  <span>{DOMAIN_LABELS[d.domain].split(' ')[0]}:</span>
                  <span className="tabular-nums text-[#F1F3F7]">
                    {d.score !== null ? `${d.score}/100` : '—'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-[#292F3B] bg-[#11141B] p-4 text-xs text-[#9299A8]">
          <strong className="text-[#F1F3F7]">Methodology & Limitations Notice: </strong>
          All timings use browser-monotonic <code>performance.now()</code> timestamps and reflect software event delivery rather than hardware sensor instrumentation. This software is not a clinical diagnostic product.
        </div>
      </Card>

      {/* SQLite Backups */}
      <Card>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-[#F1F3F7]">Local SQLite Backups</h3>
            <p className="text-xs text-[#9299A8]">
              Full database snapshots stored in your local userData backups folder. Restoring creates an automatic pre-restore backup first.
            </p>
          </div>
          <Button variant="secondary" onClick={() => void handleCreateBackup()}>
            <Archive className="h-4 w-4" />
            Create Snapshot Backup
          </Button>
        </div>

        {backups.length === 0 ? (
          <p className="text-xs text-[#9299A8]">No manual backups created yet.</p>
        ) : (
          <div className="space-y-2">
            {backups.map((b) => (
              <div
                key={b.filename}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#292F3B] bg-[#11141B] px-4 py-2.5 text-xs"
              >
                <div>
                  <div className="font-medium text-[#F1F3F7]">{b.filename}</div>
                  <div className="text-[#9299A8]">
                    {new Date(b.createdAt).toLocaleString()} • {(b.sizeBytes / 1024).toFixed(1)} KB
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone="neutral">SQLite</Badge>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleRestoreBackup(b.filename)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
