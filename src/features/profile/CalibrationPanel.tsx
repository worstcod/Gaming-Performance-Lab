import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Keyboard, Monitor, Mouse } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { IS_WEB_DEMO } from '../../services/gplClient';
import { Badge, Button, Card } from '../../components/ui';
import {
  CalibrationCheckResult,
  DeviceProfile,
  KeyboardConfiguration,
  MouseConfiguration,
} from '../../types/models';

export const CalibrationPanel: React.FC<{ onSaved?: () => void }> = ({ onSaved }) => {
  const { activePlayer, latestDevice, saveDeviceProfile } = useApp();

  const [refreshRateHz, setRefreshRateHz] = useState<number>(
    latestDevice?.display.userEnteredRefreshRateHz ?? 144
  );
  const [displayMode, setDisplayMode] = useState<'windowed' | 'fullscreen'>(
    latestDevice?.display.displayMode ?? 'windowed'
  );

  const [mouse, setMouse] = useState<MouseConfiguration>(
    latestDevice?.mouse ?? {
      profileName: 'Primary Mouse',
      model: '',
      userEnteredDpi: 800,
      inGameSensitivity: 1.0,
      osPointerSpeedNote: '6/11 Windows Default (Enhance pointer precision OFF)',
      userEnteredPollingRateHz: 1000,
    }
  );

  const [keyboard, setKeyboard] = useState<KeyboardConfiguration>(
    latestDevice?.keyboard ?? {
      profileName: 'Primary Keyboard',
      layout: 'QWERTY (US)',
      moveForwardKey: 'KeyW',
      moveBackwardKey: 'KeyS',
      moveLeftKey: 'KeyA',
      moveRightKey: 'KeyD',
      jumpKey: 'Space',
      crouchKey: 'ControlLeft',
      sprintOrWalkKey: 'ShiftLeft',
      primaryActionKey: 'KeyE',
      secondaryActionKey: 'KeyQ',
    }
  );

  const [calibration, setCalibration] = useState<CalibrationCheckResult>(
    latestDevice?.calibration ?? {
      cursorAlignmentVerified: false,
      usableAreaWidth: 0,
      usableAreaHeight: 0,
      estimatedFrameIntervalMs: 0,
      estimatedEffectiveHz: 0,
      keyRecognitionVerified: false,
      verifiedKeys: [],
      windowFocusVerified: typeof document !== 'undefined' ? document.hasFocus() : true,
    }
  );

  // Interactive calibration state
  const [activeCheck, setActiveCheck] = useState<'idle' | 'cursor' | 'keys'>('idle');
  const [cursorStep, setCursorStep] = useState(0);
  const [pressedKeys, setPressedKeys] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const arenaRef = useRef<HTMLDivElement | null>(null);

  const detectedScreen = {
    detectedWidth: typeof window !== 'undefined' ? window.screen.width : 1920,
    detectedHeight: typeof window !== 'undefined' ? window.screen.height : 1080,
    devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
    windowWidth: typeof window !== 'undefined' ? window.innerWidth : 1280,
    windowHeight: typeof window !== 'undefined' ? window.innerHeight : 800,
  };

  useEffect(() => {
    if (latestDevice) {
      setRefreshRateHz(latestDevice.display.userEnteredRefreshRateHz);
      setDisplayMode(latestDevice.display.displayMode);
      setMouse(latestDevice.mouse);
      setKeyboard(latestDevice.keyboard);
      setCalibration(latestDevice.calibration);
    }
  }, [latestDevice]);

  const runFrameCadenceCheck = () => {
    const intervals: number[] = [];
    let last = performance.now();
    let count = 0;
    const step = (now: number) => {
      intervals.push(now - last);
      last = now;
      count += 1;
      if (count < 45) {
        requestAnimationFrame(step);
      } else {
        const valid = intervals.slice(2);
        const avgMs = valid.reduce((a, b) => a + b, 0) / valid.length;
        const hz = avgMs > 0 ? Math.round(1000 / avgMs) : 60;
        setCalibration((prev) => ({
          ...prev,
          estimatedFrameIntervalMs: Math.round(avgMs * 100) / 100,
          estimatedEffectiveHz: hz,
          windowFocusVerified: document.hasFocus(),
        }));
      }
    };
    requestAnimationFrame(step);
  };

  useEffect(() => {
    if (activeCheck !== 'keys') return;
    const required = [
      keyboard.moveForwardKey,
      keyboard.moveLeftKey,
      keyboard.moveBackwardKey,
      keyboard.moveRightKey,
      keyboard.jumpKey,
    ];
    const onKeyDown = (e: KeyboardEvent) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
      setPressedKeys((prev) => {
        const next = prev.includes(e.code) ? prev : [...prev, e.code];
        const allFound = required.every((k) => next.includes(k));
        if (allFound) {
          setCalibration((c) => ({
            ...c,
            keyRecognitionVerified: true,
            verifiedKeys: next,
            windowFocusVerified: document.hasFocus(),
            calibratedAt: new Date().toISOString(),
          }));
          setActiveCheck('idle');
        }
        return next;
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeCheck, keyboard]);

  const cursorTargets = [
    { label: 'Top-Left', xPct: 12, yPct: 16 },
    { label: 'Top-Right', xPct: 88, yPct: 16 },
    { label: 'Bottom-Right', xPct: 88, yPct: 84 },
    { label: 'Bottom-Left', xPct: 12, yPct: 84 },
    { label: 'Center', xPct: 50, yPct: 50 },
  ];

  const handleCursorTargetClick = () => {
    if (cursorStep + 1 < cursorTargets.length) {
      setCursorStep((s) => s + 1);
    } else {
      setCalibration((prev) => ({
        ...prev,
        cursorAlignmentVerified: true,
        usableAreaWidth: Math.round(window.innerWidth || detectedScreen.windowWidth),
        usableAreaHeight: Math.round(window.innerHeight || detectedScreen.windowHeight),
        windowFocusVerified: document.hasFocus(),
        calibratedAt: new Date().toISOString(),
      }));
      setActiveCheck('idle');
      setCursorStep(0);
      runFrameCadenceCheck();
    }
  };

  const handleSave = async () => {
    if (!activePlayer) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const profile: DeviceProfile = {
        id: latestDevice?.id ?? crypto.randomUUID(),
        playerId: activePlayer.id,
        display: {
          ...detectedScreen,
          userEnteredRefreshRateHz: refreshRateHz,
          displayMode,
        },
        mouse,
        keyboard,
        calibration: {
          ...calibration,
          calibratedAt: calibration.calibratedAt ?? new Date().toISOString(),
        },
        createdAt: latestDevice?.createdAt ?? new Date().toISOString(),
      };
      await saveDeviceProfile(profile);
      setStatusMsg('Device & calibration profile saved to local database.');
      onSaved?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {IS_WEB_DEMO && (
        <div className="rounded-xl border border-[#E7AC50]/40 bg-[#E7AC50]/10 px-4 py-3 text-xs text-[#F1F3F7]">
          <strong className="text-[#E7AC50]">Best Tested in Windows Desktop App: </strong>
          Browser zoom (<code>Ctrl +/-</code>), address bar chrome, and tab DPI scaling alter usable viewport measurements. Hardware calibration is most accurate inside the dedicated Windows Desktop App where each calibration profile is attached directly to SQLite sessions.
        </div>
      )}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Display Config */}
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 font-medium text-[#F1F3F7]">
              <Monitor className="h-4 w-4 text-[#4D8DFF]" />
              <span>Display & Window</span>
            </div>
            <Badge tone="blue">Auto + Manual</Badge>
          </div>
          <div className="space-y-3 text-sm">
            <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3 text-xs">
              <div className="flex justify-between text-[#9299A8]">
                <span>Detected Screen (OS):</span>
                <span className="tabular-nums text-[#F1F3F7]">
                  {detectedScreen.detectedWidth} × {detectedScreen.detectedHeight}
                </span>
              </div>
              <div className="mt-1 flex justify-between text-[#9299A8]">
                <span>Display Scaling (DPR):</span>
                <span className="tabular-nums text-[#F1F3F7]">
                  {detectedScreen.devicePixelRatio.toFixed(2)}×
                </span>
              </div>
              <div className="mt-1 flex justify-between text-[#9299A8]">
                <span>Window Area:</span>
                <span className="tabular-nums text-[#F1F3F7]">
                  {detectedScreen.windowWidth} × {detectedScreen.windowHeight}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#9299A8]">
                Monitor Refresh Rate (Hz, user-entered)
              </label>
              <input
                type="number"
                min={30}
                max={600}
                value={refreshRateHz}
                onChange={(e) => setRefreshRateHz(Number(e.target.value) || 60)}
                className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-1.5 text-sm tabular-nums text-[#F1F3F7]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#9299A8]">Assessment Window Mode</label>
              <select
                value={displayMode}
                onChange={(e) => setDisplayMode(e.target.value as 'windowed' | 'fullscreen')}
                className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-1.5 text-sm text-[#F1F3F7]"
              >
                <option value="windowed">Windowed</option>
                <option value="fullscreen">Fullscreen</option>
              </select>
            </div>
          </div>
        </Card>

        {/* Mouse Config */}
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 font-medium text-[#F1F3F7]">
              <Mouse className="h-4 w-4 text-[#8B7CFF]" />
              <span>Mouse Configuration</span>
            </div>
            <Badge tone="neutral">User-Entered</Badge>
          </div>
          <div className="space-y-3 text-sm">
            <div>
              <label className="block text-xs text-[#9299A8]">Mouse Model (optional)</label>
              <input
                type="text"
                placeholder="e.g., Logitech G Pro X Superlight"
                value={mouse.model ?? ''}
                onChange={(e) => setMouse({ ...mouse, model: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-1.5 text-sm text-[#F1F3F7]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#9299A8]">DPI (user-entered)</label>
                <input
                  type="number"
                  min={100}
                  max={30000}
                  value={mouse.userEnteredDpi}
                  onChange={(e) =>
                    setMouse({ ...mouse, userEnteredDpi: Number(e.target.value) || 800 })
                  }
                  className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-1.5 text-sm tabular-nums text-[#F1F3F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#9299A8]">Polling Rate (Hz)</label>
                <input
                  type="number"
                  min={125}
                  max={8000}
                  value={mouse.userEnteredPollingRateHz ?? 1000}
                  onChange={(e) =>
                    setMouse({
                      ...mouse,
                      userEnteredPollingRateHz: Number(e.target.value) || 1000,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-1.5 text-sm tabular-nums text-[#F1F3F7]"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#9299A8]">In-Game Sens (opt.)</label>
                <input
                  type="number"
                  step="0.01"
                  value={mouse.inGameSensitivity ?? ''}
                  onChange={(e) =>
                    setMouse({
                      ...mouse,
                      inGameSensitivity: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-1.5 text-sm tabular-nums text-[#F1F3F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#9299A8]">OS Pointer Note</label>
                <input
                  type="text"
                  value={mouse.osPointerSpeedNote ?? ''}
                  onChange={(e) => setMouse({ ...mouse, osPointerSpeedNote: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-1.5 text-xs text-[#F1F3F7]"
                />
              </div>
            </div>
          </div>
        </Card>

        {/* Keyboard Config */}
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 font-medium text-[#F1F3F7]">
              <Keyboard className="h-4 w-4 text-[#35C98B]" />
              <span>Keyboard & Bindings</span>
            </div>
            <Badge tone="neutral">Configurable</Badge>
          </div>
          <div className="space-y-3 text-sm">
            <div>
              <label className="block text-xs text-[#9299A8]">Layout</label>
              <input
                type="text"
                value={keyboard.layout}
                onChange={(e) => setKeyboard({ ...keyboard, layout: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-1.5 text-sm text-[#F1F3F7]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {(
                [
                  ['Forward', 'moveForwardKey'],
                  ['Backward', 'moveBackwardKey'],
                  ['Strafe Left', 'moveLeftKey'],
                  ['Strafe Right', 'moveRightKey'],
                  ['Jump', 'jumpKey'],
                  ['Walk/Sprint', 'sprintOrWalkKey'],
                ] as const
              ).map(([label, field]) => (
                <div key={field}>
                  <label className="block text-[#9299A8]">{label}</label>
                  <input
                    type="text"
                    readOnly
                    value={keyboard[field]}
                    onKeyDown={(e) => {
                      e.preventDefault();
                      setKeyboard({ ...keyboard, [field]: e.code });
                    }}
                    title="Click and press any key to bind"
                    placeholder="Click & press key..."
                    className="mt-0.5 w-full cursor-pointer rounded border border-[#292F3B] bg-[#11141B] px-2 py-1 text-xs text-[#F1F3F7] focus:border-[#4D8DFF] focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {/* Interactive Calibration Checks */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#F1F3F7]">
              Interactive Hardware & Focus Calibration Tasks
            </h3>
            <p className="text-xs text-[#9299A8]">
              Verify cursor alignment, usable arena size, frame cadence, and keyboard event delivery before testing.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setCursorStep(0);
                setActiveCheck('cursor');
              }}
            >
              Run Cursor & Frame Check
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setPressedKeys([]);
                setActiveCheck('keys');
              }}
            >
              Run Key Recognition Check
            </Button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
          <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3 text-xs">
            <div className="text-[#9299A8]">Cursor & Area</div>
            <div className="mt-1 flex items-center gap-1.5 font-medium text-[#F1F3F7]">
              {calibration.cursorAlignmentVerified ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-[#35C98B]" />
                  <span>
                    Verified ({calibration.usableAreaWidth}×{calibration.usableAreaHeight})
                  </span>
                </>
              ) : (
                <span className="text-[#E7AC50]">Not verified yet</span>
              )}
            </div>
          </div>
          <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3 text-xs">
            <div className="text-[#9299A8]">Observed Frame Cadence</div>
            <div className="mt-1 font-medium tabular-nums text-[#F1F3F7]">
              {calibration.estimatedEffectiveHz > 0
                ? `~${calibration.estimatedEffectiveHz} Hz (${calibration.estimatedFrameIntervalMs} ms)`
                : 'Run cursor check'}
            </div>
          </div>
          <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3 text-xs">
            <div className="text-[#9299A8]">Key Recognition</div>
            <div className="mt-1 flex items-center gap-1.5 font-medium text-[#F1F3F7]">
              {calibration.keyRecognitionVerified ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-[#35C98B]" />
                  <span>{calibration.verifiedKeys.length} keys verified</span>
                </>
              ) : (
                <span className="text-[#E7AC50]">Not verified yet</span>
              )}
            </div>
          </div>
          <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3 text-xs">
            <div className="text-[#9299A8]">Window Focus</div>
            <div className="mt-1 font-medium text-[#35C98B]">
              {calibration.windowFocusVerified ? 'Focused & Active' : 'Pending Check'}
            </div>
          </div>
        </div>

        {activeCheck === 'cursor' && (
          <div
            ref={arenaRef}
            className="relative mt-4 h-64 w-full overflow-hidden rounded-xl border border-[#4D8DFF]/40 bg-[#0B0D12]"
          >
            <div className="p-3 text-xs text-[#9299A8]">
              Click target {cursorStep + 1} of {cursorTargets.length} (
              {cursorTargets[cursorStep].label}) to verify cursor coordinate mapping.
            </div>
            <button
              type="button"
              onClick={handleCursorTargetClick}
              style={{
                left: `${cursorTargets[cursorStep].xPct}%`,
                top: `${cursorTargets[cursorStep].yPct}%`,
              }}
              className="absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#35C98B] bg-[#4D8DFF] shadow-lg transition-transform hover:scale-110"
              aria-label={`Calibration target ${cursorTargets[cursorStep].label}`}
            />
          </div>
        )}

        {activeCheck === 'keys' && (
          <div className="mt-4 rounded-xl border border-[#8B7CFF]/40 bg-[#0B0D12] p-4 text-sm">
            <div className="font-medium text-[#F1F3F7]">
              Press each configured key once to verify recognition:
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {[
                keyboard.moveForwardKey,
                keyboard.moveLeftKey,
                keyboard.moveBackwardKey,
                keyboard.moveRightKey,
                keyboard.jumpKey,
              ].map((code) => {
                const hit = pressedKeys.includes(code);
                return (
                  <Badge key={code} tone={hit ? 'green' : 'neutral'}>
                    {code} {hit ? '✓' : ''}
                  </Badge>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-5 flex items-center justify-between">
          <div className="text-xs text-[#35C98B]">{statusMsg}</div>
          <Button onClick={() => void handleSave()} disabled={saving || !activePlayer}>
            {saving ? 'Saving...' : 'Save Device & Calibration Profile'}
          </Button>
        </div>
      </Card>
    </div>
  );
};
