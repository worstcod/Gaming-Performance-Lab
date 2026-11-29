import { jsPDF } from 'jspdf';
import {
  AssessmentSession,
  DeviceProfile,
  DiagnosticReport,
  DomainScoreSummary,
  PlayerProfile,
  TrainingPlan,
} from '../types/models';
import { DOMAIN_LABELS } from '../core/analytics-engine/scoringEngine';

export interface FullPerformanceReportInput {
  player: PlayerProfile;
  deviceProfile: DeviceProfile | null;
  domainScores: DomainScoreSummary[];
  integratedScore: number | null;
  integratedProvisional: boolean;
  latestSessions: AssessmentSession[];
  diagnosticReport: DiagnosticReport | null;
  trainingPlan: TrainingPlan | null;
}

export function buildPdfReportBase64(data: FullPerformanceReportInput): string {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = 50;

  const ensureSpace = (needed = 40) => {
    if (y + needed > 790) {
      doc.addPage();
      y = 50;
    }
  };

  const addHeading = (text: string) => {
    ensureSpace(36);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(30, 64, 175);
    doc.text(text, margin, y);
    y += 18;
    doc.setDrawColor(210, 218, 230);
    doc.line(margin, y - 10, pageWidth - margin, y - 10);
    doc.setTextColor(25, 30, 40);
  };

  const addLine = (text: string, bold = false, size = 10) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(text, maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(16);
      doc.text(line, margin, y);
      y += 14;
    }
  };

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(17, 24, 39);
  doc.text('Gaming Performance Lab — Assessment & Diagnostic Report', margin, y);
  y += 20;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(90, 100, 115);
  doc.text(
    `Generated: ${new Date().toISOString()} | Local-First Scientific Performance Platform`,
    margin,
    y
  );
  y += 24;

  // Player & Hardware
  addHeading('1. Player Profile & Hardware Configuration');
  addLine(
    `Player: ${data.player.name} | Preferred Genre: ${data.player.preferredGenre.toUpperCase()} | Game: ${data.player.preferredGame || 'Not specified'} | Experience: ${data.player.experienceLevel}`,
    false
  );
  if (data.deviceProfile) {
    addLine(
      `Display: ${data.deviceProfile.display.detectedWidth}x${data.deviceProfile.display.detectedHeight} @ ${data.deviceProfile.display.userEnteredRefreshRateHz} Hz (${data.deviceProfile.display.displayMode})`,
      false
    );
    addLine(
      `Mouse: ${data.deviceProfile.mouse.model || 'Unspecified'} | User-entered DPI: ${data.deviceProfile.mouse.userEnteredDpi} | Polling: ${data.deviceProfile.mouse.userEnteredPollingRateHz ?? 'N/A'} Hz`,
      false
    );
  } else {
    addLine('Device Profile: Not calibrated yet.', false);
  }
  y += 8;

  // Domain Profile
  addHeading('2. Domain Performance Profile');
  addLine(
    `Integrated Score: ${data.integratedScore !== null ? `${data.integratedScore}/100` : 'Insufficient data'}${data.integratedProvisional ? ' (PROVISIONAL — fewer than 6 domains assessed)' : ''}`,
    true
  );
  for (const ds of data.domainScores) {
    const scoreTxt = ds.score !== null ? `${ds.score}/100` : 'Not assessed';
    const deltaTxt =
      ds.deltaFromBaseline !== null
        ? ` | Delta vs baseline: ${ds.deltaFromBaseline >= 0 ? '+' : ''}${ds.deltaFromBaseline}`
        : '';
    addLine(
      `• ${DOMAIN_LABELS[ds.domain]}: ${scoreTxt} [${ds.reliability} reliability, ${ds.observationCount} obs${ds.provisional ? ', provisional' : ''}]${deltaTxt}`
    );
  }
  y += 8;

  // Diagnostic Findings
  addHeading('3. Diagnostic Findings & Evidence');
  if (!data.diagnosticReport || data.diagnosticReport.findings.length === 0) {
    addLine('No active bottleneck findings flagged from completed sessions yet.');
  } else {
    addLine(
      `Overall Diagnostic Confidence: ${data.diagnosticReport.overallConfidence.toUpperCase()}`,
      true
    );
    for (const f of data.diagnosticReport.findings) {
      addLine(`[${f.confidence.toUpperCase()} CONFIDENCE] ${f.title}`, true);
      addLine(`Observed: ${f.observed}`);
      addLine(`Alternative Explanations: ${f.alternativeExplanations.join(' ')}`);
      addLine(`What Cannot Yet Be Concluded: ${f.whatCannotBeConcluded}`);
      addLine(`Recommended Follow-Up: ${f.recommendedFollowUp}`);
      y += 4;
    }
  }
  y += 8;

  // Training Plan
  addHeading('4. Personalized Training Plan');
  if (!data.trainingPlan) {
    addLine('No personalized training plan generated yet.');
  } else {
    addLine(
      `Plan Status: ${data.trainingPlan.status.toUpperCase()} | Completed Sessions: ${data.trainingPlan.completedSessionsCount} / Reassess after ${data.trainingPlan.reassessmentRecommendedAfterSessions}`,
      true
    );
    for (const ex of data.trainingPlan.exercises) {
      addLine(
        `${ex.order}. ${ex.exerciseName} (Diff ${ex.targetDifficulty}/10, ${ex.durationMinutes} min, ${ex.weeklyFrequency}x/wk) — ${ex.selectionRationale}`
      );
    }
  }
  y += 8;

  // Methodology & Limitations
  addHeading('5. Methodology & Scientific Limitations');
  addLine(
    'Gaming Performance Lab records monotonic high-resolution timestamps (performance.now) in the application window. Software timings include display frame scheduling, OS event delivery, and USB polling latency; they do not represent laboratory hardware-instrumented reaction time. This platform is not a clinical or medical diagnostic tool and makes no neurological, visual-disorder, or ADHD claims.'
  );

  // Return raw base64 without data URI prefix
  const dataUri = doc.output('datauristring');
  return dataUri.split(',')[1] ?? '';
}
