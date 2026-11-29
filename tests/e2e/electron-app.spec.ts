import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';

function cleanElectronEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (k !== 'ELECTRON_RUN_AS_NODE' && typeof v === 'string') {
      env[k] = v;
    }
  }
  return env;
}

test('Electron app launches, creates profile, runs assessment lifecycle, navigates modules, and persists across restart', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpl-e2e-'));

  try {
    const app1 = await electron.launch({
      args: [path.resolve('dist-electron/main/index.js'), `--data-dir=${dataDir}`],
      env: cleanElectronEnv(),
    });
    const page1 = await app1.firstWindow();

    // Onboarding
    await expect(page1.getByText('Welcome to Gaming Performance Lab')).toBeVisible();
    await page1.getByPlaceholder('Enter player name').fill('E2E_Tester');
    await page1.getByRole('button', { name: /Continue to Calibration/i }).click();
    await page1.getByRole('button', { name: /Skip Calibration for Now/i }).click();
    await page1.getByRole('button', { name: /Enter Dashboard/i }).click();

    await expect(page1.getByText('Performance Overview — E2E_Tester')).toBeVisible();
    await expect(page1.getByRole('button', { name: /Quick Daily Warmup/i })).toBeVisible();

    // Launch an Assessment and verify Hover Info Tooltip + Readiness Tag + Intro -> Exit
    await page1.getByRole('button', { name: 'Assessment', exact: true }).click();
    await expect(page1.getByText('Performance Assessment Lab')).toBeVisible();
    await expect(page1.getByText('Counter-Strafe Velocity & Deadzone Shot')).toBeVisible();
    await expect(page1.getByText('MOBA Orb-Walk Kiting & Skillshot Dodge')).toBeVisible();
    await page1.getByRole('button', { name: 'Test info: Basic Target Acquisition' }).hover();
    await expect(page1.getByRole('tooltip')).toContainText('What it checks:');
    await page1.getByRole('button', { name: 'Start' }).first().click();
    await expect(page1.getByText('Run Practice Round First (Recommended)')).toBeVisible();
    await expect(page1.getByRole('button', { name: 'Warmed Up' })).toBeVisible();
    await page1.getByRole('button', { name: 'Warmed Up' }).click();
    await page1.getByRole('button', { name: 'Exit' }).click();

    // Run a custom 6-trial Basic Target Acquisition assessment to verify Cursor Displacement Trajectory in Results
    await page1.getByRole('button', { name: 'Configure parameters' }).first().click();
    const trialsInput = page1.locator('input[type="number"]').first();
    await trialsInput.fill('6');
    await page1.getByRole('button', { name: 'Launch Custom' }).click();
    await page1.getByRole('button', { name: 'Warmed Up' }).click();
    await page1.getByRole('button', { name: /Begin Measured Assessment/i }).click();
    await expect(page1.getByText(/Trial 1 \/ 6/i)).toBeVisible({ timeout: 6000 });

    const arenaBox = await page1.locator('.gpl-arena-grid').boundingBox();
    expect(arenaBox).not.toBeNull();
    if (arenaBox) {
      for (let i = 0; i < 6; i += 1) {
        const tx = arenaBox.x + 140 + (i % 3) * 240;
        const ty = arenaBox.y + 120 + Math.floor(i / 3) * 180;
        await page1.mouse.move(tx, ty, { steps: 6 });
        await page1.mouse.click(tx, ty);
        await page1.waitForTimeout(140);
      }
    }

    await expect(page1.getByText('Assessment Completed & Analyzed')).toBeVisible({ timeout: 8000 });
    await expect(page1.getByText('Cursor Movement & Displacement Trajectory')).toBeVisible();
    await expect(page1.getByText(/Direct displacement:/i)).toBeVisible();
    await expect(page1.getByText(/Extra curve\/overshoot:/i)).toBeVisible();
    await page1.getByRole('button', { name: 'Done' }).click();

    // Navigate remaining sections
    await page1.getByRole('button', { name: 'Training', exact: true }).click();
    await expect(page1.getByText('Personalized Training & Adaptive Progression')).toBeVisible();

    await page1.getByRole('button', { name: 'Performance', exact: true }).click();
    await expect(page1.getByText('Performance Analytics & Diagnostics')).toBeVisible();
    await page1.getByRole('button', { name: /Aim Replay, Polar & Fitts/i }).click();
    await expect(page1.getByText(/Trial-by-Trial Mouse Path Replay|Complete any Mouse Acquisition/i)).toBeVisible();

    await page1.getByRole('button', { name: 'Reports', exact: true }).click();
    await expect(page1.getByText('Reports, Export & Local Backup')).toBeVisible();

    await page1.getByRole('button', { name: 'Player Profile', exact: true }).click();
    await expect(page1.getByText('Player Profiles & Device Calibration')).toBeVisible();

    await page1.getByRole('button', { name: '3D Range', exact: true }).click();
    await expect(page1.getByText('3D FPS Range (Pointer-Lock & Real Sensitivity)')).toBeVisible();
    await expect(page1.getByText('3D Corner-Peek & Go/No-Go')).toBeVisible();
    await expect(page1.getByText('3D Spray / Recoil Control')).toBeVisible();
    await expect(page1.getByText('3D Sensitivity A/B Finder')).toBeVisible();
    await page1.getByRole('button', { name: /Enter 3D Pointer-Lock Range/i }).click();
    await expect(page1.getByText('Press ESC to Pause / Save')).toBeVisible();
    await page1.waitForTimeout(350);
    await page1.keyboard.press('Escape');
    await expect(page1.getByRole('button', { name: 'Save & Finish' })).toBeVisible();
    await page1.getByRole('button', { name: 'Save & Finish' }).click();
    await expect(page1.getByText('3D Range Run Saved')).toBeVisible();
    await expect(page1.getByText('3D Range Session History (1)')).toBeVisible();
    await page1.getByRole('button', { name: 'Back to 3D Modes' }).click();
    await page1.getByText('3D Corner-Peek & Go/No-Go').click();
    await expect(page1.getByRole('heading', { name: '3D Corner-Peek & Go/No-Go' })).toBeVisible();

    await page1.getByRole('button', { name: 'Help & Guide', exact: true }).click();
    await expect(page1.getByText('Help, Complete Manual & Scientific Reference')).toBeVisible();
    await page1.getByRole('button', { name: /05\.\s*Metrics & Calculations/i }).click();
    await expect(page1.getByText('Every Metric Measured & How It Is Calculated')).toBeVisible();

    await page1.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page1.getByText('Application Settings & Local Privacy')).toBeVisible();

    await app1.close();

    // Restart and verify profile persistence from SQLite
    const app2 = await electron.launch({
      args: [path.resolve('dist-electron/main/index.js'), `--data-dir=${dataDir}`],
      env: cleanElectronEnv(),
    });
    const page2 = await app2.firstWindow();
    await expect(page2.getByText('Performance Overview — E2E_Tester')).toBeVisible();
    await app2.close();
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
