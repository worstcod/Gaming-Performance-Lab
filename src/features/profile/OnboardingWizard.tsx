import React, { useState } from 'react';
import { Activity, ArrowRight, ShieldCheck } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { Button, Card } from '../../components/ui';
import { ExperienceLevel, GamingGenre } from '../../types/models';
import { CalibrationPanel } from './CalibrationPanel';

export const OnboardingWizard: React.FC = () => {
  const { createPlayer, setShowOnboarding, setActiveNav } = useApp();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('');
  const [genre, setGenre] = useState<GamingGenre>('fps');
  const [game, setGame] = useState('');
  const [exp, setExp] = useState<ExperienceLevel>('competitive');
  const [creating, setCreating] = useState(false);

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      await createPlayer({
        name: name.trim(),
        preferredGenre: genre,
        preferredGame: game.trim(),
        experienceLevel: exp,
        playFrequency: '5_to_15h',
      });
      setStep(2);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0B0D12] p-6">
      <div className="w-full max-w-4xl space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#4D8DFF]/15 text-[#4D8DFF]">
              <Activity className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-[#F1F3F7]">
                Welcome to Gaming Performance Lab
              </h1>
              <p className="text-xs text-[#9299A8]">
                Local-first, offline scientific performance assessment, diagnostics & training
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-[#35C98B]">
            <ShieldCheck className="h-4 w-4" />
            <span>100% Local SQLite Storage</span>
          </div>
        </div>

        {step === 1 && (
          <Card elevated>
            <h2 className="text-lg font-semibold text-[#F1F3F7]">
              Step 1: Create Your Local Player Profile
            </h2>
            <p className="mt-1 text-sm text-[#9299A8]">
              No online account is required. All baselines, events, and plans stay isolated on your machine.
            </p>
            <form onSubmit={(e) => void handleCreateProfile(e)} className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="block text-xs text-[#9299A8]">Display Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter player name"
                  className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm text-[#F1F3F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#9299A8]">Preferred Genre</label>
                <select
                  value={genre}
                  onChange={(e) => setGenre(e.target.value as GamingGenre)}
                  className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm text-[#F1F3F7]"
                >
                  <option value="fps">FPS (First-Person Shooter)</option>
                  <option value="moba">MOBA</option>
                  <option value="rts">RTS</option>
                  <option value="fighting">Fighting</option>
                  <option value="general">General</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#9299A8]">Preferred Game (optional)</label>
                <input
                  value={game}
                  onChange={(e) => setGame(e.target.value)}
                  placeholder="e.g., CS2, Valorant, Apex Legends"
                  className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm text-[#F1F3F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#9299A8]">Experience Level (optional)</label>
                <select
                  value={exp}
                  onChange={(e) => setExp(e.target.value as ExperienceLevel)}
                  className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm text-[#F1F3F7]"
                >
                  <option value="beginner">Beginner</option>
                  <option value="casual">Casual</option>
                  <option value="competitive">Competitive</option>
                  <option value="semi_pro">Semi-Pro</option>
                  <option value="pro">Pro</option>
                </select>
              </div>
              <div className="flex justify-end md:col-span-2">
                <Button type="submit" disabled={creating || !name.trim()}>
                  {creating ? 'Creating...' : 'Continue to Calibration'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </form>
          </Card>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <Card elevated>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-[#F1F3F7]">
                    Step 2: Optional Device & Calibration Check
                  </h2>
                  <p className="text-xs text-[#9299A8]">
                    Hardware settings are stored with each assessment. You can skip and configure anytime under Player Profile.
                  </p>
                </div>
                <Button variant="ghost" onClick={() => setStep(3)}>
                  Skip Calibration for Now
                </Button>
              </div>
            </Card>
            <CalibrationPanel onSaved={() => setStep(3)} />
          </div>
        )}

        {step === 3 && (
          <Card elevated>
            <h2 className="text-lg font-semibold text-[#F1F3F7]">
              Step 3: How Gaming Performance Lab Works
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3 text-sm">
              <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-4">
                <div className="font-semibold text-[#4D8DFF]">1. Assess & Isolate</div>
                <p className="mt-1 text-xs text-[#9299A8]">
                  Measure visual perception, reaction speed, mouse control, keyboard execution, decision-making, and combined dual-task coordination separately.
                </p>
              </div>
              <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-4">
                <div className="font-semibold text-[#8B7CFF]">2. Diagnose Honestly</div>
                <p className="mt-1 text-xs text-[#9299A8]">
                  Rule-based diagnostics separate directly observed measurements from interpretations, confidence levels, and alternative explanations.
                </p>
              </div>
              <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-4">
                <div className="font-semibold text-[#35C98B]">3. Train & Verify Transfer</div>
                <p className="mt-1 text-xs text-[#9299A8]">
                  Adaptive exercises target specific bottlenecks, while alternate-form reassessments test whether gains transfer beyond practiced drills.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-3">
              <Button
                variant="secondary"
                onClick={() => {
                  setShowOnboarding(false);
                  setActiveNav('assessment');
                }}
              >
                Go Straight to Assessments
              </Button>
              <Button
                onClick={() => {
                  setShowOnboarding(false);
                  setActiveNav('overview');
                }}
              >
                Enter Dashboard
              </Button>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
};
