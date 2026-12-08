import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  CalculatorDefinition,
  CalculatorId,
  CalculatorResult,
  ExpressionEvalResult,
} from '../src/shared/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SANDBOX_SCRIPT_PATH = path.resolve(__dirname, 'clinical_sandbox.py');
const SANDBOX_TIMEOUT_MS = 4000;

interface PythonCommand {
  bin: string;
  prefixArgs: string[];
}

const MIN_PYTHON_MAJOR = 3;
const MIN_PYTHON_MINOR = 9;

export function buildPythonCandidates(
  platform: NodeJS.Platform = process.platform,
  envPython = process.env.VITALENS_PYTHON,
): PythonCommand[] {
  const list: PythonCommand[] = [];
  if (envPython && envPython.trim()) {
    list.push({ bin: envPython.trim(), prefixArgs: ['-I'] });
  }
  if (platform === 'win32') {
    list.push(
      { bin: 'py', prefixArgs: ['-3.12', '-I'] },
      { bin: 'py', prefixArgs: ['-3', '-I'] },
      { bin: 'python', prefixArgs: ['-I'] },
      { bin: 'python3', prefixArgs: ['-I'] },
    );
  } else {
    // macOS (darwin) & Linux
    list.push(
      { bin: 'python3', prefixArgs: ['-I'] },
      { bin: 'python', prefixArgs: ['-I'] },
    );
  }
  return list;
}

export function isSupportedPythonVersion(versionStr: string): boolean {
  const m = /^(\d+)\.(\d+)/.exec(versionStr.trim());
  if (!m) return false;
  const major = Number.parseInt(m[1], 10);
  const minor = Number.parseInt(m[2], 10);
  return major > MIN_PYTHON_MAJOR || (major === MIN_PYTHON_MAJOR && minor >= MIN_PYTHON_MINOR);
}

let resolvedPythonCmd: PythonCommand | null = null;
let resolvingPythonPromise: Promise<PythonCommand> | null = null;
let cachedPythonVersion = 'unknown';

export const CALCULATOR_DEFINITIONS: CalculatorDefinition[] = [
  {
    id: 'ckd_epi_2021',
    name: 'CKD-EPI 2021 Race-Free eGFR',
    shortName: 'CKD-EPI eGFR',
    category: 'Renal',
    description:
      'Estimates glomerular filtration rate (mL/min/1.73m²) using the 2021 race-free CKD-EPI creatinine equation and classifies KDIGO stage.',
    formulaText: '142 × min(Scr/κ,1)^α × max(Scr/κ,1)^(-1.200) × 0.9938^Age × (1.012 if female)',
    citationIds: [1, 2],
    inputs: [
      { key: 'creatinine_mg_dl', label: 'Serum Creatinine', type: 'number', unit: 'mg/dL', min: 0.2, max: 20, step: 0.01, defaultValue: 1.48, required: true },
      { key: 'age', label: 'Age', type: 'number', unit: 'years', min: 18, max: 110, step: 1, defaultValue: 62, required: true },
      {
        key: 'sex',
        label: 'Biological Sex',
        type: 'select',
        options: [
          { value: 'female', label: 'Female' },
          { value: 'male', label: 'Male' },
        ],
        defaultValue: 'female',
        required: true,
      },
    ],
  },
  {
    id: 'anion_gap',
    name: "Serum Anion Gap, Corrected AG & Winter's PaCO₂",
    shortName: 'Anion Gap / Winters',
    category: 'Acid-Base & Electrolytes',
    description:
      "Computes serum anion gap, Figge albumin-corrected anion gap, and Winter's expected PaCO₂ for metabolic acidosis compensation.",
    formulaText: 'AG = Na - (Cl + HCO₃); Corr AG = AG + 2.5(4.0 - Alb); PaCO₂ = 1.5·HCO₃ + 8 ± 2',
    citationIds: [1, 4],
    inputs: [
      { key: 'sodium', label: 'Sodium (Na⁺)', type: 'number', unit: 'mEq/L', min: 110, max: 175, step: 1, defaultValue: 138, required: true },
      { key: 'chloride', label: 'Chloride (Cl⁻)', type: 'number', unit: 'mEq/L', min: 70, max: 140, step: 1, defaultValue: 103, required: true },
      { key: 'bicarbonate', label: 'Bicarbonate (CO₂)', type: 'number', unit: 'mEq/L', min: 4, max: 45, step: 1, defaultValue: 21, required: true },
      { key: 'albumin', label: 'Serum Albumin', type: 'number', unit: 'g/dL', min: 1.0, max: 6.0, step: 0.1, defaultValue: 4.0, required: false },
    ],
  },
  {
    id: 'curb65',
    name: 'CURB-65 Pneumonia Severity Score',
    shortName: 'CURB-65',
    category: 'Pulmonary / Infectious',
    description:
      'Stratifies 30-day mortality risk and site-of-care disposition in community-acquired pneumonia (0–5 points).',
    formulaText: 'Confusion(+1) + BUN>19(+1) + RR≥30(+1) + BP<90/≤60(+1) + Age≥65(+1)',
    citationIds: [4, 5],
    inputs: [
      { key: 'confusion', label: 'New Confusion (AMTS ≤ 8)', type: 'boolean', defaultValue: false, required: true },
      { key: 'bun_mg_dl', label: 'BUN', type: 'number', unit: 'mg/dL', min: 2, max: 150, step: 1, defaultValue: 24, required: true },
      { key: 'respiratory_rate', label: 'Respiratory Rate', type: 'number', unit: 'breaths/min', min: 6, max: 60, step: 1, defaultValue: 24, required: true },
      { key: 'systolic_bp', label: 'Systolic BP', type: 'number', unit: 'mmHg', min: 50, max: 250, step: 1, defaultValue: 108, required: true },
      { key: 'diastolic_bp', label: 'Diastolic BP', type: 'number', unit: 'mmHg', min: 30, max: 150, step: 1, defaultValue: 68, required: true },
      { key: 'age', label: 'Age', type: 'number', unit: 'years', min: 18, max: 110, step: 1, defaultValue: 54, required: true },
    ],
  },
  {
    id: 'cha2ds2_vasc',
    name: 'CHA₂DS₂-VASc Stroke Risk Score',
    shortName: 'CHA₂DS₂-VASc',
    category: 'Cardiology',
    description:
      'Estimates annual ischemic stroke risk and anticoagulation threshold in non-valvular atrial fibrillation (0–9 points).',
    formulaText: 'CHF(+1) + HTN(+1) + Age≥75(+2)/65-74(+1) + DM(+1) + Stroke/TIA(+2) + Vascular(+1) + Female(+1)',
    citationIds: [9],
    inputs: [
      { key: 'chf', label: 'Congestive Heart Failure', type: 'boolean', defaultValue: false, required: true },
      { key: 'hypertension', label: 'Hypertension', type: 'boolean', defaultValue: true, required: true },
      { key: 'age', label: 'Age', type: 'number', unit: 'years', min: 18, max: 110, step: 1, defaultValue: 62, required: true },
      { key: 'diabetes', label: 'Diabetes Mellitus', type: 'boolean', defaultValue: true, required: true },
      { key: 'stroke_tia_te', label: 'Prior Stroke / TIA / Thromboembolism', type: 'boolean', defaultValue: false, required: true },
      { key: 'vascular_disease', label: 'Vascular Disease (MI, PAD, Aortic Plaque)', type: 'boolean', defaultValue: false, required: true },
      {
        key: 'sex',
        label: 'Biological Sex',
        type: 'select',
        options: [
          { value: 'female', label: 'Female' },
          { value: 'male', label: 'Male' },
        ],
        defaultValue: 'female',
        required: true,
      },
    ],
  },
  {
    id: 'bmi_bsa',
    name: 'BMI & Mosteller Body Surface Area',
    shortName: 'BMI & BSA',
    category: 'Anthropometrics',
    description: 'Calculates Body Mass Index (kg/m²) and Mosteller Body Surface Area (m²).',
    formulaText: 'BMI = kg / m²; BSA = sqrt(cm × kg / 3600)',
    citationIds: [2, 8],
    inputs: [
      { key: 'weight_kg', label: 'Weight', type: 'number', unit: 'kg', min: 20, max: 300, step: 0.5, defaultValue: 74, required: true },
      { key: 'height_cm', label: 'Height', type: 'number', unit: 'cm', min: 100, max: 230, step: 0.5, defaultValue: 164, required: true },
    ],
  },
  {
    id: 'corrected_calcium',
    name: 'Payne Albumin-Corrected Calcium',
    shortName: 'Corrected Ca',
    category: 'Acid-Base & Electrolytes',
    description: 'Adjusts total serum calcium for hypo- or hyperalbuminemia.',
    formulaText: 'Corrected Ca = Measured Ca + 0.8 × (4.0 - Albumin)',
    citationIds: [1, 10],
    inputs: [
      { key: 'calcium_mg_dl', label: 'Total Serum Calcium', type: 'number', unit: 'mg/dL', min: 4.0, max: 18.0, step: 0.1, defaultValue: 9.2, required: true },
      { key: 'albumin_g_dl', label: 'Serum Albumin', type: 'number', unit: 'g/dL', min: 1.0, max: 6.0, step: 0.1, defaultValue: 4.0, required: true },
    ],
  },
  {
    id: 'meld_na',
    name: 'MELD-Na Liver Severity Score',
    shortName: 'MELD-Na',
    category: 'Hepatology',
    description: 'OPTN/UNOS MELD-Na score predicting 90-day mortality in chronic liver disease (6–40).',
    formulaText: 'MELD(i) = 3.78·ln(Bili) + 11.2·ln(INR) + 9.57·ln(Cr) + 6.43 + Na adjustment if >11',
    citationIds: [11],
    inputs: [
      { key: 'bilirubin_mg_dl', label: 'Total Bilirubin', type: 'number', unit: 'mg/dL', min: 0.1, max: 40, step: 0.1, defaultValue: 1.0, required: true },
      { key: 'inr', label: 'INR', type: 'number', min: 0.8, max: 10, step: 0.1, defaultValue: 1.1, required: true },
      { key: 'creatinine_mg_dl', label: 'Serum Creatinine', type: 'number', unit: 'mg/dL', min: 0.2, max: 10, step: 0.05, defaultValue: 1.0, required: true },
      { key: 'sodium_meq_l', label: 'Serum Sodium', type: 'number', unit: 'mEq/L', min: 115, max: 155, step: 1, defaultValue: 137, required: true },
      { key: 'dialysis_twice_past_week', label: 'Dialysis ≥2× in past week', type: 'boolean', defaultValue: false, required: false },
    ],
  },
  {
    id: 'lipid_ratios',
    name: 'Non-HDL Cholesterol & Lipid Ratios',
    shortName: 'Lipid Ratios',
    category: 'Cardiometabolic',
    description: 'Computes Non-HDL cholesterol (apoB proxy), TC/HDL ratio, and TG/HDL insulin-resistance ratio.',
    formulaText: 'Non-HDL = TC - HDL; TC/HDL = TC / HDL; TG/HDL = TG / HDL',
    citationIds: [8, 7],
    inputs: [
      { key: 'total_cholesterol', label: 'Total Cholesterol', type: 'number', unit: 'mg/dL', min: 80, max: 500, step: 1, defaultValue: 257, required: true },
      { key: 'hdl', label: 'HDL Cholesterol', type: 'number', unit: 'mg/dL', min: 15, max: 150, step: 1, defaultValue: 46, required: true },
      { key: 'triglycerides', label: 'Triglycerides', type: 'number', unit: 'mg/dL', min: 30, max: 1500, step: 1, defaultValue: 214, required: true },
      { key: 'ldl', label: 'LDL Cholesterol (optional)', type: 'number', unit: 'mg/dL', min: 20, max: 400, step: 1, defaultValue: 168, required: false },
    ],
  },
  {
    id: 'wells_dvt',
    name: 'Wells Score for Deep Vein Thrombosis',
    shortName: 'Wells DVT',
    category: 'Hematology / Vascular',
    description: 'Pre-test clinical probability score for lower-extremity deep vein thrombosis (-2 to 9 points).',
    formulaText: 'Sum of 9 clinical risk criteria (+1 each) minus 2 if alternative diagnosis equally likely',
    citationIds: [12],
    inputs: [
      { key: 'active_cancer', label: 'Active Cancer', type: 'boolean', defaultValue: false, required: false },
      { key: 'paralysis_paresis_immobilization', label: 'Paralysis / Paresis / Immobilization', type: 'boolean', defaultValue: false, required: false },
      { key: 'bedridden_or_major_surgery', label: 'Bedridden >3d or Major Surgery (<12w)', type: 'boolean', defaultValue: false, required: false },
      { key: 'localized_tenderness_deep_venous', label: 'Localized Deep Venous Tenderness', type: 'boolean', defaultValue: false, required: false },
      { key: 'entire_leg_swollen', label: 'Entire Leg Swollen', type: 'boolean', defaultValue: false, required: false },
      { key: 'calf_swelling_gt_3cm', label: 'Calf Swelling >3 cm vs Asymptomatic Leg', type: 'boolean', defaultValue: false, required: false },
      { key: 'pitting_edema_symptomatic_leg', label: 'Pitting Edema (Symptomatic Leg)', type: 'boolean', defaultValue: false, required: false },
      { key: 'collateral_superficial_veins', label: 'Collateral Superficial Veins', type: 'boolean', defaultValue: false, required: false },
      { key: 'previous_dvt', label: 'Previously Documented DVT', type: 'boolean', defaultValue: false, required: false },
      { key: 'alternative_diagnosis_likely', label: 'Alternative Diagnosis At Least As Likely (-2)', type: 'boolean', defaultValue: false, required: false },
    ],
  },
  {
    id: 'homa_ir',
    name: 'HOMA-IR Insulin Resistance Index',
    shortName: 'HOMA-IR',
    category: 'Cardiometabolic',
    description: 'Homeostatic Model Assessment of Insulin Resistance from fasting glucose and insulin.',
    formulaText: 'HOMA-IR = (Fasting Glucose [mg/dL] × Fasting Insulin [µIU/mL]) / 405',
    citationIds: [2, 8],
    inputs: [
      { key: 'fasting_glucose_mg_dl', label: 'Fasting Glucose', type: 'number', unit: 'mg/dL', min: 40, max: 600, step: 1, defaultValue: 186, required: true },
      { key: 'fasting_insulin_uiu_ml', label: 'Fasting Insulin', type: 'number', unit: 'µIU/mL', min: 1, max: 150, step: 0.5, defaultValue: 16, required: true },
    ],
  },
];

function invokePythonOnce(cmd: PythonCommand, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      cmd.bin,
      [...cmd.prefixArgs, SANDBOX_SCRIPT_PATH],
      {
        timeout: SANDBOX_TIMEOUT_MS,
        maxBuffer: 256 * 1024,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(`Python sandbox invocation failed (${cmd.bin}): ${err.message}${stderr ? ` | ${stderr.trim()}` : ''}`));
          return;
        }
        try {
          const parsed = JSON.parse(stdout.trim()) as Record<string, unknown>;
          resolve(parsed);
        } catch (parseErr) {
          reject(new Error(`Malformed sandbox JSON output: ${(parseErr as Error).message} | raw=${stdout.slice(0, 200)}`));
        }
      },
    );

    if (child.stdin) {
      child.stdin.write(JSON.stringify(payload));
      child.stdin.end();
    }
  });
}

async function resolveWorkingPython(): Promise<PythonCommand> {
  if (resolvedPythonCmd) {
    return resolvedPythonCmd;
  }
  if (resolvingPythonPromise) {
    return resolvingPythonPromise;
  }

  resolvingPythonPromise = (async () => {
    const candidates = buildPythonCandidates();
    const errors: string[] = [];
    for (const candidate of candidates) {
      try {
        const ping = await invokePythonOnce(candidate, { action: 'ping' });
        const version = typeof ping.pythonVersion === 'string' ? ping.pythonVersion : '';
        if (ping.ok && isSupportedPythonVersion(version)) {
          resolvedPythonCmd = candidate;
          cachedPythonVersion = version;
          return candidate;
        }
        errors.push(
          `${candidate.bin} ${candidate.prefixArgs.join(' ')}: unsupported Python version "${version || 'unknown'}" (requires >= ${MIN_PYTHON_MAJOR}.${MIN_PYTHON_MINOR})`,
        );
      } catch (err) {
        errors.push((err as Error).message);
      }
    }
    throw new Error(
      `No working Python >= ${MIN_PYTHON_MAJOR}.${MIN_PYTHON_MINOR} runtime found for clinical sandbox: ${errors.join(' ; ')}`,
    );
  })();

  try {
    return await resolvingPythonPromise;
  } finally {
    resolvingPythonPromise = null;
  }
}

async function runSandboxPayload(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const cmd = await resolveWorkingPython();
  return invokePythonOnce(cmd, payload);
}

export async function probePythonSandbox(): Promise<{ available: boolean; version: string }> {
  try {
    const res = await runSandboxPayload({ action: 'ping' });
    if (res.ok && typeof res.pythonVersion === 'string') {
      cachedPythonVersion = res.pythonVersion;
      return { available: true, version: cachedPythonVersion };
    }
    return { available: false, version: 'unavailable' };
  } catch {
    return { available: false, version: 'unavailable' };
  }
}

export function getCachedPythonVersion(): string {
  return cachedPythonVersion;
}

export async function runClinicalCalculator(
  calculatorId: CalculatorId,
  inputs: Record<string, number | boolean | string>,
): Promise<CalculatorResult> {
  const started = Date.now();
  const res = await runSandboxPayload({
    action: 'calculate',
    calculatorId,
    inputs,
  });
  const executionMs = Math.max(1, Date.now() - started);

  if (!res.ok || !res.result) {
    throw new Error(typeof res.error === 'string' ? res.error : `Calculator ${calculatorId} failed.`);
  }

  const result = res.result as Omit<CalculatorResult, 'executionMs'>;
  return {
    ...result,
    sandboxVerified: true,
    executionMs,
  };
}

export async function evalSafeClinicalExpression(
  expression: string,
  variables: Record<string, number> = {},
): Promise<ExpressionEvalResult> {
  const started = Date.now();
  const res = await runSandboxPayload({
    action: 'eval_expression',
    expression,
    variables,
  });
  const executionMs = Math.max(1, Date.now() - started);

  if (!res.ok) {
    return {
      ok: false,
      expression,
      variables,
      error: typeof res.error === 'string' ? res.error : 'Expression rejected by sandbox.',
      sandboxVerified: false,
      executionMs,
    };
  }

  return {
    ok: true,
    expression,
    variables,
    value: typeof res.value === 'number' ? res.value : Number(res.value),
    formatted: typeof res.formatted === 'string' ? res.formatted : String(res.value),
    sandboxVerified: true,
    executionMs,
  };
}
