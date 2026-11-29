import React, { useState } from 'react';
import { Database, Lock, ShieldCheck } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { Button, Card, SectionHeader } from '../../components/ui';

export const SettingsPage: React.FC = () => {
  const { runtimeInfo, appSettings, updateAppSettings } = useApp();
  const [saved, setSaved] = useState(false);

  const [batchSize, setBatchSize] = useState(appSettings?.eventFlushBatchSize ?? 50);
  const [defaultMode, setDefaultMode] = useState<'windowed' | 'fullscreen'>(
    appSettings?.defaultAssessmentMode ?? 'windowed'
  );

  const handleSave = async () => {
    if (!appSettings) return;
    await updateAppSettings({
      ...appSettings,
      eventFlushBatchSize: batchSize,
      defaultAssessmentMode: defaultMode,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Application Settings & Local Privacy"
        subtitle="Inspect local database storage paths, event buffering behavior, and scientific/privacy guarantees."
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center gap-2 font-semibold text-[#F1F3F7]">
            <Database className="h-4 w-4 text-[#4D8DFF]" />
            <span>Local Storage Paths</span>
          </div>
          <div className="space-y-2.5 rounded-lg border border-[#292F3B] bg-[#11141B] p-4 text-xs">
            <div>
              <div className="text-[#9299A8]">Distribution Mode</div>
              <div className="mt-0.5 font-medium text-[#F1F3F7]">
                {runtimeInfo?.isPortable ? 'Windows Portable Executable' : 'Windows Desktop Installation'}
              </div>
            </div>
            <div>
              <div className="text-[#9299A8]">User Data Directory</div>
              <div className="mt-0.5 break-all font-mono text-[#7AAEFF]">
                {runtimeInfo?.userDataPath ?? '—'}
              </div>
            </div>
            <div>
              <div className="text-[#9299A8]">SQLite Database File</div>
              <div className="mt-0.5 break-all font-mono text-[#F1F3F7]">
                {runtimeInfo?.databasePath ?? '—'}
              </div>
            </div>
            <div>
              <div className="text-[#9299A8]">Backups Directory</div>
              <div className="mt-0.5 break-all font-mono text-[#F1F3F7]">
                {runtimeInfo?.backupsPath ?? '—'}
              </div>
            </div>
          </div>
        </Card>

        <Card>
          <div className="mb-3 flex items-center gap-2 font-semibold text-[#F1F3F7]">
            <ShieldCheck className="h-4 w-4 text-[#35C98B]" />
            <span>Runtime & Telemetry Configuration</span>
          </div>
          <div className="space-y-4 text-sm">
            <div>
              <label className="block text-xs text-[#9299A8]">
                Event Persistence Batch Size (events per flush)
              </label>
              <input
                type="number"
                min={10}
                max={500}
                value={batchSize}
                onChange={(e) => setBatchSize(Number(e.target.value) || 50)}
                className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm tabular-nums text-[#F1F3F7]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#9299A8]">Default Assessment Mode</label>
              <select
                value={defaultMode}
                onChange={(e) => setDefaultMode(e.target.value as 'windowed' | 'fullscreen')}
                className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm text-[#F1F3F7]"
              >
                <option value="windowed">Windowed</option>
                <option value="fullscreen">Fullscreen</option>
              </select>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-[#35C98B]">{saved ? 'Settings saved.' : ''}</span>
              <Button onClick={() => void handleSave()}>Save Application Settings</Button>
            </div>
          </div>
        </Card>
      </div>

      <Card>
        <div className="mb-2 flex items-center gap-2 font-semibold text-[#F1F3F7]">
          <Lock className="h-4 w-4 text-[#8B7CFF]" />
          <span>Offline Operation, Input Capture & Scientific Boundaries</span>
        </div>
        <ul className="list-disc space-y-1.5 pl-5 text-xs text-[#9299A8]">
          <li>
            <strong>100% Offline:</strong> No login, cloud account, external analytics, or network calls are performed.
          </li>
          <li>
            <strong>Window-Scoped Input Only:</strong> Mouse and keyboard events are captured exclusively inside the focused Gaming Performance Lab window during active calibration, assessment, or training tasks. No global keylogging exists.
          </li>
          <li>
            <strong>Non-Clinical Scope:</strong> Exercises evaluate gaming-relevant visuomotor, reaction, cognitive, and coordination performance. They do not diagnose ADHD, visual disorders, or neurological conditions.
          </li>
          <li>
            <strong>Portable Data Safety:</strong> Portable builds store your SQLite database in <code>userData</code> (or a custom <code>--data-dir=</code> path), never inside temporary extraction folders.
          </li>
        </ul>
      </Card>
    </div>
  );
};
