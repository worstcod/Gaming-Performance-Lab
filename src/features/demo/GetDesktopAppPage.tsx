import React from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  HardDrive,
  Lock,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { EXERCISE_REGISTRY } from '../../core/assessment-engine/exerciseRegistry';
import { Badge, Card, SectionHeader } from '../../components/ui';

const REPO_URL = 'https://github.com/worstcod/Gaming-Performance-Lab';
const RELEASES_URL = 'https://github.com/worstcod/Gaming-Performance-Lab/releases';

export const GetDesktopAppPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <SectionHeader
        title="Install Gaming Performance Lab (Full Windows Desktop App)"
        subtitle={`You are currently exploring the static GitHub Pages Web Demo. Install the offline Windows Desktop App to unlock all ${EXERCISE_REGISTRY.length} scientific 2D tasks + 6 3D Range modes (${EXERCISE_REGISTRY.length + 6} total), SQLite persistence, adaptive training, and PDF/JSON exports.`}
        action={
          <div className="flex flex-wrap gap-2">
            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#7AAEFF]/30 bg-gradient-to-b from-[#5896FF] to-[#3A7AEF] px-4 py-2 text-sm font-medium text-white shadow-[0_2px_12px_rgba(77,141,255,0.28)] transition-colors hover:from-[#68A2FF] hover:to-[#4785F5]"
            >
              <Download className="h-4 w-4" />
              Download Windows Installer / Portable
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#313A4C] bg-[#1D2330] px-4 py-2 text-sm font-medium text-[#F1F3F7] transition-colors hover:bg-[#262F42]"
            >
              View Source on GitHub
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-semibold text-[#F1F3F7]">
              Included in This Live Web Demo
            </h3>
            <Badge tone="blue">Browser Preview</Badge>
          </div>
          <ul className="space-y-2 text-xs text-[#9299A8]">
            {[
              '9 curated 2D interactive assessments (Basic Acquisition, Multi-Angle Flicking, Dynamic Tracking, Timed Click Control, Conjunction Visual Search, Simple RT, Go/No-Go, Multi-Target Threat Prioritization, Integrated FPS Combat)',
              'Dedicated 3D FPS Range with all 6 modes, Pointer Lock, yaw-calibrated Unlocked Fallback, cm/360° calculator, and instant mode switching',
              'Custom FPS Crosshair, target themes, tactile hit audio, Target Impact Dispersion Map, and Cursor Movement & Displacement Trajectory',
              'Temporary in-browser localStorage history + Overview & Performance previews',
              'Complete Help & Guide documentation with per-test measurements and metric formulas',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#35C98B]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card elevated>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-semibold text-[#F1F3F7]">
              Unlocked in the Windows Desktop App
            </h3>
            <Badge tone="green">Full Offline Edition</Badge>
          </div>
          <ul className="space-y-2 text-xs text-[#F1F3F7]">
            {[
              `All ${EXERCISE_REGISTRY.length} scientific 2D assessments + 6 3D Range modes across all 8 domains (Keyboard chords & counter-strafing, MOBA Kiting, RTS Macro, Visual Search, Peripheral, Motion, Flanker, Task Switching, Working Memory, Dual-Task Cost, Decision Priority, Multi-Block Endurance)`,
              '4-Stage FPS Combat Gauntlet & Multi-Profile Isolation',
              'Local SQLite database with atomic persistence & zero browser storage limits',
              'Personalized Training Plans & Multi-Session Adaptive Difficulty Engine',
              'Alternate-Form & Unfamiliar Transfer Reassessment + Retention Tracking',
              'Printable PDF Reports, Validated JSON Export/Import & SQLite Snapshot Backups',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#7AAEFF]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <Card>
          <div className="flex items-center gap-2 font-semibold text-[#F1F3F7]">
            <HardDrive className="h-4 w-4 text-[#4D8DFF]" />
            <span>1. Windows Installer or Portable</span>
          </div>
          <p className="mt-2 text-xs text-[#9299A8]">
            Choose the NSIS Setup Wizard (<code>setup-x64.exe</code>) for desktop shortcuts and uninstaller, or the single-file Portable build (<code>portable-x64.exe</code>) requiring zero installation.
          </p>
        </Card>

        <Card>
          <div className="flex items-center gap-2 font-semibold text-[#F1F3F7]">
            <ShieldCheck className="h-4 w-4 text-[#35C98B]" />
            <span>2. 100% Offline & Private</span>
          </div>
          <p className="mt-2 text-xs text-[#9299A8]">
            Runs completely offline after installation with strict Electron sandboxing, no telemetry, no account login, and window-scoped input capture only.
          </p>
        </Card>

        <Card>
          <div className="flex items-center gap-2 font-semibold text-[#F1F3F7]">
            <Terminal className="h-4 w-4 text-[#8B7CFF]" />
            <span>3. Or Build From Source</span>
          </div>
          <pre className="mt-2 overflow-x-auto rounded border border-[#292F3B] bg-[#11141B] p-2.5 text-[11px] text-[#7AAEFF]">
{`git clone ${REPO_URL}.git
npm install
npm run package:win`}
          </pre>
        </Card>
      </div>

      <Card>
        <h3 className="text-base font-semibold text-[#F1F3F7]">
          Why Specific Tests Are Better in the Windows Desktop App
        </h3>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 text-xs text-[#9299A8]">
          <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3">
            <div className="font-semibold text-[#F1F3F7]">Reaction, Precision & 3D Pointer Lock</div>
            <p className="mt-1">
              Web browsers run background extensions, tab throttling, and Pointer-Lock UI overlays. The desktop app runs in a dedicated, extension-free sandboxed window for cleaner frame and input consistency.
            </p>
          </div>
          <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3">
            <div className="font-semibold text-[#F1F3F7]">Keyboard Chords & Dual-Task Coordination</div>
            <p className="mt-1">
              Browsers hijack combinations like <code>Ctrl+W</code>, <code>Ctrl+Shift+W</code>, or <code>Alt</code> shortcuts. The desktop app isolates focus for reliable multi-key FPS chords and dual-task cost timing.
            </p>
          </div>
          <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3">
            <div className="font-semibold text-[#F1F3F7]">Display & Area Calibration</div>
            <p className="mt-1">
              Browser zoom (<code>Ctrl +/-</code>) and toolbar chrome distort pixel geometry. The desktop app locks consistent viewport sizing and attaches calibration records directly to each SQLite session.
            </p>
          </div>
          <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3">
            <div className="font-semibold text-[#F1F3F7]">Endurance, Full Trajectories & Retention</div>
            <p className="mt-1">
              Browser <code>localStorage</code> is tiny and temporary. Local SQLite stores complete raw mouse paths, multi-block endurance runs, and multi-week retention/transfer tracking offline.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
};
