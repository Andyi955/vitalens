// @vitest-environment node
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  AnalyzeResponse,
  CalculatorResult,
  ExpressionEvalResult,
  PatientCaseBundle,
  PrepBriefResponse,
  SystemStatusResponse,
  UploadCaseResponse,
} from '../../src/shared/types.js';
import { getPatientBundle, resetPatientStore, resolveUploadedFilePath } from '../fhirStore.js';
import { CLINICAL_GUIDELINES, searchClinicalGuidelines } from '../guidelines.js';
import { createVitaLensServer } from '../index.js';
import { validateLocalRuntimeUrl } from '../medgemmaClient.js';
import {
  buildPythonCandidates,
  evalSafeClinicalExpression,
  isSupportedPythonVersion,
  runClinicalCalculator,
} from '../pythonSandbox.js';

// Tiny valid 1x1 PNG for offline upload integration testing
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const CASES_DIR = path.resolve(process.cwd(), 'public', 'cases');

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  // PNG IHDR width is bytes 16..19, height is bytes 20..23 (big-endian uint32)
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe('VitaLens Synthetic Medical Case Imagery', () => {
  it('verifies all 3 generated medical case PNGs exist with exact target resolutions', () => {
    const cxr = path.join(CASES_DIR, 'case-cxr-pneumonia.png');
    const derm = path.join(CASES_DIR, 'case-derm-nevus.png');
    const lab = path.join(CASES_DIR, 'case-lab-panel.png');

    expect(fs.existsSync(cxr)).toBe(true);
    expect(fs.existsSync(derm)).toBe(true);
    expect(fs.existsSync(lab)).toBe(true);

    expect(readPngDimensions(cxr)).toEqual({ width: 1024, height: 1024 });
    expect(readPngDimensions(derm)).toEqual({ width: 1024, height: 1024 });
    expect(readPngDimensions(lab)).toEqual({ width: 1024, height: 1280 });
  });
});

describe('Real Sandboxed Python Clinical Calculator Engine (10 Calculators + AST Security)', () => {
  it('1. ckd_epi_2021 matches published 2021 race-free CKD-EPI equation', async () => {
    const elena = await runClinicalCalculator('ckd_epi_2021', {
      creatinine_mg_dl: 1.48,
      age: 62,
      sex: 'female',
    });
    expect(elena.sandboxVerified).toBe(true);
    expect(elena.value).toBeCloseTo(39.8, 1);
    expect(elena.severity).toBe('alert');
    expect(elena.interpretation).toContain('G3b');

    const healthyMale = await runClinicalCalculator('ckd_epi_2021', {
      creatinine_mg_dl: 0.9,
      age: 40,
      sex: 'male',
    });
    expect(healthyMale.value).toBeCloseTo(110.7, 1);
    expect(healthyMale.severity).toBe('normal');
  });

  it('2. anion_gap computes AG, Figge albumin-corrected AG, and Winter’s expected PaCO2', async () => {
    const marcus = await runClinicalCalculator('anion_gap', {
      sodium: 136,
      chloride: 100,
      bicarbonate: 20,
      albumin: 3.6,
    });
    expect(marcus.value).toBe(16.0);
    expect(marcus.secondaryValues?.correctedAg.value).toBe(17.0);
    expect(String(marcus.secondaryValues?.wintersPaco2.value)).toContain('36');
    expect(marcus.severity).toBe('alert');
  });

  it('3. curb65 scores CAP mortality severity accurately', async () => {
    const marcus = await runClinicalCalculator('curb65', {
      confusion: false,
      bun_mg_dl: 24,
      respiratory_rate: 24,
      systolic_bp: 108,
      diastolic_bp: 68,
      age: 54,
    });
    expect(marcus.value).toBe(1);
    expect(marcus.severity).toBe('watch');

    const critical = await runClinicalCalculator('curb65', {
      confusion: true,
      bun_mg_dl: 35,
      respiratory_rate: 32,
      systolic_bp: 84,
      diastolic_bp: 55,
      age: 74,
    });
    expect(critical.value).toBe(5);
    expect(critical.severity).toBe('alert');
  });

  it('4. cha2ds2_vasc computes atrial fibrillation stroke risk score accurately', async () => {
    const highRisk = await runClinicalCalculator('cha2ds2_vasc', {
      chf: false,
      hypertension: true,
      age: 76,
      diabetes: true,
      stroke_tia_te: true,
      vascular_disease: false,
      sex: 'female',
    });
    expect(highRisk.value).toBe(7);
    expect(highRisk.severity).toBe('alert');

    const zeroRisk = await runClinicalCalculator('cha2ds2_vasc', {
      chf: false,
      hypertension: false,
      age: 42,
      diabetes: false,
      stroke_tia_te: false,
      vascular_disease: false,
      sex: 'male',
    });
    expect(zeroRisk.value).toBe(0);
    expect(zeroRisk.severity).toBe('normal');
  });

  it('5. bmi_bsa computes BMI and Mosteller BSA accurately', async () => {
    const res = await runClinicalCalculator('bmi_bsa', { weight_kg: 70, height_cm: 175 });
    expect(res.value).toBeCloseTo(22.9, 1);
    expect(res.secondaryValues?.bsa.value).toBeCloseTo(1.84, 2);
    expect(res.severity).toBe('normal');
  });

  it('6. corrected_calcium applies Payne albumin correction accurately', async () => {
    const res = await runClinicalCalculator('corrected_calcium', {
      calcium_mg_dl: 8.2,
      albumin_g_dl: 2.5,
    });
    expect(res.value).toBeCloseTo(9.4, 2);
    expect(res.severity).toBe('normal');
  });

  it('7. meld_na matches OPTN/UNOS MELD-Na equation', async () => {
    const res = await runClinicalCalculator('meld_na', {
      bilirubin_mg_dl: 3.5,
      inr: 1.8,
      creatinine_mg_dl: 1.9,
      sodium_meq_l: 130,
      dialysis_twice_past_week: false,
    });
    expect(res.value).toBe(28);
    expect(res.severity).toBe('alert');
  });

  it('8. lipid_ratios calculates Non-HDL, TC/HDL, and TG/HDL accurately for Priya Nair', async () => {
    const res = await runClinicalCalculator('lipid_ratios', {
      total_cholesterol: 257,
      hdl: 46,
      triglycerides: 214,
      ldl: 168,
    });
    expect(res.value).toBe(211);
    expect(res.secondaryValues?.tcHdlRatio.value).toBeCloseTo(5.59, 2);
    expect(res.secondaryValues?.tgHdlRatio.value).toBeCloseTo(4.65, 2);
    expect(res.severity).toBe('alert');
  });

  it('9. wells_dvt scores DVT probability including -2 alternative diagnosis deduction', async () => {
    const likely = await runClinicalCalculator('wells_dvt', {
      active_cancer: true,
      entire_leg_swollen: true,
      calf_swelling_gt_3cm: true,
      pitting_edema_symptomatic_leg: true,
      alternative_diagnosis_likely: false,
    });
    expect(likely.value).toBe(4);
    expect(likely.severity).toBe('alert');

    const unlikely = await runClinicalCalculator('wells_dvt', {
      localized_tenderness_deep_venous: true,
      alternative_diagnosis_likely: true,
    });
    expect(unlikely.value).toBe(-1);
    expect(unlikely.severity).toBe('normal');
  });

  it('10. homa_ir computes insulin resistance index accurately', async () => {
    const elena = await runClinicalCalculator('homa_ir', {
      fasting_glucose_mg_dl: 186,
      fasting_insulin_uiu_ml: 17.5,
    });
    expect(elena.value).toBeCloseTo(8.04, 2);
    expect(elena.severity).toBe('alert');

    const sensitive = await runClinicalCalculator('homa_ir', {
      fasting_glucose_mg_dl: 85,
      fasting_insulin_uiu_ml: 6,
    });
    expect(sensitive.value).toBeCloseTo(1.26, 2);
    expect(sensitive.severity).toBe('normal');
  });

  it('verifies exact CKD-EPI 2021 parity between FHIR eGFR timelines and Python sandbox across all patients and dates', async () => {
    const calcAgeOnDate = (birthDate: string, isoDate: string): number => {
      const [by, bm, bd] = birthDate.split('-').map(Number);
      const [y, m, d] = isoDate.split('-').map(Number);
      return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
    };

    for (const pid of ['elena-vance', 'marcus-chen', 'priya-nair']) {
      const bundle = getPatientBundle(pid);
      expect(bundle).toBeTruthy();
      const egfrSeries = bundle!.labTrends.find((t) => t.code === 'egfr');
      const crSeries = bundle!.labTrends.find((t) => t.code === 'creatinine');
      expect(egfrSeries?.points.length).toBeGreaterThanOrEqual(1);
      expect(egfrSeries!.points.length).toBe(crSeries!.points.length);

      for (let i = 0; i < egfrSeries!.points.length; i += 1) {
        const egfrPt = egfrSeries!.points[i];
        const crPt = crSeries!.points[i];
        expect(egfrPt.date).toBe(crPt.date);
        const exactAge = calcAgeOnDate(bundle!.patient.birthDate, egfrPt.date);
        const pyRes = await runClinicalCalculator('ckd_epi_2021', {
          creatinine_mg_dl: crPt.value,
          age: exactAge,
          sex: bundle!.patient.sex,
        });
        expect(Math.abs(egfrPt.value - pyRes.value)).toBeLessThanOrEqual(0.1);
      }
    }
  });

  it('verifies MELD-Na OPTN edge cases (Na clamp, MELD(i) <= 11 skip, Cr cap 4.0 & dialysis)', async () => {
    // MELD(i) <= 11 skips sodium adjustment even with severe hyponatremia (Na 125)
    const lowNormal = await runClinicalCalculator('meld_na', {
      bilirubin_mg_dl: 0.5,
      inr: 0.9,
      creatinine_mg_dl: 0.7,
      sodium_meq_l: 125,
      dialysis_twice_past_week: false,
    });
    expect(lowNormal.value).toBe(6);

    const boundary11 = await runClinicalCalculator('meld_na', {
      bilirubin_mg_dl: 1.2,
      inr: 1.2,
      creatinine_mg_dl: 1.2,
      sodium_meq_l: 125,
      dialysis_twice_past_week: false,
    });
    expect(boundary11.secondaryValues?.meldInitial.value).toBe(11);
    expect(boundary11.value).toBe(11);

    // Sodium clamping: Na < 125 equals Na = 125; Na > 137 equals Na = 137
    const na115 = await runClinicalCalculator('meld_na', {
      bilirubin_mg_dl: 3.5,
      inr: 1.8,
      creatinine_mg_dl: 1.9,
      sodium_meq_l: 115,
      dialysis_twice_past_week: false,
    });
    const na125 = await runClinicalCalculator('meld_na', {
      bilirubin_mg_dl: 3.5,
      inr: 1.8,
      creatinine_mg_dl: 1.9,
      sodium_meq_l: 125,
      dialysis_twice_past_week: false,
    });
    expect(na115.value).toBe(na125.value);
    expect(na125.value).toBe(30);

    const na148 = await runClinicalCalculator('meld_na', {
      bilirubin_mg_dl: 3.5,
      inr: 1.8,
      creatinine_mg_dl: 1.9,
      sodium_meq_l: 148,
      dialysis_twice_past_week: false,
    });
    const na137 = await runClinicalCalculator('meld_na', {
      bilirubin_mg_dl: 3.5,
      inr: 1.8,
      creatinine_mg_dl: 1.9,
      sodium_meq_l: 137,
      dialysis_twice_past_week: false,
    });
    expect(na148.value).toBe(na137.value);
    expect(na137.value).toBe(24);

    // Creatinine cap at 4.0 and dialysis override to 4.0 match exactly
    const highCr = await runClinicalCalculator('meld_na', {
      bilirubin_mg_dl: 2.0,
      inr: 1.5,
      creatinine_mg_dl: 8.5,
      sodium_meq_l: 135,
      dialysis_twice_past_week: false,
    });
    const dialysisCr = await runClinicalCalculator('meld_na', {
      bilirubin_mg_dl: 2.0,
      inr: 1.5,
      creatinine_mg_dl: 1.1,
      sodium_meq_l: 135,
      dialysis_twice_past_week: true,
    });
    expect(highCr.value).toBe(dialysisCr.value);
    expect(highCr.value).toBe(28);

    // Extreme values clamp cleanly to 40
    const extreme = await runClinicalCalculator('meld_na', {
      bilirubin_mg_dl: 35.0,
      inr: 6.5,
      creatinine_mg_dl: 5.0,
      sodium_meq_l: 125,
      dialysis_twice_past_week: true,
    });
    expect(extreme.value).toBe(40);
  });

  it('verifies CHA2DS2-VASc age mutual exclusivity (Age 78 -> +2 not +3, max score 9) and Winter acidosis note', async () => {
    const age78Male = await runClinicalCalculator('cha2ds2_vasc', {
      chf: false,
      hypertension: false,
      age: 78,
      diabetes: false,
      stroke_tia_te: false,
      vascular_disease: false,
      sex: 'male',
    });
    expect(age78Male.value).toBe(2);
    expect(age78Male.secondaryValues?.agePoints.value).toBe(2);

    const maxScore = await runClinicalCalculator('cha2ds2_vasc', {
      chf: true,
      hypertension: true,
      age: 82,
      diabetes: true,
      stroke_tia_te: true,
      vascular_disease: true,
      sex: 'female',
    });
    expect(maxScore.value).toBe(9);

    // Winter's formula explicitly notes applicability to metabolic acidosis when HCO3 >= 22
    const normalAg = await runClinicalCalculator('anion_gap', {
      sodium: 140,
      chloride: 104,
      bicarbonate: 25,
      albumin: 4.0,
    });
    expect(normalAg.value).toBe(11.0);
    expect(normalAg.interpretation).toMatch(/metabolic acidosis/i);
    expect(String(normalAg.secondaryValues?.wintersPaco2.value)).toContain('HCO₃ ≥22');

    // Lipid ratios handles TG >= 400 without mislabeling Non-HDL as LDL
    const highTg = await runClinicalCalculator('lipid_ratios', {
      total_cholesterol: 280,
      hdl: 40,
      triglycerides: 480,
    });
    expect(highTg.value).toBe(240);
    expect(String(highTg.secondaryValues?.ldl.value)).toContain('Friedewald invalid');
  });

  it('verifies cross-platform Python candidate ordering and >= 3.9 version guard', () => {
    const winCandidates = buildPythonCandidates('win32', undefined);
    expect(winCandidates.map((c) => `${c.bin} ${c.prefixArgs.join(' ')}`)).toEqual([
      'py -3.12 -I',
      'py -3 -I',
      'python -I',
      'python3 -I',
    ]);
    const macCandidates = buildPythonCandidates('darwin', undefined);
    expect(macCandidates.map((c) => `${c.bin} ${c.prefixArgs.join(' ')}`)).toEqual([
      'python3 -I',
      'python -I',
    ]);
    const linuxCandidates = buildPythonCandidates('linux', undefined);
    expect(linuxCandidates.map((c) => `${c.bin} ${c.prefixArgs.join(' ')}`)).toEqual([
      'python3 -I',
      'python -I',
    ]);

    expect(isSupportedPythonVersion('3.8.18')).toBe(false);
    expect(isSupportedPythonVersion('2.7.18')).toBe(false);
    expect(isSupportedPythonVersion('3.9.0')).toBe(true);
    expect(isSupportedPythonVersion('3.12.8')).toBe(true);
    expect(isSupportedPythonVersion('3.13.1')).toBe(true);
  });

  it('evaluates safe whitelisted math expressions and strictly blocks code injection', async () => {
    const safe = await evalSafeClinicalExpression('round(math.sqrt((h * w) / 3600), 2)', { h: 175, w: 70 });
    expect(safe.ok).toBe(true);
    expect(safe.value).toBeCloseTo(1.84, 2);

    const attacks = [
      "__import__('os').system('echo pwned')",
      '().__class__.__bases__[0].__subclasses__()',
      "eval('1 + 1')",
      "exec('import os')",
      "open('package.json').read()",
      '2 ** 10000',
    ];
    for (const payload of attacks) {
      const blocked = await evalSafeClinicalExpression(payload, {});
      expect(blocked.ok).toBe(false);
      expect(blocked.sandboxVerified).toBe(false);
      expect(blocked.error).toBeTruthy();
    }
  });
});

describe('Clinical Guidelines Corpus & Search', () => {
  it('contains 12 grounded guideline chunks with verified real-world publication years and ranks queries accurately', () => {
    expect(CLINICAL_GUIDELINES.length).toBe(12);
    const yearsById = Object.fromEntries(CLINICAL_GUIDELINES.map((g) => [g.id, g.year]));
    expect(yearsById).toEqual({
      1: 2024,
      2: 2026,
      3: '2013 / 2024',
      4: 2019,
      5: 2024,
      6: 2019,
      7: 2014,
      8: 2018,
      9: 2023,
      10: '2020 / 2024',
      11: '2016 / 2021',
      12: 2018,
    });
    const renalHits = searchClinicalGuidelines('ibuprofen lisinopril hyperkalemia egfr metformin', ['kidneys'], 4);
    const ids = renalHits.map((g) => g.id);
    expect(ids).toContain(1);
    expect(ids).toContain(2);
    expect(ids).toContain(3);
  });
});

describe('VitaLens HTTP API Integration (FHIR, Interactions, Analyze, Prep Brief, Offline Upload)', () => {
  let server: http.Server;
  let baseUrl: string;
  const createdUploadPaths: string[] = [];

  beforeAll(async () => {
    server = createVitaLensServer(0);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    for (const fp of createdUploadPaths) {
      if (fs.existsSync(fp)) {
        fs.unlinkSync(fp);
      }
    }
  });

  beforeEach(() => {
    resetPatientStore();
  });

  it('GET /api/status returns GPU telemetry, runtime probes, setup commands, and verified Python sandbox', async () => {
    const resp = await fetch(`${baseUrl}/api/status`);
    expect(resp.status).toBe(200);
    const data = (await resp.json()) as SystemStatusResponse;
    expect(data.privacyMode).toBe('local-only');
    expect(data.pythonSandboxAvailable).toBe(true);
    expect(data.runtimes.length).toBeGreaterThanOrEqual(3);
    expect(data.setupCommands.some((c) => c.command.includes('medgemma-2-E4B'))).toBe(true);
    expect(['live-medgemma', 'live-local-llm', 'offline-clinical-engine']).toContain(data.activeEngineMode);
  });

  it('GET /api/patients and GET /api/patients/:id serve all 3 FHIR cases with exact trends & interactions', async () => {
    const listResp = await fetch(`${baseUrl}/api/patients`);
    expect(listResp.status).toBe(200);
    const { patients } = (await listResp.json()) as { patients: Array<{ id: string }> };
    expect(patients.map((p) => p.id)).toEqual(['elena-vance', 'marcus-chen', 'priya-nair']);

    // Case 1: Elena Vance
    const elena = (await (await fetch(`${baseUrl}/api/patients/elena-vance`)).json()) as PatientCaseBundle;
    const egfrTrend = elena.labTrends.find((t) => t.code === 'egfr');
    expect(egfrTrend?.points.map((p) => p.value)).toEqual([69.9, 61.9, 54.5, 48.6, 43.5, 39.8]);
    expect(elena.latestLabs.creatinine.value).toBe(1.48);
    expect(elena.latestLabs.potassium.value).toBe(5.3);
    expect(elena.latestLabs.hba1c.value).toBe(8.4);
    expect(elena.latestLabs.uacr.value).toBe(142);
    expect(elena.interactions.some((i) => i.id === 'triple-whammy-nsaid-raas-ckd' && i.severity === 'high')).toBe(true);
    expect(elena.interactions.some((i) => i.id === 'metformin-renal-ceiling' && i.severity === 'moderate')).toBe(true);

    // Case 2: Marcus Chen
    const marcus = (await (await fetch(`${baseUrl}/api/patients/marcus-chen`)).json()) as PatientCaseBundle;
    expect(marcus.latestLabs.spo2.value).toBe(93);
    expect(marcus.latestLabs.procalcitonin.value).toBe(1.4);
    expect(marcus.images[0]?.defaultRoi?.x).toBe(0.34);
    expect(marcus.images[0]?.defaultRoi?.y).toBe(0.64);

    // Case 3: Priya Nair
    const priya = (await (await fetch(`${baseUrl}/api/patients/priya-nair`)).json()) as PatientCaseBundle;
    expect(priya.labTrends.find((t) => t.code === 'tsh')?.points.map((p) => p.value)).toEqual([2.1, 2.8, 3.9, 5.4, 6.8]);
    expect(priya.interactions.some((i) => i.id === 'levothyroxine-calcium-binding')).toBe(true);
    expect(priya.interactions[0]?.recommendedAction).toContain('4 hours');
    expect(priya.images[0]?.defaultRoi?.x).toBe(0.52);
    expect(priya.images[0]?.defaultRoi?.y).toBe(0.49);
  });

  it('POST /api/patients/:id/observations appends a new local reading and updates trends', async () => {
    const resp = await fetch(`${baseUrl}/api/patients/elena-vance/observations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'potassium',
        value: 4.7,
        unit: 'mEq/L',
        effectiveDateTime: '2026-03-25',
      }),
    });
    expect(resp.status).toBe(201);
    const payload = (await resp.json()) as { bundle: PatientCaseBundle };
    expect(payload.bundle.latestLabs.potassium.value).toBe(4.7);
    expect(payload.bundle.latestLabs.potassium.flag).toBe('N');
  });

  it('POST /api/calculate executes calculators & safe expressions and rejects injection with HTTP 400', async () => {
    const calcResp = await fetch(`${baseUrl}/api/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        calculatorId: 'ckd_epi_2021',
        inputs: { creatinine_mg_dl: 1.48, age: 62, sex: 'female' },
      }),
    });
    expect(calcResp.status).toBe(200);
    const calcData = (await calcResp.json()) as CalculatorResult;
    expect(calcData.value).toBeCloseTo(39.8, 1);

    const badResp = await fetch(`${baseUrl}/api/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        expression: "__import__('os').listdir('.')",
      }),
    });
    expect(badResp.status).toBe(400);
    const badData = (await badResp.json()) as ExpressionEvalResult;
    expect(badData.ok).toBe(false);
  });

  it('POST /api/analyze executes real Python + FHIR + interaction + guideline tools in both patient and clinician modes', async () => {
    const patientResp = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patientId: 'elena-vance',
        prompt: 'Explain my kidney labs and medication interactions.',
        mode: 'patient',
        forceOfflineEngine: true,
      }),
    });
    expect(patientResp.status).toBe(200);
    const pData = (await patientResp.json()) as AnalyzeResponse;
    expect(pData.mode).toBe('patient');
    expect(pData.calculatorResults.some((c) => c.id === 'ckd_epi_2021' && c.sandboxVerified)).toBe(true);
    expect(pData.interactions.length).toBeGreaterThanOrEqual(2);
    expect(pData.citations.length).toBeGreaterThanOrEqual(3);
    expect(pData.highlightedOrgans.some((o) => o.organ === 'kidneys' && o.severity === 'alert')).toBe(true);
    expect(pData.doctorQuestions.length).toBeGreaterThanOrEqual(3);
    expect(pData.toolTrace.map((t) => t.tool)).toContain('run_python_calculator');
    expect(pData.summaryMarkdown).toContain('Plain-English');

    const clinicianResp = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patientId: 'marcus-chen',
        prompt: 'Evaluate RLL pneumonia CURB-65, anion gap, and SpO2 93%.',
        mode: 'clinician',
        roiPin: { x: 0.34, y: 0.64, label: 'RLL opacity' },
        caliperMm: 46.2,
        forceOfflineEngine: true,
      }),
    });
    expect(clinicianResp.status).toBe(200);
    const cData = (await clinicianResp.json()) as AnalyzeResponse;
    expect(cData.mode).toBe('clinician');
    expect(cData.calculatorResults.some((c) => c.id === 'curb65' && c.value === 1)).toBe(true);
    expect(cData.calculatorResults.some((c) => c.id === 'anion_gap' && c.value === 16)).toBe(true);
    expect(cData.highlightedOrgans.some((o) => o.organ === 'lungs' && o.severity === 'alert')).toBe(true);
    expect(cData.differentials.length).toBeGreaterThanOrEqual(2);
    expect(cData.summaryMarkdown).toContain('46.2 mm');
  });

  it('GET /api/patients/:id/prep-brief generates a complete 1-page doctor-visit prep summary', async () => {
    const resp = await fetch(`${baseUrl}/api/patients/priya-nair/prep-brief`);
    expect(resp.status).toBe(200);
    const brief = (await resp.json()) as PrepBriefResponse;
    expect(brief.patientName).toBe('Priya Nair');
    expect(brief.urgentAlerts.some((a) => a.id === 'levothyroxine-calcium-binding')).toBe(true);
    expect(brief.verifiedCalculations.some((c) => c.id === 'lipid_ratios')).toBe(true);
    expect(brief.questionsForDoctor.length).toBeGreaterThanOrEqual(3);
    expect(brief.printableMarkdown).toContain('VitaLens Doctor-Visit Prep Brief');
  });

  it('POST /api/upload & POST /api/patients/upload save private local imagery in data/user-uploads/ and serve it back', async () => {
    const uploadResp = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patientName: 'Alex Rivera',
        age: 51,
        sex: 'male',
        chiefComplaint: 'Uploaded baseline chest scan and labs',
        clinicalNote: 'Local private note',
        imageDataUrl: TINY_PNG_DATA_URL,
        imageTitle: 'Baseline Local Scan',
        modality: 'cxr',
        observations: [{ code: 'creatinine', value: 1.05, unit: 'mg/dL' }],
      }),
    });
    expect(uploadResp.status).toBe(201);
    const upData = (await uploadResp.json()) as UploadCaseResponse;
    expect(upData.createdNewPatient).toBe(true);
    expect(upData.savedImage?.url).toMatch(/^\/api\/uploads\/upload-\d+-[a-f0-9]+\.png$/);
    expect(upData.addedObservationsCount).toBe(1);

    const fname = upData.savedImage!.url.replace('/api/uploads/', '');
    const diskPath = resolveUploadedFilePath(fname);
    expect(diskPath).toBeTruthy();
    if (diskPath) createdUploadPaths.push(diskPath);

    // Fetch uploaded PNG back from local endpoint
    const imgResp = await fetch(`${baseUrl}${upData.savedImage!.url}`);
    expect(imgResp.status).toBe(200);
    expect(imgResp.headers.get('content-type')).toBe('image/png');

    // Verify alias route POST /api/patients/upload works to append a note to existing custom patient
    const aliasResp = await fetch(`${baseUrl}/api/patients/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patientId: upData.patientId,
        clinicalNote: 'Follow-up local note via alias route',
      }),
    });
    expect(aliasResp.status).toBe(201);
    const aliasData = (await aliasResp.json()) as UploadCaseResponse;
    expect(aliasData.createdNewPatient).toBe(false);
    expect(aliasData.bundle.clinicalNotes.length).toBe(2);
  });

  it('rejects NaN, Infinity, zero, and negative calculator inputs cleanly with HTTP 400', async () => {
    const invalidPayloads = [
      { calculatorId: 'ckd_epi_2021', inputs: { creatinine_mg_dl: 0, age: 62, sex: 'female' } },
      { calculatorId: 'ckd_epi_2021', inputs: { creatinine_mg_dl: -1.4, age: 62, sex: 'female' } },
      { calculatorId: 'ckd_epi_2021', inputs: { creatinine_mg_dl: 1.48, age: 0, sex: 'female' } },
      { calculatorId: 'ckd_epi_2021', inputs: { creatinine_mg_dl: 'NaN', age: 62, sex: 'female' } },
      { calculatorId: 'ckd_epi_2021', inputs: { creatinine_mg_dl: 'Infinity', age: 62, sex: 'female' } },
      { calculatorId: 'bmi_bsa', inputs: { weight_kg: 70, height_cm: 0 } },
      { calculatorId: 'homa_ir', inputs: { fasting_glucose_mg_dl: -10, fasting_insulin_uiu_ml: 12 } },
      { calculatorId: 'lipid_ratios', inputs: { total_cholesterol: 150, hdl: 160, triglycerides: 100 } },
    ];

    for (const body of invalidPayloads) {
      const resp = await fetch(`${baseUrl}/api/calculate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      expect(resp.status).toBe(400);
      const errJson = (await resp.json()) as { error?: string };
      expect(errJson.error).toBeTruthy();
    }
  });

  it('enforces strict SSRF & privacy guard rejecting non-loopback or non-HTTP custom URLs with HTTP 400', async () => {
    const ssrfUrls = [
      'http://example.com',
      'https://example.com/v1',
      'http://169.254.169.254/latest/meta-data/',
      'file:///etc/passwd',
      'http://localhost.evil.com:8080',
      'http://127.0.0.1.nip.io:8080',
      'http://evil.com@127.0.0.1:8080',
      'http://0.0.0.0:8080',
    ];

    for (const badUrl of ssrfUrls) {
      expect(() => validateLocalRuntimeUrl(badUrl)).toThrow();

      const statusResp = await fetch(`${baseUrl}/api/status?customUrl=${encodeURIComponent(badUrl)}`);
      expect(statusResp.status).toBe(400);
      const statusBody = (await statusResp.json()) as { error?: string };
      expect(statusBody.error).toBeTruthy();

      const analyzeResp = await fetch(`${baseUrl}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: 'elena-vance',
          prompt: 'Summarize labs',
          mode: 'patient',
          customRuntimeUrl: badUrl,
          forceOfflineEngine: true,
        }),
      });
      expect(analyzeResp.status).toBe(400);
    }

    // Valid loopback addresses pass URL validation cleanly
    expect(validateLocalRuntimeUrl('http://127.0.0.1:8080/v1')).toBe('http://127.0.0.1:8080/v1');
    expect(validateLocalRuntimeUrl('http://localhost:11434')).toBe('http://localhost:11434');
    expect(validateLocalRuntimeUrl('http://[::1]:1234')).toBe('http://[::1]:1234');
  });

  it('blocks path traversal attacks and forged non-image upload payloads cleanly', async () => {
    expect(resolveUploadedFilePath('../../etc/passwd')).toBeNull();
    expect(resolveUploadedFilePath('..%2F..%2Fserver/index.ts')).toBeNull();
    expect(resolveUploadedFilePath('..\\..\\package.json')).toBeNull();

    const rawGet = (rawPath: string) =>
      new Promise<{ statusCode: number; body: string }>((resolve, reject) => {
        const parsed = new URL(baseUrl);
        const req = http.request(
          {
            hostname: parsed.hostname,
            port: parsed.port,
            path: rawPath,
            method: 'GET',
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (c: Buffer) => chunks.push(c));
            res.on('end', () =>
              resolve({
                statusCode: res.statusCode ?? 0,
                body: Buffer.concat(chunks).toString('utf-8'),
              }),
            );
          },
        );
        req.on('error', reject);
        req.end();
      });

    const traversalPaths = [
      '/api/uploads/../../etc/passwd',
      '/api/uploads/..%2F..%2Fserver/index.ts',
      '/api/uploads/..%2F..%2Fserver%2Findex.ts',
      '/../../etc/passwd',
      '/..%2F..%2Fserver/index.ts',
    ];
    for (const p of traversalPaths) {
      const r = await rawGet(p);
      expect(r.statusCode).toBe(400);
      expect(r.body).not.toContain('createVitaLensServer');
    }

    // Forged HTML disguised as PNG fails binary magic-byte validation with HTTP 400
    const fakePngBase64 = Buffer.from('<script>alert(1)</script>').toString('base64');
    const forgedResp = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patientName: 'Test Forged Upload',
        imageDataUrl: `data:image/png;base64,${fakePngBase64}`,
      }),
    });
    expect(forgedResp.status).toBe(400);
    const forgedBody = (await forgedResp.json()) as { error?: string };
    expect(forgedBody.error).toMatch(/magic bytes/i);
  });
});
