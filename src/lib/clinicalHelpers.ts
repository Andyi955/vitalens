import type {
  CalculatorDefinition,
  CalculatorId,
  OrganId,
  PatientCaseBundle,
  SeverityLevel,
} from '@shared/types';

export const ORGAN_ORDER: OrganId[] = [
  'brain',
  'lungs',
  'heart',
  'liver',
  'kidneys',
  'vascular',
  'skin',
];

export const ORGAN_META: Record<
  OrganId,
  { label: string; shortLabel: string; system: string }
> = {
  brain: { label: 'Brain & Neuro/Endocrine', shortLabel: 'Brain', system: 'Neurologic & Thyroid Axis' },
  lungs: { label: 'Lungs & Airways', shortLabel: 'Lungs', system: 'Pulmonary System' },
  heart: { label: 'Heart', shortLabel: 'Heart', system: 'Cardiac System' },
  liver: { label: 'Liver & Biliary', shortLabel: 'Liver', system: 'Hepatobiliary System' },
  kidneys: { label: 'Kidneys & Renal', shortLabel: 'Kidneys', system: 'Renal & Electrolytes' },
  vascular: { label: 'Vascular & Metabolic', shortLabel: 'Vascular', system: 'Arterial & Metabolic Axis' },
  skin: { label: 'Skin & Dermis', shortLabel: 'Skin', system: 'Integumentary System' },
};

export function severityHex(severity: SeverityLevel): string {
  switch (severity) {
    case 'alert':
      return '#F43F5E';
    case 'watch':
      return '#F59E0B';
    default:
      return '#10B981';
  }
}

export function severityBadgeClass(severity: SeverityLevel): string {
  switch (severity) {
    case 'alert':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/35';
    case 'watch':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/35';
    default:
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
  }
}

export function severityDotClass(severity: SeverityLevel): string {
  switch (severity) {
    case 'alert':
      return 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.8)]';
    case 'watch':
      return 'bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.75)]';
    default:
      return 'bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.6)]';
  }
}

export function interactionSeverityClass(severity: 'high' | 'moderate' | 'low'): string {
  switch (severity) {
    case 'high':
      return 'border-rose-500/40 bg-rose-500/[0.08] text-rose-100';
    case 'moderate':
      return 'border-amber-500/40 bg-amber-500/[0.08] text-amber-100';
    default:
      return 'border-teal-500/35 bg-teal-500/[0.07] text-teal-100';
  }
}

export function shortCaseLabel(id: string, name: string, specialtyTag: string): string {
  if (id === 'elena-vance') return 'Elena · Renal/Meds';
  if (id === 'marcus-chen') return 'Marcus · Chest X-Ray';
  if (id === 'priya-nair') return 'Priya · Derm/Lipids';
  const first = name.split(/\s+/)[0] || name;
  const tag = specialtyTag.split(/[·,]/)[0]?.trim() || 'Local Case';
  return `${first} · ${tag.slice(0, 14)}`;
}

/**
 * Auto-preload calculator inputs from the active patient's FHIR demographics,
 * latest observations, and active conditions.
 */
export function buildPreloadedCalculatorInputs(
  def: CalculatorDefinition,
  bundle: PatientCaseBundle | null,
): Record<string, number | boolean | string> {
  const result: Record<string, number | boolean | string> = {};
  for (const input of def.inputs) {
    result[input.key] = input.defaultValue;
  }
  if (!bundle) return result;

  const { patient, latestLabs, conditions } = bundle;
  const labVal = (code: string): number | undefined => latestLabs[code]?.value;
  const hasCond = (regex: RegExp): boolean =>
    conditions.some((c) => c.clinicalStatus === 'active' && regex.test(`${c.display} ${c.code}`));

  const assignIfNum = (key: string, val: number | undefined) => {
    if (val !== undefined && Number.isFinite(val) && key in result) {
      result[key] = val;
    }
  };

  if ('age' in result) result.age = patient.age;
  if ('sex' in result) result.sex = patient.sex;
  if ('weight_kg' in result) result.weight_kg = patient.weightKg;
  if ('height_cm' in result) result.height_cm = patient.heightCm;

  const id: CalculatorId = def.id;
  switch (id) {
    case 'ckd_epi_2021':
      assignIfNum('creatinine_mg_dl', labVal('creatinine'));
      break;
    case 'anion_gap':
      assignIfNum('sodium', labVal('sodium'));
      assignIfNum('chloride', labVal('chloride'));
      assignIfNum('bicarbonate', labVal('bicarbonate'));
      assignIfNum('albumin', labVal('albumin'));
      break;
    case 'curb65':
      assignIfNum('bun_mg_dl', labVal('bun'));
      assignIfNum('respiratory_rate', labVal('respiratory_rate'));
      assignIfNum('systolic_bp', labVal('systolic_bp'));
      assignIfNum('diastolic_bp', labVal('diastolic_bp'));
      result.confusion = hasCond(/confusion|delirium|encephalopathy/i);
      break;
    case 'cha2ds2_vasc':
      result.chf = hasCond(/heart failure|chf|hfref/i);
      result.hypertension = hasCond(/hypertension|i10/i);
      result.diabetes = hasCond(/diabetes|e11|e10/i);
      result.stroke_tia_te = hasCond(/stroke|tia|cva/i);
      result.vascular_disease = hasCond(/coronary|pad|myocardial|vascular/i);
      break;
    case 'corrected_calcium':
      assignIfNum('calcium_mg_dl', labVal('calcium'));
      assignIfNum('albumin_g_dl', labVal('albumin'));
      break;
    case 'meld_na':
      assignIfNum('bilirubin_mg_dl', labVal('bilirubin'));
      assignIfNum('inr', labVal('inr'));
      assignIfNum('creatinine_mg_dl', labVal('creatinine'));
      assignIfNum('sodium_meq_l', labVal('sodium'));
      break;
    case 'lipid_ratios':
      assignIfNum('total_cholesterol', labVal('total_cholesterol'));
      assignIfNum('hdl', labVal('hdl'));
      assignIfNum('triglycerides', labVal('triglycerides'));
      assignIfNum('ldl', labVal('ldl'));
      break;
    case 'homa_ir':
      assignIfNum('fasting_glucose_mg_dl', labVal('glucose'));
      assignIfNum('fasting_insulin_uiu_ml', labVal('fasting_insulin'));
      break;
    default:
      break;
  }

  return result;
}

export const QUICK_LAB_PRESETS: Array<{
  code: string;
  display: string;
  unit: string;
  organ: OrganId;
  referenceLow?: number;
  referenceHigh?: number;
  placeholder: string;
}> = [
  { code: 'egfr', display: 'eGFR (CKD-EPI)', unit: 'mL/min/1.73m²', organ: 'kidneys', referenceLow: 60, placeholder: '39.8' },
  { code: 'creatinine', display: 'Serum Creatinine', unit: 'mg/dL', organ: 'kidneys', referenceLow: 0.55, referenceHigh: 1.02, placeholder: '1.48' },
  { code: 'potassium', display: 'Serum Potassium (K⁺)', unit: 'mEq/L', organ: 'kidneys', referenceLow: 3.5, referenceHigh: 5.1, placeholder: '5.3' },
  { code: 'hba1c', display: 'Hemoglobin A1c', unit: '%', organ: 'vascular', referenceLow: 4.0, referenceHigh: 5.6, placeholder: '8.4' },
  { code: 'uacr', display: 'Urine ACR (UACR)', unit: 'mg/g', organ: 'kidneys', referenceHigh: 30, placeholder: '142' },
  { code: 'spo2', display: 'Pulse Oximetry (SpO₂)', unit: '%', organ: 'lungs', referenceLow: 95, referenceHigh: 100, placeholder: '93' },
  { code: 'ldl', display: 'LDL Cholesterol', unit: 'mg/dL', organ: 'vascular', referenceHigh: 100, placeholder: '168' },
  { code: 'tsh', display: 'TSH', unit: 'mIU/L', organ: 'brain', referenceLow: 0.4, referenceHigh: 4.5, placeholder: '8.9' },
  { code: 'systolic_bp', display: 'Systolic BP', unit: 'mmHg', organ: 'heart', referenceLow: 90, referenceHigh: 129, placeholder: '138' },
];
