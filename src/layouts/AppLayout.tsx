import React from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Box,
  Crosshair,
  Download,
  Dumbbell,
  FileText,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  User,
} from 'lucide-react';
import { NavSection, useApp } from '../app/AppContext';
import { IS_WEB_DEMO } from '../services/gplClient';
import { Badge, Button } from '../components/ui';

const BASE_NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'assessment', label: 'Assessment', icon: Crosshair },
  { id: 'range3d', label: '3D Range', icon: Box },
  { id: 'training', label: 'Training', icon: Dumbbell },
  { id: 'performance', label: 'Performance', icon: BarChart3 },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'profile', label: 'Player Profile', icon: User },
  { id: 'help', label: 'Help & Guide', icon: BookOpen },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const NAV_ITEMS = IS_WEB_DEMO
  ? [
      ...BASE_NAV_ITEMS.slice(0, 8),
      { id: 'download' as NavSection, label: 'Install Desktop App', icon: Download },
      BASE_NAV_ITEMS[8],
    ]
  : BASE_NAV_ITEMS;

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    activeNav,
    setActiveNav,
    players,
    activePlayer,
    selectPlayer,
    latestDevice,
    runtimeInfo,
  } = useApp();

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0B0D12] text-[#F1F3F7]">
      <aside className="flex w-64 shrink-0 flex-col border-r border-[#292F3B] bg-[#11141B]">
        <div className="flex items-center gap-3 border-b border-[#292F3B] px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#4D8DFF]/30 bg-gradient-to-br from-[#4D8DFF]/25 to-[#8B7CFF]/15 text-[#7AAEFF] shadow-[0_0_16px_rgba(77,141,255,0.22)]">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-[#F1F3F7]">
              Gaming Performance Lab
            </div>
            <div className="text-[11px] text-[#7AAEFF]">Esports Telemetry &amp; Training</div>
          </div>
        </div>

        {/* Active Player Switcher */}
        <div className="border-b border-[#292F3B] px-4 py-3">
          <label className="block text-[11px] font-medium uppercase tracking-wider text-[#9299A8]">
            Active Player
          </label>
          {players.length > 0 ? (
            <select
              aria-label="Active Player"
              value={activePlayer?.id ?? ''}
              onChange={(e) => void selectPlayer(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#292F3B] bg-[#171B24] px-2.5 py-1.5 text-sm text-[#F1F3F7] focus:border-[#4D8DFF] focus:outline-none"
            >
              {players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.preferredGenre.toUpperCase()})
                </option>
              ))}
            </select>
          ) : (
            <div className="mt-1.5 text-xs text-[#E7AC50]">No profile selected</div>
          )}

          <div className="mt-2 flex items-center justify-between text-[11px]">
            <span className="text-[#9299A8]">Calibration</span>
            {latestDevice?.calibration.cursorAlignmentVerified ? (
              <Badge tone="green">Verified</Badge>
            ) : (
              <button
                onClick={() => setActiveNav('profile')}
                className="text-[#E7AC50] hover:underline"
              >
                Needs Check
              </button>
            )}
          </div>
        </div>

        {/* Main Navigation */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveNav(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all ${
                  active
                    ? 'bg-gradient-to-r from-[#4D8DFF]/20 to-[#4D8DFF]/5 text-[#7AAEFF] border border-[#4D8DFF]/35 shadow-[inset_3px_0_0_#4D8DFF]'
                    : 'text-[#9299A8] hover:bg-[#171B24] hover:text-[#F1F3F7] border border-transparent'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Local-first status footer */}
        <div className="border-t border-[#292F3B] px-4 py-3 text-[11px] text-[#9299A8]">
          <div className="flex items-center gap-1.5 text-[#35C98B]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{IS_WEB_DEMO ? 'Web Demo (Browser)' : 'Offline Local SQLite'}</span>
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span>v{runtimeInfo?.appVersion ?? '1.0.0'}</span>
            <span>
              {IS_WEB_DEMO
                ? 'Limited Demo'
                : runtimeInfo?.isPortable
                ? 'Portable Mode'
                : 'Desktop Mode'}
            </span>
          </div>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto bg-[radial-gradient(ellipse_at_top,_rgba(77,141,255,0.06),_transparent_55%)] bg-[#0B0D12] p-6">
        {IS_WEB_DEMO && activeNav !== 'download' && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#4D8DFF]/40 bg-[#4D8DFF]/10 px-4 py-3 text-xs">
            <div>
              <span className="font-semibold text-[#7AAEFF]">INTERACTIVE WEB DEMO: </span>
              <span className="text-[#F1F3F7]">
                Includes 6 live 2D tasks + full 3D Range preview. Install the Windows Desktop App to unlock all 38 scientific 2D assessments + 6 3D Range modes (44 total), SQLite persistence, adaptive training, and PDF/JSON exports.
              </span>
            </div>
            <Button size="sm" onClick={() => setActiveNav('download')}>
              <Download className="h-3.5 w-3.5" />
              Install Full Desktop App
            </Button>
          </div>
        )}
        {children}
      </main>
    </div>
  );
};
