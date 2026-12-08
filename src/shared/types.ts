// Shared strongly-typed contracts between VitaLens backend (Stage A) and frontend (Stage B)

export type OrganId =
  | 'brain'
  | 'lungs'
  | 'heart'
  | 'liver'
  | 'kidneys'
  | 'vascular'
  | 'skin';

export type SeverityLevel = 'normal' | 'watch' | 'alert';

export type AudienceMode = 'patient' | 'clinician';

export type EngineMode =
  | 'live-medgemma'
  | 'live-local-llm'
  | 'offline-clinical-engine';

export type RuntimeKind = 'lmstudio' | 'ollama' | 'llamacpp' | 'custom';

export type ImageModality = 'cxr' | 'dermoscopy' | 'lab-scan' | 'uploaded';

export type CalculatorId =
  | 'ckd_epi_2021'
  | 'anion_gap'
  | 'curb65'
  | 'cha2ds2_vasc'
  | 'bmi_bsa'
  | 'corrected_calcium'
  | 'meld_na'
  | 'lipid_ratios'
  | 'wells_dvt'
  | 'homa_ir';

// ---------------------------------------------------------------------------
// Hardware & Local Model Runtime Status (/api/status)
// ---------------------------------------------------------------------------

export interface GpuTelemetry {
  available: boolean;
  name: string;
  vramTotalMiB: number;
  vramFreeMiB: number;
  vramUsedMiB: number;
  driver: string;
  temperatureC?: number;
  recommendedQuantization: string;
}

export interface DetectedModel {
  id: string;
  name: string;
  runtime: RuntimeKind;
  isMedGemma: boolean;
  isGemmaFamily: boolean;
  supportsVision: boolean;
  sizeBytes?: number;
}

export interface RuntimeProbeResult {
  runtime: RuntimeKind;
  label: string;
  baseUrl: string;
  reachable: boolean;
  latencyMs: number;
  models: DetectedModel[];
  error?: string;
}

export interface SetupCommandHint {
  runtime: RuntimeKind;
  title: string;
  modelLabel: string;
  command: string;
  vramEstimateGb: string;
  notes: string;
}

export interface SystemStatusResponse {
  serverTime: string;
  port: number;
  privacyMode: 'local-only';
  gpu: GpuTelemetry;
  runtimes: RuntimeProbeResult[];
  activeEngineMode: EngineMode;
  activeRuntime: RuntimeKind | null;
  activeModel: string | null;
  setupCommands: SetupCommandHint[];
  pythonSandboxAvailable: boolean;
  pythonVersion: string;
}

// ---------------------------------------------------------------------------
// Medical Imaging & ROI Metadata
// ---------------------------------------------------------------------------

export interface NormalizedPoint {
  x: number; // [0..1]
  y: number; // [0..1]
}

export interface ImageRoiAnnotation {
  id: string;
  label: string;
  x: number; // normalized [0..1]
  y: number; // normalized [0..1]
  radius?: number; // normalized [0..1]
  width?: number; // normalized [0..1]
  height?: number; // normalized [0..1]
  organ?: OrganId;
  severity?: SeverityLevel;
  notes?: string;
}

export interface CaseImageMetadata {
  id: string;
  title: string;
  modality: ImageModality;
  url: string;
  width: number;
  height: number;
  pixelSpacingMm: number;
  caption: string;
  acquiredDate: string;
  defaultRoi?: ImageRoiAnnotation;
  annotations?: ImageRoiAnnotation[];
  windowPreset?: {
    windowWidth: number;
    windowCenter: number;
    invert?: boolean;
  };
}

// ---------------------------------------------------------------------------
// Local FHIR R4 Patient Store
// ---------------------------------------------------------------------------

export interface FhirPatient {
  resourceType: 'Patient';
  id: string;
  mrn: string;
  name: string;
  sex: 'female' | 'male';
  age: number;
  birthDate: string;
  heightCm: number;
  weightKg: number;
  smokingStatus?: string;
  allergies: string[];
}

export interface FhirCondition {
  resourceType: 'Condition';
  id: string;
  code: string;
  display: string;
  clinicalStatus: 'active' | 'resolved' | 'remission';
  onsetDate: string;
  organ?: OrganId;
  severity?: SeverityLevel;
}

export interface FhirMedicationStatement {
  resourceType: 'MedicationStatement';
  id: string;
  name: string;
  genericName: string;
  drugClass: string;
  dosage: string;
  frequency: string;
  timing?: string;
  route: string;
  status: 'active' | 'stopped' | 'on-hold';
  isOtc?: boolean;
  startDate: string;
  indication: string;
}

export interface FhirObservation {
  resourceType: 'Observation';
  id: string;
  code: string; // canonical key e.g. 'egfr', 'creatinine', 'potassium', 'hba1c'
  loinc: string;
  display: string;
  category: 'laboratory' | 'vital-signs';
  value: number;
  unit: string;
  referenceLow?: number;
  referenceHigh?: number;
  flag: 'H' | 'L' | 'N' | 'C';
  effectiveDateTime: string; // ISO date YYYY-MM-DD
  organ?: OrganId;
}

export interface LabSeriesPoint {
  date: string;
  value: number;
  flag: 'H' | 'L' | 'N' | 'C';
}

export interface LabTrendSeries {
  code: string;
  loinc: string;
  display: string;
  unit: string;
  category: 'laboratory' | 'vital-signs';
  referenceLow?: number;
  referenceHigh?: number;
  latestValue: number;
  latestDate: string;
  latestFlag: 'H' | 'L' | 'N' | 'C';
  deltaFromFirst: number;
  percentChangeFromFirst: number;
  direction: 'up' | 'down' | 'stable';
  severity: SeverityLevel;
  organ?: OrganId;
  points: LabSeriesPoint[];
}

export interface OrganStatusLink {
  organ: OrganId;
  severity: SeverityLevel;
  summary: string;
  linkedLabCodes: string[];
  linkedConditionIds: string[];
}

export interface ClinicalNoteEntry {
  id: string;
  date: string;
  author: string;
  title: string;
  text: string;
}

export interface MedInteractionAlert {
  id: string;
  severity: 'high' | 'moderate' | 'low';
  title: string;
  medicationsInvolved: string[];
  labTriggers: string[];
  mechanism: string;
  clinicalRisk: string;
  patientFriendlyExplanation: string;
  recommendedAction: string;
  affectedOrgans: OrganId[];
  citationIds: number[];
}

export interface PatientSummary {
  id: string;
  mrn: string;
  name: string;
  sex: 'female' | 'male';
  age: number;
  specialtyTag: string;
  clinicalHeadline: string;
  highestSeverity: SeverityLevel;
  activeAlertCount: number;
  interactionCount: number;
  defaultImageUrl?: string;
  primaryOrgans: OrganStatusLink[];
  isCustom?: boolean;
}

export interface PatientCaseBundle {
  patient: FhirPatient;
  specialtyTag: string;
  clinicalHeadline: string;
  chiefComplaint: string;
  conditions: FhirCondition[];
  medications: FhirMedicationStatement[];
  observations: FhirObservation[];
  labTrends: LabTrendSeries[];
  latestLabs: Record<string, FhirObservation>;
  organStatuses: OrganStatusLink[];
  interactions: MedInteractionAlert[];
  images: CaseImageMetadata[];
  defaultImageId?: string;
  clinicalNotes: ClinicalNoteEntry[];
  suggestedPrompts: {
    patient: string[];
    clinician: string[];
  };
  recommendedCalculators: CalculatorId[];
  isCustom?: boolean;
}

// ---------------------------------------------------------------------------
// Clinical Guideline Corpus (/api/guidelines)
// ---------------------------------------------------------------------------

export interface ClinicalGuidelineChunk {
  id: number;
  shortTitle: string;
  source: string;
  year: number | string;
  category:
    | 'renal'
    | 'diabetes'
    | 'medication-safety'
    | 'pulmonary'
    | 'radiology'
    | 'dermatology'
    | 'endocrine'
    | 'cardiology'
    | 'hepatology'
    | 'hematology';
  keywords: string[];
  summary: string;
  keyThresholds: string[];
  organs: OrganId[];
}

export interface CitationRef {
  id: number;
  shortTitle: string;
  source: string;
  year: number | string;
  excerpt: string;
}

// ---------------------------------------------------------------------------
// Sandboxed Python Clinical Calculators (/api/calculators, /api/calculate)
// ---------------------------------------------------------------------------

export interface CalculatorInputSpec {
  key: string;
  label: string;
  type: 'number' | 'boolean' | 'select';
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string; label: string }[];
  defaultValue: number | boolean | string;
  required: boolean;
  helpText?: string;
}

export interface CalculatorDefinition {
  id: CalculatorId;
  name: string;
  shortName: string;
  category: string;
  description: string;
  formulaText: string;
  inputs: CalculatorInputSpec[];
  citationIds: number[];
}

export interface CalculatorSecondaryValue {
  label: string;
  value: number | string;
  unit?: string;
}

export interface CalculatorResult {
  id: CalculatorId | 'custom_expression';
  name: string;
  value: number;
  unit: string;
  formatted: string;
  severity: SeverityLevel;
  interpretation: string;
  formulaText: string;
  pythonCode: string;
  inputs: Record<string, number | boolean | string>;
  citationIds: number[];
  secondaryValues?: Record<string, CalculatorSecondaryValue>;
  sandboxVerified: boolean;
  executionMs: number;
}

export interface CalculatorRunRequest {
  calculatorId?: CalculatorId;
  inputs?: Record<string, number | boolean | string>;
  expression?: string;
  variables?: Record<string, number>;
}

export interface ExpressionEvalResult {
  ok: boolean;
  expression: string;
  variables: Record<string, number>;
  value?: number;
  formatted?: string;
  error?: string;
  sandboxVerified: boolean;
  executionMs: number;
}

// ---------------------------------------------------------------------------
// Agentic Analysis (/api/analyze)
// ---------------------------------------------------------------------------

export interface AnalyzeRequest {
  patientId: string;
  prompt: string;
  mode: AudienceMode;
  imageDataUrl?: string;
  imageUrl?: string;
  roiPin?: {
    x: number;
    y: number;
    label?: string;
  };
  caliperMm?: number;
  preferredRuntime?: RuntimeKind;
  preferredModel?: string;
  customRuntimeUrl?: string;
  forceOfflineEngine?: boolean;
}

export interface ToolExecutionStep {
  id: string;
  tool:
    | 'query_fhir_records'
    | 'run_python_calculator'
    | 'check_med_interactions'
    | 'search_clinical_guidelines'
    | 'inspect_medical_image'
    | 'local_llm_inference';
  label: string;
  status: 'completed' | 'skipped' | 'fallback';
  durationMs: number;
  inputSummary: string;
  outputSummary: string;
  payload?: unknown;
}

export interface DifferentialItem {
  condition: string;
  likelihood: 'high' | 'moderate' | 'consider';
  supportingEvidence: string;
  nextDiagnosticStep: string;
  citationIds: number[];
}

export interface ActionItem {
  priority: 'urgent' | 'soon' | 'routine';
  title: string;
  detail: string;
  citationIds: number[];
}

export interface HighlightedOrganRef {
  organ: OrganId;
  severity: SeverityLevel;
  reason: string;
}

export interface AnalyzeResponse {
  id: string;
  timestamp: string;
  patientId: string;
  mode: AudienceMode;
  engineMode: EngineMode;
  runtimeUsed: RuntimeKind | 'offline-engine';
  modelUsed: string;
  latencyMs: number;
  tokensPerSec?: number;
  headline: string;
  summaryMarkdown: string;
  keyFindings: {
    title: string;
    detail: string;
    severity: SeverityLevel;
    citationIds: number[];
    organ?: OrganId;
  }[];
  differentials: DifferentialItem[];
  calculatorResults: CalculatorResult[];
  interactions: MedInteractionAlert[];
  citations: CitationRef[];
  highlightedOrgans: HighlightedOrganRef[];
  doctorQuestions: string[];
  nextSteps: ActionItem[];
  toolTrace: ToolExecutionStep[];
  safetyDisclaimer: string;
}

// ---------------------------------------------------------------------------
// Local Observations, Uploads & Doctor-Visit Prep Brief
// ---------------------------------------------------------------------------

export interface AddObservationRequest {
  code: string;
  display?: string;
  loinc?: string;
  category?: 'laboratory' | 'vital-signs';
  value: number;
  unit: string;
  referenceLow?: number;
  referenceHigh?: number;
  effectiveDateTime?: string;
  organ?: OrganId;
}

export interface UploadCaseRequest {
  patientId?: string; // If omitted or 'new', creates a new custom local patient
  patientName?: string;
  age?: number;
  sex?: 'female' | 'male';
  chiefComplaint?: string;
  clinicalNote?: string;
  imageDataUrl?: string; // data:image/png;base64,... or image/jpeg
  imageTitle?: string;
  modality?: ImageModality;
  pixelSpacingMm?: number;
  observations?: AddObservationRequest[];
  medications?: {
    name: string;
    genericName?: string;
    drugClass?: string;
    dosage: string;
    frequency?: string;
    timing?: string;
    isOtc?: boolean;
  }[];
}

export interface UploadCaseResponse {
  patientId: string;
  createdNewPatient: boolean;
  savedImage?: CaseImageMetadata;
  addedObservationsCount: number;
  addedNoteId?: string;
  bundle: PatientCaseBundle;
}

export interface PrepBriefResponse {
  patientId: string;
  generatedAt: string;
  patientName: string;
  demographics: string;
  headline: string;
  urgentAlerts: MedInteractionAlert[];
  keyLabChanges: {
    code: string;
    name: string;
    firstDate: string;
    firstValue: number;
    latestDate: string;
    latestValue: number;
    unit: string;
    deltaText: string;
    status: SeverityLevel;
  }[];
  activeMedications: {
    name: string;
    dosage: string;
    timing?: string;
    isOtc?: boolean;
    flagged: boolean;
    flagNote?: string;
  }[];
  verifiedCalculations: CalculatorResult[];
  questionsForDoctor: string[];
  suggestedFollowUpTests: string[];
  citations: CitationRef[];
  printableMarkdown: string;
}
