import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type {
  AnalyzeResponse,
  CalculatorDefinition,
  CalculatorResult,
  ClinicalGuidelineChunk,
  PatientCaseBundle,
  PatientSummary,
  PrepBriefResponse,
  SystemStatusResponse,
} from '@shared/types';
import { App } from '@/App';

const MOCK_STATUS: SystemStatusResponse = {
  serverTime: '2026-12-08T11:00:00Z',
  port: 3847,
  privacyMode: 'local-only',
  gpu: {
    available: true,
    name: 'NVIDIA GeForce RTX 5080',
    vramTotalMiB: 16303,
    vramFreeMiB: 14100,
    vramUsedMiB: 2203,
    driver: '621.14',
    temperatureC: 41,
    recommendedQuantization: 'MedGemma 2 E4B UD-Q4_K_XL (~4.8 GB)',
  },
  runtimes: [
    {
      runtime: 'lmstudio',
      label: 'LM Studio',
      baseUrl: 'http://127.0.0.1:1234',
      reachable: false,
      latencyMs: 8,
      models: [],
      error: 'Not running',
    },
    {
      runtime: 'ollama',
      label: 'Ollama',
      baseUrl: 'http://127.0.0.1:11434',
      reachable: false,
      latencyMs: 6,
      models: [],
      error: 'Not running',
    },
  ],
  activeEngineMode: 'offline-clinical-engine',
  activeRuntime: null,
  activeModel: null,
  setupCommands: [
    {
      runtime: 'lmstudio',
      title: 'LM Studio',
      modelLabel: 'MedGemma 2 E4B',
      command: 'lms get unsloth/medgemma-2-E4B-it-GGUF',
      vramEstimateGb: '~4.8 GB VRAM',
      notes: 'OpenAI-compatible server on :1234',
    },
  ],
  pythonSandboxAvailable: true,
  pythonVersion: '3.12.8',
};

const MOCK_PATIENTS: PatientSummary[] = [
  {
    id: 'elena-vance',
    mrn: 'VL-88412-EV',
    name: 'Elena Vance',
    sex: 'female',
    age: 62,
    specialtyTag: 'Renal · Metabolic · Medication Safety',
    clinicalHeadline: 'Progressive CKD Stage G3b + Hyperkalemia + Triple-Whammy NSAID Risk',
    highestSeverity: 'alert',
    activeAlertCount: 2,
    interactionCount: 2,
    defaultImageUrl: '/cases/case-lab-panel.png',
    primaryOrgans: [
      {
        organ: 'kidneys',
        severity: 'alert',
        summary: 'eGFR declined 69.9 to 39.8, K+ 5.3 H',
        linkedLabCodes: ['egfr', 'creatinine', 'potassium'],
        linkedConditionIds: ['cond-ev-1'],
      },
    ],
  },
  {
    id: 'marcus-chen',
    mrn: 'VL-55109-MC',
    name: 'Marcus Chen',
    sex: 'male',
    age: 54,
    specialtyTag: 'Pulmonary · Chest X-Ray',
    clinicalHeadline: 'Right Lower Lobe Pneumonia with Mild Hypoxemia',
    highestSeverity: 'alert',
    activeAlertCount: 1,
    interactionCount: 0,
    defaultImageUrl: '/cases/case-cxr-pneumonia.png',
    primaryOrgans: [],
  },
];

const MOCK_BUNDLE: PatientCaseBundle = {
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
    allergies: ['Penicillin'],
  },
  specialtyTag: 'Renal · Metabolic · Medication Safety',
  clinicalHeadline: 'Progressive CKD Stage G3b + Hyperkalemia + Triple-Whammy NSAID Risk',
  chiefComplaint: 'Routine 6-month diabetes and kidney follow-up; taking OTC ibuprofen.',
  conditions: [
    {
      resourceType: 'Condition',
      id: 'cond-ev-1',
      code: 'N18.32',
      display: 'Chronic Kidney Disease, Stage 3b',
      clinicalStatus: 'active',
      onsetDate: '2024-05-08',
      organ: 'kidneys',
      severity: 'alert',
    },
  ],
  medications: [
    {
      resourceType: 'MedicationStatement',
      id: 'med-ev-1',
      name: 'Ibuprofen (OTC)',
      genericName: 'ibuprofen',
      drugClass: 'NSAID',
      dosage: '600 mg',
      frequency: 'TID',
      route: 'oral',
      status: 'active',
      isOtc: true,
      startDate: '2025-12-15',
      indication: 'Knee pain',
    },
  ],
  observations: [
    {
      resourceType: 'Observation',
      id: 'obs-1',
      code: 'creatinine',
      loinc: '2160-0',
      display: 'Serum Creatinine',
      category: 'laboratory',
      value: 1.48,
      unit: 'mg/dL',
      referenceLow: 0.55,
      referenceHigh: 1.02,
      flag: 'H',
      effectiveDateTime: '2026-03-18',
      organ: 'kidneys',
    },
  ],
  labTrends: [
    {
      code: 'egfr',
      loinc: '98979-8',
      display: 'eGFR (CKD-EPI 2021)',
      unit: 'mL/min/1.73m²',
      category: 'laboratory',
      referenceLow: 60,
      latestValue: 39.8,
      latestDate: '2026-03-18',
      latestFlag: 'L',
      deltaFromFirst: -30.1,
      percentChangeFromFirst: -43.1,
      direction: 'down',
      severity: 'alert',
      organ: 'kidneys',
      points: [
        { date: '2023-04-12', value: 69.9, flag: 'N' },
        { date: '2026-03-18', value: 39.8, flag: 'L' },
      ],
    },
  ],
  latestLabs: {
    creatinine: {
      resourceType: 'Observation',
      id: 'obs-1',
      code: 'creatinine',
      loinc: '2160-0',
      display: 'Serum Creatinine',
      category: 'laboratory',
      value: 1.48,
      unit: 'mg/dL',
      referenceLow: 0.55,
      referenceHigh: 1.02,
      flag: 'H',
      effectiveDateTime: '2026-03-18',
      organ: 'kidneys',
    },
  },
  organStatuses: [
    {
      organ: 'kidneys',
      severity: 'alert',
      summary: 'eGFR declined 69.9 to 39.8 (Stage G3b), K+ 5.3 H',
      linkedLabCodes: ['egfr', 'creatinine'],
      linkedConditionIds: ['cond-ev-1'],
    },
  ],
  interactions: [
    {
      id: 'ix-triple-whammy',
      severity: 'high',
      title: 'Triple-Whammy Nephrotoxicity: OTC Ibuprofen + Lisinopril in CKD G3b',
      medicationsInvolved: ['Ibuprofen', 'Lisinopril'],
      labTriggers: ['eGFR 39.8', 'K+ 5.3'],
      mechanism: 'NSAID afferent vasoconstriction + ACEi efferent dilation',
      clinicalRisk: 'Acute kidney injury and hyperkalemia',
      patientFriendlyExplanation:
        'Taking daily over-the-counter ibuprofen with lisinopril reduces blood flow to your kidneys.',
      recommendedAction: 'Discuss stopping OTC ibuprofen promptly and recheck BMP.',
      affectedOrgans: ['kidneys', 'heart'],
      citationIds: [1],
    },
  ],
  images: [
    {
      id: 'img-ev-lab',
      title: 'Comprehensive Metabolic Panel Scan',
      modality: 'lab-scan',
      url: '/cases/case-lab-panel.png',
      width: 1024,
      height: 1280,
      pixelSpacingMm: 0.21,
      caption: 'Scanned lab report',
      acquiredDate: '2026-03-18',
    },
  ],
  defaultImageId: 'img-ev-lab',
  clinicalNotes: [],
  suggestedPrompts: {
    patient: ['Explain my kidney labs and medication safety in plain English'],
    clinician: ['Synthesize KDIGO staging, Triple-Whammy AKI risk, and Metformin dosing'],
  },
  recommendedCalculators: ['ckd_epi_2021'],
};

const MOCK_CALCULATORS: CalculatorDefinition[] = [
  {
    id: 'ckd_epi_2021',
    name: 'CKD-EPI 2021 Race-Free eGFR',
    shortName: 'CKD-EPI eGFR',
    category: 'Renal',
    description: 'Estimates GFR',
    formulaText: '142 * ...',
    citationIds: [1],
    inputs: [
      {
        key: 'creatinine_mg_dl',
        label: 'Serum Creatinine',
        type: 'number',
        unit: 'mg/dL',
        defaultValue: 1.48,
        required: true,
      },
      { key: 'age', label: 'Age', type: 'number', unit: 'years', defaultValue: 62, required: true },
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
];

const MOCK_CALC_RESULT: CalculatorResult = {
  id: 'ckd_epi_2021',
  name: 'CKD-EPI 2021 Race-Free eGFR',
  value: 39.8,
  unit: 'mL/min/1.73m²',
  formatted: '39.8 mL/min/1.73m²',
  severity: 'alert',
  interpretation: 'KDIGO Stage G3b (moderately to severely decreased GFR).',
  formulaText: '142 * ...',
  pythonCode: 'egfr = 142 * (scr / 0.7) ** -1.200 * (0.9938 ** age) * 1.012',
  inputs: { creatinine_mg_dl: 1.48, age: 62, sex: 'female' },
  citationIds: [1],
  sandboxVerified: true,
  executionMs: 32,
};

const MOCK_GUIDELINES: ClinicalGuidelineChunk[] = [
  {
    id: 1,
    shortTitle: 'KDIGO 2024 CKD Guideline',
    source: 'KDIGO Clinical Practice Guideline for Evaluation and Management of CKD',
    year: 2024,
    category: 'renal',
    keywords: ['ckd', 'egfr', 'nsaid'],
    summary: 'Avoid nephrotoxic NSAIDs in patients with eGFR < 60 especially on RAAS inhibitors.',
    keyThresholds: ['Stage G3b: eGFR 30-44 mL/min/1.73m²', 'Avoid chronic NSAIDs with ACEi/ARB'],
    organs: ['kidneys'],
  },
];

const MOCK_ANALYZE_RESPONSE: AnalyzeResponse = {
  id: 'ana-1',
  timestamp: '2026-12-08T11:05:00Z',
  patientId: 'elena-vance',
  mode: 'patient',
  engineMode: 'offline-clinical-engine',
  runtimeUsed: 'offline-engine',
  modelUsed: 'Offline Clinical Synthesis Engine',
  latencyMs: 42,
  headline: 'Urgent Medication Safety Review Needed for Kidneys',
  summaryMarkdown: 'Your kidney filtration score (**eGFR 39.8**) has dropped alongside daily OTC ibuprofen [1].',
  keyFindings: [
    {
      title: 'eGFR 39.8 (Stage G3b)',
      detail: 'Calculated via sandboxed Python CKD-EPI 2021 equation.',
      severity: 'alert',
      citationIds: [1],
      organ: 'kidneys',
    },
  ],
  differentials: [
    {
      condition: 'NSAID + ACEi Hemodynamic AKI on CKD',
      likelihood: 'high',
      supportingEvidence: 'eGFR drop 69.9->39.8 with daily ibuprofen 600mg TID',
      nextDiagnosticStep: 'Hold OTC NSAID and recheck BMP in 1-2 weeks',
      citationIds: [1],
    },
  ],
  calculatorResults: [MOCK_CALC_RESULT],
  interactions: MOCK_BUNDLE.interactions,
  citations: [
    {
      id: 1,
      shortTitle: 'KDIGO 2024 CKD Guideline',
      source: 'KDIGO',
      year: 2024,
      excerpt: 'Avoid NSAIDs in CKD G3b with ACE inhibitors.',
    },
  ],
  highlightedOrgans: [
    { organ: 'kidneys', severity: 'alert', reason: 'Stage G3b CKD + Triple-Whammy risk' },
  ],
  doctorQuestions: ['Should I stop taking OTC ibuprofen right away and switch to a kidney-safe option?'],
  nextSteps: [
    {
      priority: 'urgent',
      title: 'Review OTC Ibuprofen with Clinician',
      detail: 'Discuss kidney-safe knee pain alternatives and repeat BMP.',
      citationIds: [1],
    },
  ],
  toolTrace: [
    {
      id: 't1',
      tool: 'run_python_calculator',
      label: 'CKD-EPI 2021',
      status: 'completed',
      durationMs: 32,
      inputSummary: 'Scr 1.48, Age 62, Female',
      outputSummary: '39.8 mL/min/1.73m² (Stage G3b)',
      payload: MOCK_CALC_RESULT,
    },
  ],
  safetyDisclaimer: 'Educational only — not a medical diagnosis.',
};

const MOCK_PREP_BRIEF: PrepBriefResponse = {
  patientId: 'elena-vance',
  generatedAt: '2026-12-08T11:05:00Z',
  patientName: 'Elena Vance',
  demographics: '62F · MRN VL-88412-EV',
  headline: MOCK_BUNDLE.clinicalHeadline,
  urgentAlerts: MOCK_BUNDLE.interactions,
  keyLabChanges: [
    {
      code: 'egfr',
      name: 'eGFR',
      firstDate: '2023-04-12',
      firstValue: 69.9,
      latestDate: '2026-03-18',
      latestValue: 39.8,
      unit: 'mL/min/1.73m²',
      deltaText: '-30.1',
      status: 'alert',
    },
  ],
  activeMedications: [{ name: 'Ibuprofen (OTC)', dosage: '600 mg TID', isOtc: true, flagged: true }],
  verifiedCalculations: [MOCK_CALC_RESULT],
  questionsForDoctor: ['Should I stop OTC ibuprofen immediately?'],
  suggestedFollowUpTests: ['Repeat BMP (K+, Creatinine) in 1-2 weeks'],
  citations: MOCK_ANALYZE_RESPONSE.citations,
  printableMarkdown: '# Visit Prep Brief - Elena Vance',
};

describe('VitaLens Frontend Workbench UI', () => {
  const analyzeSpy = vi.fn();

  beforeEach(() => {
    analyzeSpy.mockReset();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        const okJson = (data: unknown) =>
          new Response(JSON.stringify(data), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });

        if (url.startsWith('/api/status')) return okJson(MOCK_STATUS);
        if (url === '/api/patients') return okJson({ patients: MOCK_PATIENTS });
        if (url.endsWith('/prep-brief')) return okJson(MOCK_PREP_BRIEF);
        if (url.startsWith('/api/patients/')) return okJson(MOCK_BUNDLE);
        if (url === '/api/calculators') return okJson({ calculators: MOCK_CALCULATORS });
        if (url === '/api/calculate') return okJson(MOCK_CALC_RESULT);
        if (url.startsWith('/api/guidelines')) return okJson({ guidelines: MOCK_GUIDELINES });
        if (url === '/api/analyze') {
          const body = init?.body ? JSON.parse(String(init.body)) : {};
          analyzeSpy(body);
          return okJson({ ...MOCK_ANALYZE_RESPONSE, mode: body.mode ?? 'patient' });
        }
        return new Response('Not found', { status: 404 });
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders zero-voice workbench, runs initial grounded analysis & Python calculator, and opens Citation/Prep/Model/Upload modals', async () => {
    render(<App />);

    // TopBar brand, offline shield, and cases appear
    await waitFor(() => {
      expect(screen.getByTestId('case-tab-elena-vance')).toBeTruthy();
    });
    expect(screen.getByText('100% Offline')).toBeTruthy();

    // Enforce 100% zero-voice UI: no microphone or voice buttons anywhere
    const allButtons = screen.getAllByRole('button');
    for (const btn of allButtons) {
      const text = `${btn.textContent ?? ''} ${btn.getAttribute('aria-label') ?? ''} ${btn.getAttribute('title') ?? ''}`.toLowerCase();
      expect(text).not.toMatch(/\b(mic|microphone|voice|record audio|dictate)\b/);
    }

    // Wait for initial auto-analysis and sandboxed Python calculator result
    await waitFor(() => {
      expect(screen.getByTestId('calculator-result').textContent).toContain('39.8 mL/min/1.73m²');
      expect(screen.getByTestId('tool-trace-panel')).toBeTruthy();
    });

    // Switch Patient -> Clinician mode and verify /api/analyze called with mode='clinician'
    fireEvent.click(screen.getByTestId('mode-clinician'));
    await waitFor(() => {
      expect(analyzeSpy).toHaveBeenCalledWith(
        expect.objectContaining({ patientId: 'elena-vance', mode: 'clinician' }),
      );
    });

    // Click inline citation [1] -> Citation Drawer opens with KDIGO 2024 excerpt
    const inlineCite = screen.getByTestId('inline-citation-1');
    fireEvent.click(inlineCite);
    await waitFor(() => {
      expect(screen.getByTestId('citation-drawer').textContent).toContain('KDIGO 2024 CKD Guideline');
    });
    fireEvent.click(screen.getByLabelText('Close citation drawer'));

    // Open Visit Prep Brief modal
    fireEvent.click(screen.getByTestId('btn-visit-prep'));
    await waitFor(() => {
      expect(screen.getByTestId('prep-brief-modal').textContent).toContain('Elena Vance');
    });
    fireEvent.click(screen.getByLabelText('Close Visit Prep modal'));

    // Open Local GPU & MedGemma 2 Setup modal
    fireEvent.click(screen.getByTestId('btn-model-setup'));
    await waitFor(() => {
      expect(screen.getByTestId('model-setup-modal').textContent).toContain('RTX 5080');
    });
    fireEvent.click(screen.getByLabelText('Close Model Setup modal'));

    // Open Local Offline Upload modal
    fireEvent.click(screen.getByTestId('btn-upload-case'));
    await waitFor(() => {
      expect(screen.getByTestId('upload-modal').textContent).toContain('data/user-uploads/');
    });
    fireEvent.click(screen.getByLabelText('Close Upload modal'));

    // Toggle Explorer views: Split -> Medical Viewer -> 3D Anatomy
    fireEvent.click(screen.getByTestId('tab-view-viewer'));
    expect(screen.getByTestId('medical-image-viewer')).toBeTruthy();
    fireEvent.click(screen.getByTestId('viewer-tool-caliper'));
    fireEvent.click(screen.getByTestId('viewer-tool-roi'));

    fireEvent.click(screen.getByTestId('tab-view-anatomy'));
    expect(screen.getByTestId('anatomy-atlas')).toBeTruthy();

    // Organ chip filters center panel bidirectionally
    fireEvent.click(screen.getByTestId('organ-chip-kidneys'));
    expect(screen.getByTestId('lab-chart-egfr')).toBeTruthy();

    // Add Reading inline form opens cleanly
    fireEvent.click(screen.getByTestId('btn-add-reading'));
    expect(screen.getByTestId('add-reading-form')).toBeTruthy();
  });
});
