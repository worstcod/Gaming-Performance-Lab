import React, { useEffect, useState } from 'react';
import { Crosshair, Plus, Trash2, UserCheck } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { Badge, Button, Card, SectionHeader } from '../../components/ui';
import { ExperienceLevel, GamingGenre, PlayerSettings, PlayFrequency } from '../../types/models';
import { CalibrationPanel } from './CalibrationPanel';

export const PlayerProfilePage: React.FC = () => {
  const {
    players,
    activePlayer,
    selectPlayer,
    createPlayer,
    updatePlayer,
    deletePlayer,
    assessmentSessions,
    trainingSessions,
  } = useApp();

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [genre, setGenre] = useState<GamingGenre>('fps');
  const [game, setGame] = useState('');
  const [exp, setExp] = useState<ExperienceLevel>('competitive');
  const [freq, setFreq] = useState<PlayFrequency>('5_to_15h');

  const [editName, setEditName] = useState(activePlayer?.name ?? '');
  const [editGame, setEditGame] = useState(activePlayer?.preferredGame ?? '');
  const [editGenre, setEditGenre] = useState<GamingGenre>(activePlayer?.preferredGenre ?? 'fps');
  const [editExp, setEditExp] = useState<ExperienceLevel>(
    activePlayer?.experienceLevel ?? 'competitive'
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!activePlayer) return;
    setEditName(activePlayer.name);
    setEditGame(activePlayer.preferredGame);
    setEditGenre(activePlayer.preferredGenre);
    setEditExp(activePlayer.experienceLevel);
    setSavedNotice(null);
    setConfirmDeleteId(null);
  }, [activePlayer]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await createPlayer({
      name: name.trim(),
      preferredGenre: genre,
      preferredGame: game.trim(),
      experienceLevel: exp,
      playFrequency: freq,
    });
    setName('');
    setGame('');
    setCreating(false);
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlayer || !editName.trim()) return;
    await updatePlayer({
      id: activePlayer.id,
      name: editName.trim(),
      preferredGenre: editGenre,
      preferredGame: editGame.trim(),
      experienceLevel: editExp,
    });
    setSavedNotice('Player profile updated.');
    setTimeout(() => setSavedNotice(null), 2500);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Player Profiles & Device Calibration"
        subtitle="Manage isolated local player profiles, gaming preferences, and hardware calibration settings."
        action={
          <Button onClick={() => setCreating((c) => !c)}>
            <Plus className="h-4 w-4" />
            New Local Profile
          </Button>
        }
      />

      {creating && (
        <Card elevated>
          <h3 className="text-base font-semibold text-[#F1F3F7]">Create Local Player Profile</h3>
          <form onSubmit={(e) => void handleCreate(e)} className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs text-[#9299A8]">Display Name *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Alex_FPS"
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
                <option value="general">General / Multi-Genre</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#9299A8]">Preferred Game (optional)</label>
              <input
                value={game}
                onChange={(e) => setGame(e.target.value)}
                placeholder="e.g., Valorant, CS2, Apex Legends"
                className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm text-[#F1F3F7]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#9299A8]">Experience Level</label>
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
            <div>
              <label className="block text-xs text-[#9299A8]">Weekly Play Frequency</label>
              <select
                value={freq}
                onChange={(e) => setFreq(e.target.value as PlayFrequency)}
                className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm text-[#F1F3F7]"
              >
                <option value="under_5h">Under 5 hrs / week</option>
                <option value="5_to_15h">5 – 15 hrs / week</option>
                <option value="15_to_30h">15 – 30 hrs / week</option>
                <option value="over_30h">30+ hrs / week</option>
              </select>
            </div>
            <div className="flex items-end gap-2">
              <Button type="submit">Create Profile</Button>
              <Button type="button" variant="ghost" onClick={() => setCreating(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Profile List & Active Profile Editor */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card>
          <h3 className="text-base font-semibold text-[#F1F3F7]">Local Profiles ({players.length})</h3>
          <div className="mt-3 space-y-2.5">
            {players.map((p) => {
              const isCurrent = activePlayer?.id === p.id;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between rounded-lg border p-3 ${
                    isCurrent
                      ? 'border-[#4D8DFF]/50 bg-[#4D8DFF]/10'
                      : 'border-[#292F3B] bg-[#11141B]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2 font-medium text-[#F1F3F7]">
                      <span>{p.name}</span>
                      {isCurrent && <Badge tone="blue">Active</Badge>}
                    </div>
                    <div className="text-xs text-[#9299A8]">
                      {p.preferredGenre.toUpperCase()} {p.preferredGame ? `• ${p.preferredGame}` : ''} •{' '}
                      {p.experienceLevel}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {!isCurrent && (
                      <Button size="sm" variant="secondary" onClick={() => void selectPlayer(p.id)}>
                        <UserCheck className="h-3.5 w-3.5" />
                        Switch
                      </Button>
                    )}
                    {confirmDeleteId === p.id ? (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          void deletePlayer(p.id);
                          setConfirmDeleteId(null);
                        }}
                      >
                        Confirm
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmDeleteId(p.id)}
                        title="Delete profile and all local data"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-[#F16B72]" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        {activePlayer && (
          <Card className="lg:col-span-2">
            <h3 className="text-base font-semibold text-[#F1F3F7]">
              Edit Active Profile: {activePlayer.name}
            </h3>
            <p className="mt-1 text-xs text-[#9299A8]">
              {assessmentSessions.length} assessment session(s) and {trainingSessions.length} training
              session(s) stored strictly under this profile.
            </p>
            <form onSubmit={(e) => void handleUpdate(e)} className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="block text-xs text-[#9299A8]">Display Name</label>
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm text-[#F1F3F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#9299A8]">Preferred Game</label>
                <input
                  value={editGame}
                  onChange={(e) => setEditGame(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm text-[#F1F3F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#9299A8]">Genre</label>
                <select
                  value={editGenre}
                  onChange={(e) => setEditGenre(e.target.value as GamingGenre)}
                  className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm text-[#F1F3F7]"
                >
                  <option value="fps">FPS</option>
                  <option value="moba">MOBA</option>
                  <option value="rts">RTS</option>
                  <option value="fighting">Fighting</option>
                  <option value="general">General</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#9299A8]">Experience</label>
                <select
                  value={editExp}
                  onChange={(e) => setEditExp(e.target.value as ExperienceLevel)}
                  className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm text-[#F1F3F7]"
                >
                  <option value="beginner">Beginner</option>
                  <option value="casual">Casual</option>
                  <option value="competitive">Competitive</option>
                  <option value="semi_pro">Semi-Pro</option>
                  <option value="pro">Pro</option>
                </select>
              </div>
              <div className="flex items-center justify-between md:col-span-2">
                <span className="text-xs text-[#35C98B]">{savedNotice}</span>
                <Button type="submit">Save Profile Changes</Button>
              </div>
            </form>
          </Card>
        )}
      </div>

      {/* Crosshair & Arena Preferences */}
      {activePlayer && (
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Crosshair className="h-4 w-4 text-[#35C98B]" />
              <h3 className="text-base font-semibold text-[#F1F3F7]">
                FPS Crosshair, Target Theme & Tactile Audio
              </h3>
            </div>
            <Badge tone="green">Live in Aim & Combat Arenas</Badge>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-5 items-end">
            <div>
              <label className="block text-xs text-[#9299A8]">Crosshair Style</label>
              <select
                value={activePlayer.settings.crosshairStyle}
                onChange={(e) =>
                  void updatePlayer({
                    id: activePlayer.id,
                    settings: {
                      ...activePlayer.settings,
                      crosshairStyle: e.target.value as PlayerSettings['crosshairStyle'],
                    },
                  })
                }
                className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm text-[#F1F3F7]"
              >
                <option value="cross_dot">Cross + Center Dot</option>
                <option value="cross">Classic Cross</option>
                <option value="dot">Precision Dot</option>
                <option value="circle">Hollow Circle</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#9299A8]">Crosshair Color</label>
              <select
                value={activePlayer.settings.crosshairColor}
                onChange={(e) =>
                  void updatePlayer({
                    id: activePlayer.id,
                    settings: {
                      ...activePlayer.settings,
                      crosshairColor: e.target.value,
                    },
                  })
                }
                className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm text-[#F1F3F7]"
              >
                <option value="#35C98B">Emerald Green</option>
                <option value="#4D8DFF">Cyan Blue</option>
                <option value="#E7AC50">Tactical Amber</option>
                <option value="#F1F3F7">Pure White</option>
                <option value="#F16B72">Coral Red</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#9299A8]">
                Crosshair Size ({activePlayer.settings.crosshairSize}px)
              </label>
              <input
                type="range"
                min={6}
                max={28}
                value={activePlayer.settings.crosshairSize}
                onChange={(e) =>
                  void updatePlayer({
                    id: activePlayer.id,
                    settings: {
                      ...activePlayer.settings,
                      crosshairSize: Number(e.target.value),
                    },
                  })
                }
                className="mt-2 w-full accent-[#4D8DFF]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#9299A8]">Target Theme</label>
              <select
                value={activePlayer.settings.targetColorTheme}
                onChange={(e) =>
                  void updatePlayer({
                    id: activePlayer.id,
                    settings: {
                      ...activePlayer.settings,
                      targetColorTheme: e.target.value as PlayerSettings['targetColorTheme'],
                    },
                  })
                }
                className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm text-[#F1F3F7]"
              >
                <option value="cyan">Electric Cyan</option>
                <option value="amber">High-Contrast Amber</option>
                <option value="emerald">Emerald</option>
                <option value="coral">Coral Red</option>
              </select>
            </div>
            <label className="flex items-center gap-2 rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-xs text-[#F1F3F7] cursor-pointer">
              <input
                type="checkbox"
                checked={activePlayer.settings.audioEnabled}
                onChange={(e) =>
                  void updatePlayer({
                    id: activePlayer.id,
                    settings: {
                      ...activePlayer.settings,
                      audioEnabled: e.target.checked,
                    },
                  })
                }
              />
              <span>Tactile Hit Audio FX</span>
            </label>
          </div>
        </Card>
      )}

      {/* Hardware Calibration */}
      {activePlayer && <CalibrationPanel />}
    </div>
  );
};
