import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AddObservationRequest,
  CaseImageMetadata,
  ClinicalNoteEntry,
  FhirCondition,
  FhirMedicationStatement,
  FhirObservation,
  FhirPatient,
  LabTrendSeries,
  OrganId,
  OrganStatusLink,
  PatientCaseBundle,
  PatientSummary,
  SeverityLevel,
  UploadCaseRequest,
  UploadCaseResponse,
} from '../src/shared/types.js';
import { checkMedInteractions } from './guidelines.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const UPLOADS_DIR = path.resolve(__dirname, '..', 'data', 'user-uploads');

interface InternalPatientRecord {
  patient: FhirPatient;
  specialtyTag: string;
  clinicalHeadline: string;
  chiefComplaint: string;
  conditions: FhirCondition[];
  medications: FhirMedicationStatement[];
  observations: FhirObservation[];
  baseOrganStatuses: OrganStatusLink[];
  images: CaseImageMetadata[];
  defaultImageId?: string;
  clinicalNotes: ClinicalNoteEntry[];
  suggestedPrompts: {
    patient: string[];
    clinician: string[];
  };
  recommendedCalculators: PatientCaseBundle['recommendedCalculators'];
  isCustom?: boolean;
}

interface LabMeta {
  code: string;
  loinc: string;
  display: string;
  unit: string;
  category: 'laboratory' | 'vital-signs';
  referenceLow?: number;
  referenceHigh?: number;
  organ?: OrganId;
}

const LAB_CATALOG: Record<string, LabMeta> = {
  egfr: { code: 'egfr', loinc: '98979-8', display: 'eGFR (CKD-EPI 2021)', unit: 'mL/min/1.73m²', category: 'laboratory', referenceLow: 60, organ: 'kidneys' },
  creatinine: { code: 'creatinine', loinc: '2160-0', display: 'Serum Creatinine', unit: 'mg/dL', category: 'laboratory', referenceLow: 0.55, referenceHigh: 1.02, organ: 'kidneys' },
  potassium: { code: 'potassium', loinc: '2823-3', display: 'Serum Potassium (K⁺)', unit: 'mEq/L', category: 'laboratory', referenceLow: 3.5, referenceHigh: 5.1, organ: 'kidneys' },
  hba1c: { code: 'hba1c', loinc: '4548-4', display: 'Hemoglobin A1c', unit: '%', category: 'laboratory', referenceLow: 4.0, referenceHigh: 5.6, organ: 'vascular' },
  uacr: { code: 'uacr', loinc: '9318-7', display: 'Urine Albumin/Creatinine Ratio (UACR)', unit: 'mg/g', category: 'laboratory', referenceHigh: 30, organ: 'kidneys' },
  glucose: { code: 'glucose', loinc: '1558-6', display: 'Fasting Glucose', unit: 'mg/dL', category: 'laboratory', referenceLow: 70, referenceHigh: 99, organ: 'vascular' },
  bicarbonate: { code: 'bicarbonate', loinc: '2028-9', display: 'Carbon Dioxide (CO₂ / Bicarb)', unit: 'mEq/L', category: 'laboratory', referenceLow: 22, referenceHigh: 29, organ: 'kidneys' },
  sodium: { code: 'sodium', loinc: '2951-2', display: 'Serum Sodium (Na⁺)', unit: 'mEq/L', category: 'laboratory', referenceLow: 136, referenceHigh: 145, organ: 'kidneys' },
  chloride: { code: 'chloride', loinc: '2075-0', display: 'Serum Chloride (Cl⁻)', unit: 'mEq/L', category: 'laboratory', referenceLow: 98, referenceHigh: 107, organ: 'kidneys' },
  bun: { code: 'bun', loinc: '3094-0', display: 'Blood Urea Nitrogen (BUN)', unit: 'mg/dL', category: 'laboratory', referenceLow: 7, referenceHigh: 20, organ: 'kidneys' },
  calcium: { code: 'calcium', loinc: '17861-6', display: 'Serum Calcium', unit: 'mg/dL', category: 'laboratory', referenceLow: 8.6, referenceHigh: 10.2, organ: 'kidneys' },
  albumin: { code: 'albumin', loinc: '1751-7', display: 'Serum Albumin', unit: 'g/dL', category: 'laboratory', referenceLow: 3.5, referenceHigh: 5.0, organ: 'liver' },
  fasting_insulin: { code: 'fasting_insulin', loinc: '20448-7', display: 'Fasting Insulin', unit: 'µIU/mL', category: 'laboratory', referenceLow: 2.6, referenceHigh: 24.9, organ: 'vascular' },
  spo2: { code: 'spo2', loinc: '59408-5', display: 'Pulse Oximetry (SpO₂)', unit: '%', category: 'vital-signs', referenceLow: 95, referenceHigh: 100, organ: 'lungs' },
  respiratory_rate: { code: 'respiratory_rate', loinc: '9279-1', display: 'Respiratory Rate', unit: '/min', category: 'vital-signs', referenceLow: 12, referenceHigh: 20, organ: 'lungs' },
  systolic_bp: { code: 'systolic_bp', loinc: '8480-6', display: 'Systolic Blood Pressure', unit: 'mmHg', category: 'vital-signs', referenceLow: 90, referenceHigh: 129, organ: 'heart' },
  diastolic_bp: { code: 'diastolic_bp', loinc: '8462-4', display: 'Diastolic Blood Pressure', unit: 'mmHg', category: 'vital-signs', referenceLow: 60, referenceHigh: 84, organ: 'heart' },
  heart_rate: { code: 'heart_rate', loinc: '8867-4', display: 'Heart Rate', unit: 'bpm', category: 'vital-signs', referenceLow: 60, referenceHigh: 100, organ: 'heart' },
  temperature_c: { code: 'temperature_c', loinc: '8310-5', display: 'Body Temperature', unit: '°C', category: 'vital-signs', referenceLow: 36.1, referenceHigh: 37.5, organ: 'lungs' },
  wbc: { code: 'wbc', loinc: '6690-2', display: 'White Blood Cell Count (WBC)', unit: '10³/µL', category: 'laboratory', referenceLow: 4.5, referenceHigh: 11.0, organ: 'lungs' },
  crp: { code: 'crp', loinc: '1988-5', display: 'C-Reactive Protein (CRP)', unit: 'mg/L', category: 'laboratory', referenceHigh: 5.0, organ: 'lungs' },
  procalcitonin: { code: 'procalcitonin', loinc: '33959-8', display: 'Procalcitonin', unit: 'ng/mL', category: 'laboratory', referenceHigh: 0.1, organ: 'lungs' },
  tsh: { code: 'tsh', loinc: '3016-3', display: 'Thyroid-Stimulating Hormone (TSH)', unit: 'mIU/L', category: 'laboratory', referenceLow: 0.4, referenceHigh: 4.5, organ: 'brain' },
  free_t4: { code: 'free_t4', loinc: '3024-7', display: 'Free Thyroxine (Free T4)', unit: 'ng/dL', category: 'laboratory', referenceLow: 0.82, referenceHigh: 1.77, organ: 'brain' },
  ldl: { code: 'ldl', loinc: '13457-7', display: 'LDL Cholesterol', unit: 'mg/dL', category: 'laboratory', referenceHigh: 100, organ: 'vascular' },
  hdl: { code: 'hdl', loinc: '2085-9', display: 'HDL Cholesterol', unit: 'mg/dL', category: 'laboratory', referenceLow: 50, organ: 'vascular' },
  triglycerides: { code: 'triglycerides', loinc: '2571-8', display: 'Triglycerides', unit: 'mg/dL', category: 'laboratory', referenceHigh: 150, organ: 'vascular' },
  total_cholesterol: { code: 'total_cholesterol', loinc: '2093-3', display: 'Total Cholesterol', unit: 'mg/dL', category: 'laboratory', referenceHigh: 200, organ: 'vascular' },
};

function computeFlag(value: number, low?: number, high?: number): 'H' | 'L' | 'N' {
  if (high !== undefined && value > high) return 'H';
  if (low !== undefined && value < low) return 'L';
  return 'N';
}

function makeSeries(
  patientKey: string,
  code: string,
  dates: string[],
  values: number[],
  overrideMeta?: Partial<LabMeta>,
): FhirObservation[] {
  const base = LAB_CATALOG[code] ?? {
    code,
    loinc: '0000-0',
    display: code.toUpperCase(),
    unit: '',
    category: 'laboratory' as const,
  };
  const meta: LabMeta = { ...base, ...overrideMeta };
  return dates.map((date, idx) => {
    const val = values[idx];
    return {
      resourceType: 'Observation',
      id: `${patientKey}-${code}-${date}`,
      code: meta.code,
      loinc: meta.loinc,
      display: meta.display,
      category: meta.category,
      value: val,
      unit: meta.unit,
      referenceLow: meta.referenceLow,
      referenceHigh: meta.referenceHigh,
      flag: computeFlag(val, meta.referenceLow, meta.referenceHigh),
      effectiveDateTime: date,
      organ: meta.organ,
    };
  });
}

function buildSeedPatients(): Map<string, InternalPatientRecord> {
  const map = new Map<string, InternalPatientRecord>();

  // -------------------------------------------------------------------------
  // Case 1: Elena Vance (62F, DOB 1963-11-04) — Renal, Metabolic & Medication Safety
  // Exact CKD-EPI 2021 eGFR computed per-date using Elena's exact age on each draw:
  //   2023-04-12 (age 59, Scr 0.94) -> 69.9 | 2023-10-19 (age 59, Scr 1.04) -> 61.9
  //   2024-05-08 (age 60, Scr 1.15) -> 54.5 | 2024-11-21 (age 61, Scr 1.26) -> 48.6
  //   2025-07-14 (age 61, Scr 1.38) -> 43.5 | 2026-03-18 (age 62, Scr 1.48) -> 39.8
  // -------------------------------------------------------------------------
  const elenaDates = ['2023-04-12', '2023-10-19', '2024-05-08', '2024-11-21', '2025-07-14', '2026-03-18'];
  const elenaObs: FhirObservation[] = [
    ...makeSeries('elena', 'egfr', elenaDates, [69.9, 61.9, 54.5, 48.6, 43.5, 39.8]),
    ...makeSeries('elena', 'creatinine', elenaDates, [0.94, 1.04, 1.15, 1.26, 1.38, 1.48]),
    ...makeSeries('elena', 'potassium', elenaDates, [4.3, 4.4, 4.6, 4.8, 5.0, 5.3]),
    ...makeSeries('elena', 'hba1c', elenaDates, [6.9, 7.1, 7.4, 7.8, 8.1, 8.4]),
    ...makeSeries('elena', 'uacr', elenaDates, [22, 34, 52, 78, 108, 142]),
    ...makeSeries('elena', 'glucose', elenaDates, [128, 136, 148, 160, 174, 186]),
    ...makeSeries('elena', 'bicarbonate', elenaDates, [25, 25, 24, 23, 22, 21]),
    ...makeSeries('elena', 'bun', ['2025-07-14', '2026-03-18'], [23, 28]),
    ...makeSeries('elena', 'sodium', ['2026-03-18'], [138]),
    ...makeSeries('elena', 'chloride', ['2026-03-18'], [103]),
    ...makeSeries('elena', 'calcium', ['2026-03-18'], [9.2]),
    ...makeSeries('elena', 'albumin', ['2026-03-18'], [4.0]),
    ...makeSeries('elena', 'fasting_insulin', ['2026-03-18'], [17.5]),
    ...makeSeries('elena', 'systolic_bp', ['2025-07-14', '2026-03-18'], [136, 142]),
    ...makeSeries('elena', 'diastolic_bp', ['2025-07-14', '2026-03-18'], [82, 86]),
  ];

  map.set('elena-vance', {
    patient: {
      resourceType: 'Patient',
      id: 'elena-vance',
      mrn: 'VL-88412-EV',
      name: 'Elena Vance',
      sex: 'female',
      age: 62,
      birthDate: '1963-11-04',
      heightCm: 164,
      weightKg: 78,
      smokingStatus: 'Never smoker',
      allergies: ['Penicillin (mild rash)'],
    },
    specialtyTag: 'Renal · Metabolic · Medication Safety',
    clinicalHeadline: 'Progressive CKD Stage G3b + Hyperkalemia (K⁺ 5.3) + Triple-Whammy OTC Ibuprofen Risk',
    chiefComplaint:
      'Routine 6-month diabetes and kidney follow-up; reports worsening right knee ache managed with OTC ibuprofen 600mg TID for the past 3 months.',
    conditions: [
      { resourceType: 'Condition', id: 'cond-ev-1', code: 'N18.32', display: 'Chronic Kidney Disease, Stage 3b (G3bA2)', clinicalStatus: 'active', onsetDate: '2024-05-08', organ: 'kidneys', severity: 'alert' },
      { resourceType: 'Condition', id: 'cond-ev-2', code: 'E11.22', display: 'Type 2 Diabetes Mellitus with Diabetic Nephropathy', clinicalStatus: 'active', onsetDate: '2019-03-10', organ: 'vascular', severity: 'watch' },
      { resourceType: 'Condition', id: 'cond-ev-3', code: 'I10', display: 'Essential Hypertension', clinicalStatus: 'active', onsetDate: '2017-08-22', organ: 'heart', severity: 'watch' },
      { resourceType: 'Condition', id: 'cond-ev-4', code: 'M17.11', display: 'Right Knee Osteoarthritis (managing with OTC NSAID)', clinicalStatus: 'active', onsetDate: '2025-12-01', organ: 'vascular', severity: 'watch' },
    ],
    medications: [
      {
        resourceType: 'MedicationStatement',
        id: 'med-ev-1',
        name: 'Metformin',
        genericName: 'metformin',
        drugClass: 'Biguanide',
        dosage: '1000 mg',
        frequency: 'BID (2000 mg/day)',
        timing: 'With breakfast & dinner',
        route: 'oral',
        status: 'active',
        startDate: '2019-03-10',
        indication: 'Type 2 Diabetes Mellitus',
      },
      {
        resourceType: 'MedicationStatement',
        id: 'med-ev-2',
        name: 'Lisinopril',
        genericName: 'lisinopril',
        drugClass: 'ACE Inhibitor',
        dosage: '20 mg',
        frequency: 'daily',
        timing: 'Morning',
        route: 'oral',
        status: 'active',
        startDate: '2018-02-14',
        indication: 'Hypertension & diabetic nephropathy protection',
      },
      {
        resourceType: 'MedicationStatement',
        id: 'med-ev-3',
        name: 'Ibuprofen (OTC)',
        genericName: 'ibuprofen',
        drugClass: 'NSAID',
        dosage: '600 mg',
        frequency: 'TID (1800 mg/day)',
        timing: 'For knee osteoarthritis pain',
        route: 'oral',
        status: 'active',
        isOtc: true,
        startDate: '2025-12-15',
        indication: 'OTC self-treatment for knee pain',
      },
      {
        resourceType: 'MedicationStatement',
        id: 'med-ev-4',
        name: 'Atorvastatin',
        genericName: 'atorvastatin',
        drugClass: 'Statin',
        dosage: '20 mg',
        frequency: 'daily',
        timing: 'Evening',
        route: 'oral',
        status: 'active',
        startDate: '2020-06-01',
        indication: 'Cardiovascular risk reduction',
      },
    ],
    observations: elenaObs,
    baseOrganStatuses: [
      {
        organ: 'kidneys',
        severity: 'alert',
        summary: 'eGFR declined 69.9 → 39.8 (Stage G3b), Cr 1.48 H, UACR 142 H, K⁺ 5.3 H, CO₂ 21 L — Triple-Whammy NSAID+ACE-I hazard.',
        linkedLabCodes: ['egfr', 'creatinine', 'potassium', 'uacr', 'bicarbonate', 'bun'],
        linkedConditionIds: ['cond-ev-1'],
      },
      {
        organ: 'vascular',
        severity: 'watch',
        summary: 'HbA1c climbed 6.9% → 8.4% and fasting glucose 186 mg/dL, driving progressive diabetic microvascular injury.',
        linkedLabCodes: ['hba1c', 'glucose', 'fasting_insulin'],
        linkedConditionIds: ['cond-ev-2'],
      },
      {
        organ: 'heart',
        severity: 'watch',
        summary: 'Mild hyperkalemia (K⁺ 5.3 mEq/L) + BP 142/86 mmHg; elevated cardiorenal risk requiring K⁺ & ECG vigilance if K⁺ rises.',
        linkedLabCodes: ['potassium', 'systolic_bp', 'diastolic_bp'],
        linkedConditionIds: ['cond-ev-3'],
      },
      {
        organ: 'liver',
        severity: 'normal',
        summary: 'Hepatic transaminases (AST 22, ALT 24), bilirubin (0.6), and albumin (4.0) are within normal limits.',
        linkedLabCodes: ['albumin'],
        linkedConditionIds: [],
      },
    ],
    images: [
      {
        id: 'img-elena-lab',
        title: 'CMP + HbA1c + Urine ACR Lab Report (2026-03-18)',
        modality: 'lab-scan',
        url: '/cases/case-lab-panel.png',
        width: 1024,
        height: 1280,
        pixelSpacingMm: 0.21,
        caption:
          'Scanned Pacific Diagnostics final report showing key abnormal flags: eGFR 39.8 L, Creatinine 1.48 H, BUN 28 H, Potassium 5.3 H, CO₂ 21 L, Glucose 186 H, HbA1c 8.4% H, UACR 142 H (non-hemolyzed).',
        acquiredDate: '2026-03-18',
        defaultRoi: {
          id: 'roi-elena-renal',
          label: 'Renal & Potassium Flags (eGFR 39.8 L · Cr 1.48 H · K⁺ 5.3 H)',
          x: 0.50,
          y: 0.39,
          width: 0.86,
          height: 0.14,
          organ: 'kidneys',
          severity: 'alert',
          notes: 'Non-hemolyzed specimen confirming Stage G3b filtration decline + hyperkalemia.',
        },
        annotations: [
          {
            id: 'roi-elena-renal',
            label: 'Renal & K⁺ Flags (eGFR 39.8 L, Cr 1.48 H, K⁺ 5.3 H)',
            x: 0.50,
            y: 0.39,
            width: 0.86,
            height: 0.14,
            organ: 'kidneys',
            severity: 'alert',
          },
          {
            id: 'roi-elena-a1c',
            label: 'Glycemic Control (HbA1c 8.4% H)',
            x: 0.50,
            y: 0.69,
            width: 0.86,
            height: 0.08,
            organ: 'vascular',
            severity: 'watch',
          },
          {
            id: 'roi-elena-uacr',
            label: 'Diabetic Nephropathy (UACR 142 mg/g H)',
            x: 0.50,
            y: 0.80,
            width: 0.86,
            height: 0.08,
            organ: 'kidneys',
            severity: 'alert',
          },
        ],
      },
    ],
    defaultImageId: 'img-elena-lab',
    clinicalNotes: [
      {
        id: 'note-ev-1',
        date: '2026-03-18',
        author: 'Dr. M. Alvarez, MD (Internal Medicine)',
        title: 'Pre-Visit Lab & Medication Reconciliation Note',
        text: 'Patient uploaded recent CMP/HbA1c/UACR prior to follow-up. Mentioned taking OTC ibuprofen 600mg three times daily for worsening knee stiffness since December. eGFR has dropped 30.1 points since 2023 (69.9 to 39.8) with new hyperkalemia (5.3) and mild low CO2 (21). Needs urgent medication safety reconciliation and cardiorenal optimization.',
      },
    ],
    suggestedPrompts: {
      patient: [
        'Explain my latest kidney and diabetes lab report in plain English—why are eGFR and potassium flagged?',
        'Is it safe to keep taking OTC ibuprofen for my knee pain alongside Lisinopril and Metformin?',
        'Help me prepare a short list of questions to ask Dr. Alvarez at my appointment.',
      ],
      clinician: [
        'Perform a full nephro-metabolic risk assessment: verify CKD-EPI 2021 eGFR, anion gap, and drug-lab interactions.',
        'Evaluate Triple-Whammy AKI physiology, Metformin renal dose ceiling at eGFR 39.8, and SGLT2i initiation criteria.',
        'Draft a structured SOAP assessment and 7-day lab recheck protocol for Elena Vance.',
      ],
    },
    recommendedCalculators: ['ckd_epi_2021', 'anion_gap', 'homa_ir', 'bmi_bsa'],
  });

  // -------------------------------------------------------------------------
  // Case 2: Marcus Chen (54M) — Acute Chest X-Ray & Pneumonia Triage
  // -------------------------------------------------------------------------
  const marcusDates = ['2024-06-10', '2025-07-02', '2026-03-14', '2026-03-18'];
  const marcusObs: FhirObservation[] = [
    ...makeSeries('marcus', 'spo2', marcusDates, [98, 98, 95, 93]),
    ...makeSeries('marcus', 'respiratory_rate', marcusDates, [15, 16, 20, 24]),
    ...makeSeries('marcus', 'bun', marcusDates, [14, 15, 19, 24]),
    ...makeSeries('marcus', 'systolic_bp', marcusDates, [126, 124, 116, 108]),
    ...makeSeries('marcus', 'diastolic_bp', marcusDates, [78, 76, 72, 68]),
    ...makeSeries('marcus', 'heart_rate', marcusDates, [72, 74, 92, 104]),
    ...makeSeries('marcus', 'temperature_c', marcusDates, [36.6, 36.7, 37.9, 38.6]),
    ...makeSeries('marcus', 'wbc', marcusDates, [6.8, 7.1, 11.9, 14.8]),
    ...makeSeries('marcus', 'crp', ['2025-07-02', '2026-03-14', '2026-03-18'], [2.4, 62, 118]),
    ...makeSeries('marcus', 'procalcitonin', ['2026-03-14', '2026-03-18'], [0.42, 1.4]),
    ...makeSeries('marcus', 'bicarbonate', ['2025-07-02', '2026-03-18'], [24, 20]),
    ...makeSeries('marcus', 'sodium', ['2025-07-02', '2026-03-18'], [139, 136]),
    ...makeSeries('marcus', 'chloride', ['2025-07-02', '2026-03-18'], [102, 100]),
    ...makeSeries('marcus', 'albumin', ['2026-03-18'], [3.6]),
    // Exact CKD-EPI 2021 for Marcus Chen (DOB 1971-09-20, Male):
    //   2025-07-02 (age 53, Scr 0.92) -> 99.5 | 2026-03-18 (age 54, Scr 1.12) -> 78.1
    ...makeSeries('marcus', 'creatinine', ['2025-07-02', '2026-03-18'], [0.92, 1.12], { referenceLow: 0.7, referenceHigh: 1.3 }),
    ...makeSeries('marcus', 'egfr', ['2025-07-02', '2026-03-18'], [99.5, 78.1]),
  ];

  map.set('marcus-chen', {
    patient: {
      resourceType: 'Patient',
      id: 'marcus-chen',
      mrn: 'VL-55109-MC',
      name: 'Marcus Chen',
      sex: 'male',
      age: 54,
      birthDate: '1971-09-20',
      heightCm: 178,
      weightKg: 82,
      smokingStatus: 'Former smoker (10 pack-years, quit 2016)',
      allergies: ['No Known Drug Allergies (NKDA)'],
    },
    specialtyTag: 'Acute Chest X-Ray · Pulmonary Triage',
    clinicalHeadline: 'Right Lower Lobe (RLL) Pneumonia Consolidation · SpO₂ 93% · Procalcitonin 1.4 · Mild AG Elevation',
    chiefComplaint:
      '4 days of productive cough with rust-tinged sputum, fever to 38.6°C, right-sided pleuritic chest discomfort, and progressive exertional shortness of breath.',
    conditions: [
      { resourceType: 'Condition', id: 'cond-mc-1', code: 'J18.1', display: 'Right Lower Lobe Community-Acquired Pneumonia (Suspected Bacterial)', clinicalStatus: 'active', onsetDate: '2026-03-14', organ: 'lungs', severity: 'alert' },
      { resourceType: 'Condition', id: 'cond-mc-2', code: 'R09.02', display: 'Borderline Acute Hypoxemia (SpO₂ 93% RA)', clinicalStatus: 'active', onsetDate: '2026-03-18', organ: 'lungs', severity: 'alert' },
      { resourceType: 'Condition', id: 'cond-mc-3', code: 'R00.0', display: 'Reactive Sinus Tachycardia (HR 104 bpm)', clinicalStatus: 'active', onsetDate: '2026-03-18', organ: 'heart', severity: 'watch' },
    ],
    medications: [
      {
        resourceType: 'MedicationStatement',
        id: 'med-mc-1',
        name: 'Acetaminophen (OTC)',
        genericName: 'acetaminophen',
        drugClass: 'Analgesic / Antipyretic',
        dosage: '650 mg',
        frequency: 'q6h PRN fever',
        route: 'oral',
        status: 'active',
        isOtc: true,
        startDate: '2026-03-15',
        indication: 'Fever and pleuritic discomfort',
      },
      {
        resourceType: 'MedicationStatement',
        id: 'med-mc-2',
        name: 'Amlodipine',
        genericName: 'amlodipine',
        drugClass: 'Calcium Channel Blocker',
        dosage: '5 mg',
        frequency: 'daily',
        timing: 'Morning',
        route: 'oral',
        status: 'active',
        startDate: '2023-05-12',
        indication: 'Mild hypertension',
      },
    ],
    observations: marcusObs,
    baseOrganStatuses: [
      {
        organ: 'lungs',
        severity: 'alert',
        summary: 'RLL hazy airspace consolidation + air bronchograms + mild right costophrenic blunting; SpO₂ 93%, RR 24, CRP 118, PCT 1.4.',
        linkedLabCodes: ['spo2', 'respiratory_rate', 'wbc', 'crp', 'procalcitonin', 'temperature_c'],
        linkedConditionIds: ['cond-mc-1', 'cond-mc-2'],
      },
      {
        organ: 'heart',
        severity: 'watch',
        summary: 'Reactive tachycardia (HR 104) with mild relative BP drop (124/76 → 108/68); normal PA cardiothoracic ratio (~0.49).',
        linkedLabCodes: ['heart_rate', 'systolic_bp', 'diastolic_bp'],
        linkedConditionIds: ['cond-mc-3'],
      },
      {
        organ: 'vascular',
        severity: 'watch',
        summary: 'Prerenal azotemia (BUN 24) and mild high-anion-gap shift (AG 16.0, Corrected AG 17.0 with Albumin 3.6 g/dL, HCO₃ 20) suggesting systemic inflammatory stress/early lactate.',
        linkedLabCodes: ['bun', 'bicarbonate', 'sodium', 'chloride', 'albumin'],
        linkedConditionIds: [],
      },
      {
        organ: 'brain',
        severity: 'normal',
        summary: 'Alert and oriented ×4; no acute confusion (CURB-65 C = 0).',
        linkedLabCodes: [],
        linkedConditionIds: [],
      },
    ],
    images: [
      {
        id: 'img-marcus-cxr',
        title: 'PA Upright Chest Radiograph (2026-03-18)',
        modality: 'cxr',
        url: '/cases/case-cxr-pneumonia.png',
        width: 1024,
        height: 1024,
        pixelSpacingMm: 0.35,
        caption:
          'PA upright chest X-ray demonstrating patchy right lower lobe (RLL) airspace consolidation with subtle air bronchograms and mild right costophrenic sulcus blunting; left lung clear, CTR ~0.49.',
        acquiredDate: '2026-03-18',
        windowPreset: { windowWidth: 1.0, windowCenter: 0.5, invert: false },
        defaultRoi: {
          id: 'roi-marcus-rll',
          label: 'Right Lower Lobe (RLL) Consolidation + Air Bronchograms',
          x: 0.34,
          y: 0.64,
          radius: 0.13,
          organ: 'lungs',
          severity: 'alert',
          notes: 'Focal alveolar opacity centered in RLL with adjacent subtle right costophrenic blunting.',
        },
        annotations: [
          {
            id: 'roi-marcus-rll',
            label: 'RLL Consolidation + Air Bronchograms',
            x: 0.34,
            y: 0.64,
            radius: 0.13,
            organ: 'lungs',
            severity: 'alert',
          },
          {
            id: 'roi-marcus-cp',
            label: 'Mild Right Costophrenic Blunting (?small effusion)',
            x: 0.22,
            y: 0.74,
            radius: 0.06,
            organ: 'lungs',
            severity: 'watch',
          },
          {
            id: 'roi-marcus-ctr',
            label: 'Normal Cardiac Silhouette (CTR ~0.49)',
            x: 0.56,
            y: 0.61,
            radius: 0.12,
            organ: 'heart',
            severity: 'normal',
          },
        ],
      },
    ],
    defaultImageId: 'img-marcus-cxr',
    clinicalNotes: [
      {
        id: 'note-mc-1',
        date: '2026-03-18',
        author: 'Dr. S. Patel, MD (Emergency / Acute Care)',
        title: 'Acute Respiratory Triage Assessment',
        text: 'Alert and oriented x4 (no confusion). Fine inspiratory crackles and dullness to percussion at right lung base. SpO2 93% on room air, RR 24, BP 108/68, HR 104, Temp 38.6°C. PA CXR shows right lower lobe hazy consolidation with air bronchograms and mild right costophrenic angle blunting. Lab panel shows WBC 14.8, CRP 118, Procalcitonin 1.4, BUN 24, Na 136, Cl 100, CO2 20, Albumin 3.6 (AG 16.0; Albumin-Corrected AG 17.0).',
      },
    ],
    suggestedPrompts: {
      patient: [
        'What does my chest X-ray show in the highlighted area, and why is my oxygen 93%?',
        'Do these blood tests mean I have a bacterial lung infection that needs antibiotics?',
        'What warning signs mean I should stay in the hospital or seek urgent care?',
      ],
      clinician: [
        'Calculate CURB-65 and albumin-corrected Anion Gap + Winter’s expected PaCO₂, and synthesize RLL CXR findings.',
        'Does SpO₂ 93% + elevated procalcitonin (1.4) + AG 16 override a CURB-65 score of 1 for site-of-care triage?',
        'Recommend empiric CAP antimicrobial coverage and follow-up imaging for the blunted right costophrenic angle.',
      ],
    },
    recommendedCalculators: ['curb65', 'anion_gap', 'ckd_epi_2021', 'bmi_bsa'],
  });

  // -------------------------------------------------------------------------
  // Case 3: Priya Nair (44F) — Dermoscopy ABCDE + Thyroid & Lipid Profile
  // -------------------------------------------------------------------------
  const priyaDates = ['2023-05-10', '2024-01-22', '2024-09-15', '2025-06-03', '2026-03-16'];
  const priyaObs: FhirObservation[] = [
    ...makeSeries('priya', 'tsh', priyaDates, [2.1, 2.8, 3.9, 5.4, 6.8]),
    ...makeSeries('priya', 'free_t4', priyaDates, [1.15, 1.08, 0.98, 0.87, 0.78]),
    ...makeSeries('priya', 'ldl', priyaDates, [118, 129, 141, 155, 168]),
    ...makeSeries('priya', 'hdl', priyaDates, [54, 52, 50, 48, 46]),
    ...makeSeries('priya', 'triglycerides', priyaDates, [132, 148, 168, 192, 214]),
    ...makeSeries('priya', 'total_cholesterol', priyaDates, [198, 211, 225, 241, 257]),
    ...makeSeries('priya', 'calcium', ['2026-03-16'], [9.4]),
    ...makeSeries('priya', 'albumin', ['2026-03-16'], [4.2]),
    ...makeSeries('priya', 'glucose', ['2026-03-16'], [96]),
    ...makeSeries('priya', 'fasting_insulin', ['2026-03-16'], [10.5]),
    // Exact CKD-EPI 2021 for Priya Nair (DOB 1981-07-12, Female, age 44 on 2026-03-16, Scr 0.76) -> 99.0
    ...makeSeries('priya', 'creatinine', ['2026-03-16'], [0.76]),
    ...makeSeries('priya', 'egfr', ['2026-03-16'], [99.0]),
  ];

  map.set('priya-nair', {
    patient: {
      resourceType: 'Patient',
      id: 'priya-nair',
      mrn: 'VL-73920-PN',
      name: 'Priya Nair',
      sex: 'female',
      age: 44,
      birthDate: '1981-07-12',
      heightCm: 162,
      weightKg: 65,
      smokingStatus: 'Never smoker',
      allergies: ['Sulfa drugs (hives)'],
    },
    specialtyTag: 'Dermoscopy ABCDE · Thyroid · Lipids',
    clinicalHeadline: 'Asymmetric 8.4×6.2 mm Pigmented Lesion (Blue-Gray Veil) + Levothyroxine–Calcium Binding Driving Rising TSH & LDL',
    chiefComplaint:
      'Noticed an enlarging dark mole on upper left back over the past 8 months; also reports fatigue, cold intolerance, and rising cholesterol despite taking levothyroxine every morning with her calcium supplement.',
    conditions: [
      { resourceType: 'Condition', id: 'cond-pn-1', code: 'D48.5', display: 'Atypical Pigmented Melanocytic Lesion — Upper Left Back (8.4 × 6.2 mm)', clinicalStatus: 'active', onsetDate: '2025-07-01', organ: 'skin', severity: 'alert' },
      { resourceType: 'Condition', id: 'cond-pn-2', code: 'E03.9', display: 'Primary Hypothyroidism (Sub-therapeutic Replacement / Malabsorption)', clinicalStatus: 'active', onsetDate: '2021-11-15', organ: 'brain', severity: 'watch' },
      { resourceType: 'Condition', id: 'cond-pn-3', code: 'E78.2', display: 'Mixed Dyslipidemia (Likely Secondary to Undertreated Hypothyroidism)', clinicalStatus: 'active', onsetDate: '2024-09-15', organ: 'vascular', severity: 'watch' },
    ],
    medications: [
      {
        resourceType: 'MedicationStatement',
        id: 'med-pn-1',
        name: 'Levothyroxine',
        genericName: 'levothyroxine',
        drugClass: 'Thyroid Hormone',
        dosage: '50 mcg',
        frequency: 'daily',
        timing: '07:30 AM (taken together with Calcium Carbonate)',
        route: 'oral',
        status: 'active',
        startDate: '2021-11-15',
        indication: 'Primary hypothyroidism',
      },
      {
        resourceType: 'MedicationStatement',
        id: 'med-pn-2',
        name: 'Calcium Carbonate (OTC)',
        genericName: 'calcium carbonate',
        drugClass: 'Mineral Supplement',
        dosage: '500 mg',
        frequency: 'daily',
        timing: '07:30 AM with morning pills',
        route: 'oral',
        status: 'active',
        isOtc: true,
        startDate: '2023-11-01',
        indication: 'Bone health supplementation',
      },
    ],
    observations: priyaObs,
    baseOrganStatuses: [
      {
        organ: 'skin',
        severity: 'alert',
        summary: '8.4 × 6.2 mm asymmetric pigmented lesion with scalloped margin, atypical brown network & blue-gray veil — meets ABCDE dermatology referral criteria.',
        linkedLabCodes: [],
        linkedConditionIds: ['cond-pn-1'],
      },
      {
        organ: 'vascular',
        severity: 'watch',
        summary: 'Progressive dyslipidemia (TC 257, LDL 168, TG 214, HDL 46; Non-HDL 211, TG/HDL 4.65) tracking directly with rising TSH.',
        linkedLabCodes: ['ldl', 'hdl', 'triglycerides', 'total_cholesterol'],
        linkedConditionIds: ['cond-pn-3'],
      },
      {
        organ: 'brain',
        severity: 'watch',
        summary: 'Pituitary-thyroid axis uncompensated (TSH 2.1 → 6.8 mIU/L, Free T4 1.15 → 0.78 ng/dL) coinciding with morning Calcium + Levothyroxine co-ingestion.',
        linkedLabCodes: ['tsh', 'free_t4'],
        linkedConditionIds: ['cond-pn-2'],
      },
      {
        organ: 'heart',
        severity: 'normal',
        summary: 'Normal cardiac baseline; restore euthyroid state to prevent long-term atherosclerotic progression.',
        linkedLabCodes: [],
        linkedConditionIds: [],
      },
    ],
    images: [
      {
        id: 'img-priya-derm',
        title: 'Polarized Dermoscopy — Upper Left Back Lesion (2026-03-16)',
        modality: 'dermoscopy',
        url: '/cases/case-derm-nevus.png',
        width: 1024,
        height: 1024,
        pixelSpacingMm: 0.025,
        caption:
          '10× polarized dermoscopy with calibrated 1 mm optical reticule (0.025 mm/px) revealing an asymmetric 8.4 × 6.2 mm pigmented melanocytic lesion with scalloped border, irregular peripheral globules, and eccentric blue-gray veil.',
        acquiredDate: '2026-03-16',
        defaultRoi: {
          id: 'roi-priya-lesion',
          label: 'Asymmetric 8.4 × 6.2 mm Lesion (Dual Brown / Blue-Gray Veil)',
          x: 0.52,
          y: 0.49,
          radius: 0.17,
          organ: 'skin',
          severity: 'alert',
          notes: 'Calibrated major axis ~8.4 mm (>6 mm ABCDE threshold), eccentric blue-gray veil in inferior-left quadrant.',
        },
        annotations: [
          {
            id: 'roi-priya-lesion',
            label: 'Primary Pigmented Lesion (8.4 × 6.2 mm)',
            x: 0.52,
            y: 0.49,
            radius: 0.17,
            organ: 'skin',
            severity: 'alert',
          },
          {
            id: 'roi-priya-veil',
            label: 'Eccentric Blue-Gray Veil Zone',
            x: 0.45,
            y: 0.51,
            radius: 0.065,
            organ: 'skin',
            severity: 'alert',
          },
        ],
      },
    ],
    defaultImageId: 'img-priya-derm',
    clinicalNotes: [
      {
        id: 'note-pn-1',
        date: '2026-03-16',
        author: 'Dr. L. Ortega, MD (Primary Care)',
        title: 'Dermoscopy Capture & Annual Metabolic Review',
        text: 'Captured polarized dermoscopy of evolving upper-back pigmented lesion (measures ~8.4 x 6.2 mm on calibrated scale). Also reviewed 3-year thyroid and lipid trends: TSH climbed steadily from 2.1 to 6.8 right after patient started taking Calcium Carbonate 500mg together with Levothyroxine 50mcg every morning at 7:30 AM. LDL rose in parallel from 118 to 168 mg/dL.',
      },
    ],
    suggestedPrompts: {
      patient: [
        'Walk me through the ABCDE signs on my skin lesion photo—should I see a dermatologist soon?',
        'Why did my thyroid (TSH) and cholesterol numbers keep getting worse even though I never miss my pills?',
        'How should I space out my Levothyroxine and Calcium pills each day?',
      ],
      clinician: [
        'Perform an ABCDE dermoscopic evaluation of the 8.4×6.2 mm lesion and recommend biopsy strategy.',
        'Compute Non-HDL cholesterol, TC/HDL, and TG/HDL ratios and assess secondary dyslipidemia from Levothyroxine–Calcium malabsorption.',
        'Outline a 6–8 week thyroid recheck and lipid reassessment plan before initiating statin therapy.',
      ],
    },
    recommendedCalculators: ['lipid_ratios', 'corrected_calcium', 'homa_ir', 'bmi_bsa'],
  });

  return map;
}

let patientStore: Map<string, InternalPatientRecord> = buildSeedPatients();

export function resetPatientStore(): void {
  patientStore = buildSeedPatients();
}

function computeLabTrends(observations: FhirObservation[]): {
  trends: LabTrendSeries[];
  latestLabs: Record<string, FhirObservation>;
} {
  const grouped = new Map<string, FhirObservation[]>();
  for (const obs of observations) {
    const arr = grouped.get(obs.code) ?? [];
    arr.push(obs);
    grouped.set(obs.code, arr);
  }

  const trends: LabTrendSeries[] = [];
  const latestLabs: Record<string, FhirObservation> = {};

  for (const [code, list] of grouped.entries()) {
    const sorted = [...list].sort((a, b) => a.effectiveDateTime.localeCompare(b.effectiveDateTime));
    const first = sorted[0];
    const latest = sorted[sorted.length - 1];
    latestLabs[code] = latest;

    const delta = Number((latest.value - first.value).toFixed(2));
    const pct = first.value !== 0 ? Number((((latest.value - first.value) / Math.abs(first.value)) * 100).toFixed(1)) : 0;
    const direction: LabTrendSeries['direction'] =
      Math.abs(pct) < 2.5 ? 'stable' : delta > 0 ? 'up' : 'down';

    let severity: SeverityLevel = 'normal';
    if (latest.flag === 'H' || latest.flag === 'L' || latest.flag === 'C') {
      // Distinguish watch vs alert using deviation magnitude or critical codes
      const criticalCodes = new Set(['egfr', 'potassium', 'spo2', 'procalcitonin', 'crp', 'tsh', 'uacr', 'hba1c']);
      severity = criticalCodes.has(code) ? 'alert' : 'watch';
      if (code === 'creatinine' && latest.value >= 1.35) severity = 'alert';
      if (code === 'wbc' && latest.value >= 14.0) severity = 'alert';
      if (code === 'ldl' && latest.value >= 160) severity = 'watch';
    }

    trends.push({
      code,
      loinc: latest.loinc,
      display: latest.display,
      unit: latest.unit,
      category: latest.category,
      referenceLow: latest.referenceLow,
      referenceHigh: latest.referenceHigh,
      latestValue: latest.value,
      latestDate: latest.effectiveDateTime,
      latestFlag: latest.flag,
      deltaFromFirst: delta,
      percentChangeFromFirst: pct,
      direction,
      severity,
      organ: latest.organ,
      points: sorted.map((s) => ({
        date: s.effectiveDateTime,
        value: s.value,
        flag: s.flag,
      })),
    });
  }

  // Put multi-point abnormal series first for crisp chart UX
  trends.sort((a, b) => {
    const sevRank = (s: SeverityLevel) => (s === 'alert' ? 0 : s === 'watch' ? 1 : 2);
    const diffSev = sevRank(a.severity) - sevRank(b.severity);
    if (diffSev !== 0) return diffSev;
    return b.points.length - a.points.length;
  });

  return { trends, latestLabs };
}

function hydrateBundle(rec: InternalPatientRecord): PatientCaseBundle {
  const { trends, latestLabs } = computeLabTrends(rec.observations);
  const interactions = checkMedInteractions(rec.medications, latestLabs);

  // Merge organ statuses with any interaction-induced elevations
  const organMap = new Map<OrganId, OrganStatusLink>();
  for (const base of rec.baseOrganStatuses) {
    organMap.set(base.organ, { ...base });
  }
  for (const alert of interactions) {
    if (alert.severity === 'high') {
      for (const organ of alert.affectedOrgans) {
        const existing = organMap.get(organ);
        if (existing && existing.severity !== 'alert') {
          existing.severity = 'watch';
        }
      }
    }
  }

  return {
    patient: rec.patient,
    specialtyTag: rec.specialtyTag,
    clinicalHeadline: rec.clinicalHeadline,
    chiefComplaint: rec.chiefComplaint,
    conditions: rec.conditions,
    medications: rec.medications,
    observations: rec.observations,
    labTrends: trends,
    latestLabs,
    organStatuses: Array.from(organMap.values()),
    interactions,
    images: rec.images,
    defaultImageId: rec.defaultImageId ?? rec.images[0]?.id,
    clinicalNotes: rec.clinicalNotes,
    suggestedPrompts: rec.suggestedPrompts,
    recommendedCalculators: rec.recommendedCalculators,
    isCustom: rec.isCustom,
  };
}

export function listPatientSummaries(): PatientSummary[] {
  const out: PatientSummary[] = [];
  for (const rec of patientStore.values()) {
    const bundle = hydrateBundle(rec);
    const alertCount =
      bundle.organStatuses.filter((o) => o.severity === 'alert').length +
      bundle.interactions.filter((i) => i.severity === 'high').length;
    const highestSeverity: SeverityLevel = bundle.organStatuses.some((o) => o.severity === 'alert')
      ? 'alert'
      : bundle.organStatuses.some((o) => o.severity === 'watch')
        ? 'watch'
        : 'normal';

    const defaultImg = bundle.images.find((i) => i.id === bundle.defaultImageId) ?? bundle.images[0];
    out.push({
      id: bundle.patient.id,
      mrn: bundle.patient.mrn,
      name: bundle.patient.name,
      sex: bundle.patient.sex,
      age: bundle.patient.age,
      specialtyTag: bundle.specialtyTag,
      clinicalHeadline: bundle.clinicalHeadline,
      highestSeverity,
      activeAlertCount: alertCount,
      interactionCount: bundle.interactions.length,
      defaultImageUrl: defaultImg?.url,
      primaryOrgans: bundle.organStatuses,
      isCustom: bundle.isCustom,
    });
  }
  return out;
}

export function getPatientBundle(patientId: string): PatientCaseBundle | null {
  const rec = patientStore.get(patientId);
  if (!rec) return null;
  return hydrateBundle(rec);
}

export function addPatientObservation(
  patientId: string,
  req: AddObservationRequest,
): { observation: FhirObservation; bundle: PatientCaseBundle } {
  const rec = patientStore.get(patientId);
  if (!rec) {
    throw new Error(`Patient not found: ${patientId}`);
  }
  if (typeof req.value !== 'number' || !Number.isFinite(req.value)) {
    throw new Error('Observation value must be a finite number.');
  }
  const code = req.code.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
  if (!code) {
    throw new Error('Observation code is required.');
  }

  const catalog = LAB_CATALOG[code];
  const refLow = req.referenceLow ?? catalog?.referenceLow;
  const refHigh = req.referenceHigh ?? catalog?.referenceHigh;
  const effectiveDateTime = req.effectiveDateTime?.trim() || new Date().toISOString().slice(0, 10);

  const obs: FhirObservation = {
    resourceType: 'Observation',
    id: `${patientId}-${code}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    code,
    loinc: req.loinc || catalog?.loinc || '0000-0',
    display: req.display || catalog?.display || code.toUpperCase(),
    category: req.category || catalog?.category || 'laboratory',
    value: req.value,
    unit: req.unit || catalog?.unit || '',
    referenceLow: refLow,
    referenceHigh: refHigh,
    flag: computeFlag(req.value, refLow, refHigh),
    effectiveDateTime,
    organ: req.organ || catalog?.organ,
  };

  rec.observations.push(obs);
  return { observation: obs, bundle: hydrateBundle(rec) };
}

const MAX_UPLOAD_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB decoded image (~13.3 MB base64, safely inside 15 MB JSON cap)

function detectImageMagicFormat(buf: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpg';
  }
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'webp';
  }
  return null;
}

function saveBase64ImageLocally(
  dataUrl: string,
  title: string,
  modality: CaseImageMetadata['modality'],
  pixelSpacingMm?: number,
): CaseImageMetadata {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match) {
    throw new Error('Invalid imageDataUrl: must be a valid base64 data URL (image/png, image/jpeg, or image/webp).');
  }
  const mime = match[1].toLowerCase();
  const declaredExt: 'png' | 'jpg' | 'webp' =
    mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buf.length === 0 || buf.length > MAX_UPLOAD_IMAGE_BYTES) {
    throw new Error('Invalid upload: decoded image must be between 1 byte and 10 MB.');
  }

  const detectedExt = detectImageMagicFormat(buf);
  if (!detectedExt) {
    throw new Error('Invalid image content: binary header magic bytes are not a valid PNG, JPEG, or WebP image.');
  }
  if (detectedExt !== declaredExt) {
    throw new Error(`Invalid image MIME mismatch: declared ${mime} does not match detected ${detectedExt.toUpperCase()} magic bytes.`);
  }

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const hash = crypto.randomBytes(6).toString('hex');
  const filename = `upload-${Date.now()}-${hash}.${detectedExt}`;
  const fullPath = path.resolve(UPLOADS_DIR, filename);
  if (!fullPath.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) {
    throw new Error('Invalid upload target path.');
  }
  fs.writeFileSync(fullPath, buf);

  return {
    id: `img-upload-${hash}`,
    title: title || 'Uploaded Clinical Image',
    modality: modality || 'uploaded',
    url: `/api/uploads/${filename}`,
    width: 1024,
    height: 1024,
    pixelSpacingMm: pixelSpacingMm ?? (modality === 'dermoscopy' ? 0.025 : modality === 'cxr' ? 0.35 : 0.2),
    caption: `Locally stored private clinical upload (${filename}; never leaves this machine).`,
    acquiredDate: new Date().toISOString().slice(0, 10),
  };
}

export function uploadLocalCase(req: UploadCaseRequest): UploadCaseResponse {
  let createdNewPatient = false;
  let targetId = req.patientId?.trim();
  let rec = targetId && targetId !== 'new' ? patientStore.get(targetId) : undefined;

  if (!rec) {
    createdNewPatient = true;
    const rawName = (req.patientName || 'Local Custom Patient').trim();
    const slug = rawName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'custom-patient';
    targetId = `${slug}-${crypto.randomBytes(3).toString('hex')}`;
    const age = typeof req.age === 'number' && req.age >= 1 && req.age <= 120 ? req.age : 48;
    const sex = req.sex === 'male' ? 'male' : 'female';
    const birthYear = new Date().getFullYear() - age;

    rec = {
      patient: {
        resourceType: 'Patient',
        id: targetId,
        mrn: `VL-LOCAL-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        name: rawName,
        sex,
        age,
        birthDate: `${birthYear}-01-15`,
        heightCm: sex === 'male' ? 175 : 164,
        weightKg: sex === 'male' ? 78 : 66,
        allergies: ['None reported'],
      },
      specialtyTag: 'Local Custom Case (Private)',
      clinicalHeadline: req.chiefComplaint?.trim() || 'User-uploaded private clinical record & imagery',
      chiefComplaint: req.chiefComplaint?.trim() || 'Local clinical case created privately on device.',
      conditions: [],
      medications: [],
      observations: [],
      baseOrganStatuses: [
        { organ: 'heart', severity: 'normal', summary: 'No flagged cardiac abnormalities yet.', linkedLabCodes: [], linkedConditionIds: [] },
        { organ: 'lungs', severity: 'normal', summary: 'No flagged pulmonary abnormalities yet.', linkedLabCodes: [], linkedConditionIds: [] },
        { organ: 'kidneys', severity: 'normal', summary: 'No flagged renal abnormalities yet.', linkedLabCodes: [], linkedConditionIds: [] },
      ],
      images: [],
      clinicalNotes: [],
      suggestedPrompts: {
        patient: [
          'Summarize my uploaded lab results and clinical image in plain English.',
          'Check if any of my active medications interact with my lab values.',
        ],
        clinician: [
          'Review uploaded clinical imagery, labs, and medications with guideline citations.',
        ],
      },
      recommendedCalculators: ['ckd_epi_2021', 'bmi_bsa', 'anion_gap'],
      isCustom: true,
    };
    patientStore.set(targetId, rec);
  }

  let savedImage: CaseImageMetadata | undefined;
  if (req.imageDataUrl) {
    savedImage = saveBase64ImageLocally(
      req.imageDataUrl,
      req.imageTitle || 'Uploaded Medical Image',
      req.modality || 'uploaded',
      req.pixelSpacingMm,
    );
    rec.images.unshift(savedImage);
    rec.defaultImageId = savedImage.id;
  }

  let addedNoteId: string | undefined;
  if (req.clinicalNote && req.clinicalNote.trim()) {
    addedNoteId = `note-${crypto.randomBytes(4).toString('hex')}`;
    rec.clinicalNotes.unshift({
      id: addedNoteId,
      date: new Date().toISOString().slice(0, 10),
      author: 'Local User Upload',
      title: 'Uploaded Clinical Note',
      text: req.clinicalNote.trim(),
    });
  }

  if (Array.isArray(req.medications)) {
    for (const m of req.medications) {
      if (!m?.name) continue;
      rec.medications.push({
        resourceType: 'MedicationStatement',
        id: `med-${crypto.randomBytes(4).toString('hex')}`,
        name: m.name.trim(),
        genericName: (m.genericName || m.name).trim().toLowerCase(),
        drugClass: m.drugClass || 'User Reported',
        dosage: m.dosage || 'Unspecified',
        frequency: m.frequency || 'daily',
        timing: m.timing,
        route: 'oral',
        status: 'active',
        isOtc: m.isOtc,
        startDate: new Date().toISOString().slice(0, 10),
        indication: 'User reported',
      });
    }
  }

  let addedObservationsCount = 0;
  if (Array.isArray(req.observations)) {
    for (const o of req.observations) {
      if (!o?.code || typeof o.value !== 'number') continue;
      addPatientObservation(rec.patient.id, o);
      addedObservationsCount += 1;
    }
  }

  return {
    patientId: rec.patient.id,
    createdNewPatient,
    savedImage,
    addedObservationsCount,
    addedNoteId,
    bundle: hydrateBundle(rec),
  };
}

export const SAFE_UPLOAD_FILENAME_RE = /^[a-zA-Z0-9._-]+$/;

export function resolveUploadedFilePath(filename: string): string | null {
  // Strictly reject any path separators, traversal sequences, null bytes, or non-allowlisted chars
  if (
    !filename ||
    filename.includes('..') ||
    filename.includes('/') ||
    filename.includes('\\') ||
    filename.includes('\0') ||
    !SAFE_UPLOAD_FILENAME_RE.test(filename) ||
    !/^upload-\d+-[a-f0-9]+\.(png|jpg|webp)$/i.test(filename)
  ) {
    return null;
  }
  const baseDir = path.resolve(UPLOADS_DIR);
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return fs.existsSync(resolved) && fs.statSync(resolved).isFile() ? resolved : null;
}
