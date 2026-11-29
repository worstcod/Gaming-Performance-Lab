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

    // Launch an Assessment and verify Hover Info Tooltip + Intro -> Practice -> Exit/Interruption
    await page1.getByRole('button', { name: 'Assessment', exact: true }).click();
    await expect(page1.getByText('Performance Assessment Lab')).toBeVisible();
    await page1.getByRole('button', { name: 'Test info: Basic Target Acquisition' }).hover();
    await expect(page1.getByRole('tooltip')).toContainText('What it checks:');
    await page1.getByRole('button', { name: 'Start' }).first().click();
    await expect(page1.getByText('Run Practice Round First (Recommended)')).toBeVisible();
    await page1.getByRole('button', { name: 'Exit' }).click();

    // Navigate remaining sections
    await page1.getByRole('button', { name: 'Training', exact: true }).click();
    await expect(page1.getByText('Personalized Training & Adaptive Progression')).toBeVisible();

    await page1.getByRole('button', { name: 'Performance', exact: true }).click();
    await expect(page1.getByText('Performance Analytics & Diagnostics')).toBeVisible();

    await page1.getByRole('button', { name: 'Reports', exact: true }).click();
    await expect(page1.getByText('Reports, Export & Local Backup')).toBeVisible();

    await page1.getByRole('button', { name: 'Player Profile', exact: true }).click();
    await expect(page1.getByText('Player Profiles & Device Calibration')).toBeVisible();

    await page1.getByRole('button', { name: '3D Range', exact: true }).click();
    await expect(page1.getByText('3D FPS Range (Pointer-Lock & Real Sensitivity)')).toBeVisible();
    await page1.getByRole('button', { name: /Enter 3D Pointer-Lock Range/i }).click();
    await expect(page1.getByText('Press ESC to Unlock / Save')).toBeVisible();
    await page1.waitForTimeout(350);
    await page1.keyboard.press('Escape');
    await expect(page1.getByRole('button', { name: 'Save & Finish' })).toBeVisible();
    await page1.getByRole('button', { name: 'Save & Finish' }).click();
    await expect(page1.getByText('3D Range Run Saved')).toBeVisible();
    await expect(page1.getByText('3D Range Session History (1)')).toBeVisible();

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
