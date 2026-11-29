import React, { useState } from 'react';
import { Download, Flame, Lock, Play, SlidersHorizontal, Trophy } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { IS_WEB_DEMO } from '../../services/gplClient';
import { AssessmentDomain } from '../../types/models';
import {
  EXERCISE_MAP,
  EXERCISE_REGISTRY,
  getExercisesByDomain,
} from '../../core/assessment-engine/exerciseRegistry';
import { ALL_DOMAINS, DOMAIN_LABELS, scoreSessionMetrics } from '../../core/analytics-engine/scoringEngine';
import { Badge, Button, Card, SectionHeader, TestInfoTooltip } from '../../components/ui';

const WEB_DEMO_ALLOWED_IDS = new Set([
  'mouse_basic_acquisition',
  'mouse_flicking',
  'mouse_tracking',
  'mouse_clicking',
  'visual_search',
  'reaction_simple',
  'reaction_go_nogo',
  'decision_target_priority',
  'coordination_fps_integrated',
]);

export const AssessmentHubPage: React.FC = () => {
  const { activePlayer, assessmentSessions, startRunner, setActiveNav } = useApp();
  const [selectedDomain, setSelectedDomain] = useState<AssessmentDomain | 'all'>('all');
  const [configuringId, setConfiguringId] = useState<string | null>(null);
  const [customTrials, setCustomTrials] = useState<number>(16);
  const [customDifficulty, setCustomDifficulty] = useState<number>(4);

  const visibleExercises =
    selectedDomain === 'all' ? EXERCISE_REGISTRY : getExercisesByDomain(selectedDomain);

  const openConfigure = (id: string) => {
    const def = EXERCISE_MAP[id];
    if (!def) return;
    setConfiguringId(id);
    setCustomTrials(def.defaultConfig.trialCount);
    setCustomDifficulty(def.defaultConfig.difficultyLevel);
  };

  const launchExercise = (id: string, useCustom = false) => {
    const def = EXERCISE_MAP[id];
    if (!def) return;
    const base = def.defaultConfig;
    startRunner({
      mode: 'assessment',
      exerciseId: id,
      config: {
        ...base,
        trialCount: useCustom ? customTrials : base.trialCount,
        difficultyLevel: useCustom ? customDifficulty : base.difficultyLevel,
        seed: Date.now() % 1000000,
      },
    });
    setConfiguringId(null);
  };

  const launchGauntlet = () => {
    const queue = [
      'mouse_flicking',
      'mouse_tracking',
      'keyboard_directional',
      'coordination_fps_integrated',
    ];
    const first = EXERCISE_MAP[queue[0]];
    if (!first) return;
    startRunner({
      mode: 'assessment',
      exerciseId: first.id,
      config: { ...first.defaultConfig, seed: Date.now() % 1000000 },
      gauntletQueue: queue,
      gauntletIndex: 0,
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Performance Assessment Lab"
        subtitle="Select an isolated domain task, integrated mouse-keyboard coordination test, or launch the 4-stage FPS Combat Gauntlet."
        action={
          <div className="flex flex-wrap gap-2">
            {IS_WEB_DEMO ? (
              <Button variant="secondary" onClick={() => setActiveNav('download')}>
                <Download className="h-4 w-4 text-[#7AAEFF]" />
                Unlock All {EXERCISE_REGISTRY.length} Tasks (Desktop App)
              </Button>
            ) : (
              <Button
                variant="secondary"
                onClick={launchGauntlet}
                disabled={!activePlayer}
              >
                <Flame className="h-4 w-4 text-[#E7AC50]" />
                FPS Combat Gauntlet (4 Stages)
              </Button>
            )}
            <Button
              onClick={() => launchExercise('coordination_fps_integrated')}
              disabled={!activePlayer}
            >
              <Play className="h-4 w-4" />
              Run Integrated FPS Benchmark
            </Button>
          </div>
        }
      />

      {/* Domain Filter Pills */}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={selectedDomain === 'all' ? 'primary' : 'secondary'}
          onClick={() => setSelectedDomain('all')}
        >
          All Domains ({EXERCISE_REGISTRY.length})
        </Button>
        {ALL_DOMAINS.map((dom) => {
          const allInDom = getExercisesByDomain(dom);
          const demoPlayable = IS_WEB_DEMO
            ? allInDom.filter((e) => WEB_DEMO_ALLOWED_IDS.has(e.id)).length
            : allInDom.length;
          return (
            <Button
              key={dom}
              size="sm"
              variant={selectedDomain === dom ? 'primary' : 'secondary'}
              onClick={() => setSelectedDomain(dom)}
            >
              {DOMAIN_LABELS[dom]} (
              {IS_WEB_DEMO ? `${demoPlayable}/${allInDom.length} Demo` : allInDom.length})
            </Button>
          );
        })}
      </div>

      {/* Exercise Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visibleExercises.map((ex) => {
          const pastRuns = assessmentSessions.filter(
            (s) => s.assessmentType === ex.id && s.status === 'completed'
          );
          const scores = pastRuns
            .map((r) => scoreSessionMetrics(r))
            .filter((v): v is number => v !== null);
          const latestScore = scores.length > 0 ? scores[0] : null;
          const personalBest = scores.length > 0 ? Math.max(...scores) : null;
          const masteryTier =
            personalBest === null
              ? null
              : personalBest >= 90
                ? 'Apex'
                : personalBest >= 80
                  ? 'Platinum'
                  : personalBest >= 68
                    ? 'Gold'
                    : personalBest >= 55
                      ? 'Silver'
                      : 'Bronze';
          const isConfiguring = configuringId === ex.id;
          const isDemoLocked = IS_WEB_DEMO && !WEB_DEMO_ALLOWED_IDS.has(ex.id);

          return (
            <Card key={ex.id} className="flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Badge
                    tone={
                      ex.variant === 'alternate'
                        ? 'purple'
                        : ex.variant === 'transfer'
                          ? 'amber'
                          : 'blue'
                    }
                  >
                    {ex.variant === 'standard'
                      ? DOMAIN_LABELS[ex.domain]
                      : ex.variant.toUpperCase()}
                  </Badge>
                  <div className="flex items-center gap-1.5">
                    {masteryTier && (
                      <span title="Personal Best Tiers: Apex >=90 • Platinum 80–89 • Gold 68–79 • Silver 55–67 • Bronze <55">
                        <Badge tone={personalBest! >= 80 ? 'green' : 'amber'}>
                          <Trophy className="mr-1 h-3 w-3" />
                          {masteryTier} PB {personalBest}
                        </Badge>
                      </span>
                    )}
                    {latestScore !== null && latestScore !== personalBest && (
                      <Badge tone="neutral">Last: {latestScore}</Badge>
                    )}
                    <TestInfoTooltip
                      title={ex.name}
                      about={ex.shortDescription}
                      checks={`${ex.purpose} (${ex.scientificConstruct})`}
                      howToDo={ex.instructions}
                    />
                  </div>
                </div>

                <h3 className="mt-3 text-base font-semibold text-[#F1F3F7]">{ex.name}</h3>
                <p className="mt-1 text-xs text-[#9299A8]">{ex.shortDescription}</p>
                <p className="mt-2 text-[11px] text-[#7AAEFF]">
                  Construct: {ex.scientificConstruct}
                </p>
                {IS_WEB_DEMO && (
                  <p className="mt-2 rounded border border-[#292F3B] bg-[#11141B] px-2.5 py-1.5 text-[11px] text-[#E7AC50]">
                    {isDemoLocked
                      ? 'Better tested in Desktop App: avoids browser shortcuts, tab throttling, and stores full SQLite raw trajectories.'
                      : 'Web Demo Preview: For sub-frame consistency & SQLite baselines without browser overhead, run in the Desktop App.'}
                  </p>
                )}
              </div>

              {isConfiguring ? (
                <div className="mt-4 space-y-2.5 rounded-lg border border-[#292F3B] bg-[#11141B] p-3 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[#9299A8]">Trials</label>
                      <input
                        type="number"
                        min={6}
                        max={60}
                        value={customTrials}
                        onChange={(e) => setCustomTrials(Number(e.target.value) || 12)}
                        className="mt-1 w-full rounded border border-[#292F3B] bg-[#171B24] px-2 py-1 text-[#F1F3F7]"
                      />
                    </div>
                    <div>
                      <label className="text-[#9299A8]">Difficulty (1-10)</label>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={customDifficulty}
                        onChange={(e) => setCustomDifficulty(Number(e.target.value) || 4)}
                        className="mt-1 w-full rounded border border-[#292F3B] bg-[#171B24] px-2 py-1 text-[#F1F3F7]"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="ghost" onClick={() => setConfiguringId(null)}>
                      Cancel
                    </Button>
                    <Button size="sm" onClick={() => launchExercise(ex.id, true)}>
                      Launch Custom
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-4 flex items-center justify-between border-t border-[#292F3B] pt-3">
                  <span className="text-xs text-[#9299A8] tabular-nums">
                    {isDemoLocked ? 'Desktop Exclusive' : `${pastRuns.length} completed run(s)`}
                  </span>
                  {isDemoLocked ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setActiveNav('download')}
                    >
                      <Lock className="h-3.5 w-3.5 text-[#7AAEFF]" />
                      Install Desktop App
                    </Button>
                  ) : (
                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openConfigure(ex.id)}
                        title="Configure parameters"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => launchExercise(ex.id, false)}
                        disabled={!activePlayer}
                      >
                        <Play className="h-3.5 w-3.5" />
                        Start
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
};
