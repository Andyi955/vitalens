import type {
  CitationRef,
  ClinicalGuidelineChunk,
  FhirMedicationStatement,
  FhirObservation,
  MedInteractionAlert,
  OrganId,
} from '../src/shared/types.js';

export const CLINICAL_GUIDELINES: ClinicalGuidelineChunk[] = [
  {
    id: 1,
    shortTitle: 'KDIGO 2024 Clinical Practice Guideline for CKD',
    source: 'Kidney Disease: Improving Global Outcomes (KDIGO) CKD Work Group (Kidney Int)',
    year: 2024,
    category: 'renal',
    keywords: [
      'ckd',
      'egfr',
      'creatinine',
      'uacr',
      'albuminuria',
      'g3a',
      'g3b',
      'kidney',
      'renal',
      'ckd-epi',
      'bicarbonate',
      'acidosis',
      'sglt2',
    ],
    summary:
      'Use the race-free 2021 CKD-EPI equation to stage GFR (G3a: 45–59, G3b: 30–44, G4: 15–29 mL/min/1.73m²) alongside urine albumin-to-creatinine ratio (A2: 30–300 mg/g, A3: >300 mg/g). Progressive eGFR decline >5 mL/min/1.73m² per year or Stage G3b with albuminuria warrants prompt medication safety audit, nephrotoxin elimination, SGLT2 inhibitor evaluation, and bicarbonate/potassium surveillance.',
    keyThresholds: [
      'eGFR 30–44 mL/min/1.73m² = KDIGO Stage G3b (high progression risk when paired with UACR >=30 mg/g)',
      'UACR 30–300 mg/g = Category A2 moderately increased albuminuria',
      'Serum bicarbonate <22 mEq/L suggests early CKD-associated metabolic acidosis',
    ],
    organs: ['kidneys', 'vascular'],
  },
  {
    id: 2,
    shortTitle: 'ADA Standards of Care in Diabetes — 2026',
    source: 'American Diabetes Association — Standards of Care in Diabetes (Diabetes Care)',
    year: 2026,
    category: 'diabetes',
    keywords: [
      'diabetes',
      'hba1c',
      'glucose',
      'metformin',
      'egfr',
      'nephropathy',
      'homa-ir',
      'insulin',
      'sglt2',
      'glp-1',
      'lactic acidosis',
    ],
    summary:
      'Target HbA1c <7.0% for most nonpregnant adults with type 2 diabetes while avoiding hypoglycemia. Metformin may be continued with reassessment and a reduced maximum dose (<=1000 mg/day) when eGFR falls to 30–44 mL/min/1.73m², should not be newly initiated below eGFR 45, and is contraindicated when eGFR <30 mL/min/1.73m² due to lactic acidosis risk. Add an SGLT2 inhibitor or GLP-1 RA for cardiorenal protection in diabetic kidney disease.',
    keyThresholds: [
      'HbA1c >=8.0% indicates sub-optimal glycemic control requiring regimen adjustment',
      'Metformin eGFR 30–44: review risk/benefit, cap dose <=1000 mg/day, monitor eGFR every 3 months',
      'Metformin eGFR <30: contraindicated (discontinue immediately)',
    ],
    organs: ['kidneys', 'vascular', 'heart'],
  },
  {
    id: 3,
    shortTitle: 'Triple-Whammy Nephrotoxicity — Lapi et al. & KDIGO',
    source: 'Lapi et al. (BMJ 2013) & KDIGO 2024 CKD/AKI Medication Safety Guidance',
    year: '2013 / 2024',
    category: 'medication-safety',
    keywords: [
      'nsaid',
      'ibuprofen',
      'naproxen',
      'lisinopril',
      'ace',
      'arb',
      'triple whammy',
      'aki',
      'hyperkalemia',
      'potassium',
      'creatinine',
      'nephrotoxin',
    ],
    summary:
      'Co-administration of NSAIDs (e.g., OTC ibuprofen) with RAAS inhibitors (ACE-I such as lisinopril or ARBs) in chronic kidney disease precipitates acute hemodynamic kidney injury ("Triple-Whammy" physiology): NSAIDs block prostaglandin-mediated afferent arteriolar dilation while ACE inhibitors dilate the efferent arteriole, sharply lowering glomerular filtration pressure and impairing renal potassium excretion.',
    keyThresholds: [
      'OTC NSAID + ACE-I/ARB + eGFR <60 = High-Alert AKI & hyperkalemia hazard',
      'Serum K+ >5.1 mEq/L on ACE-I + NSAID warrants stopping OTC NSAIDs and rechecking BMP within 3–7 days',
      'Consider non-NSAID analgesia (topical diclofenac cautious, acetaminophen, physical therapy) for osteoarthritis',
    ],
    organs: ['kidneys', 'heart', 'vascular'],
  },
  {
    id: 4,
    shortTitle: 'ATS/IDSA Community-Acquired Pneumonia Guideline',
    source: 'ATS/IDSA Diagnosis and Treatment of Adults with Community-Acquired Pneumonia (AJRCCM)',
    year: 2019,
    category: 'pulmonary',
    keywords: [
      'pneumonia',
      'cap',
      'curb-65',
      'curb65',
      'spo2',
      'hypoxemia',
      'procalcitonin',
      'crp',
      'wbc',
      'antibiotics',
      'consolidation',
      'anion gap',
    ],
    summary:
      'Use validated severity scores (CURB-65 or PSI) alongside clinical judgment—particularly arterial oxygenation (SpO₂ <94% on room air), tachypnea, lactate/anion gap, and multilobar involvement—to guide site-of-care decisions. Elevated procalcitonin (>0.5 ng/mL), high CRP, leukocytosis, and focal lobar consolidation strongly support bacterial CAP requiring prompt empiric antimicrobial therapy.',
    keyThresholds: [
      'CURB-65 = 0–1 (0.6–2.7% 30d mortality): outpatient or observation, BUT SpO₂ <=93% independently favors supplemental O₂ & inpatient/observation monitoring',
      'CURB-65 >=2 (6.8%+ mortality): inpatient hospitalization recommended',
      'Procalcitonin >=0.5 ng/mL strongly favors bacterial etiology over purely viral bronchitis',
    ],
    organs: ['lungs', 'heart'],
  },
  {
    id: 5,
    shortTitle: 'ACR Appropriateness Criteria: Acute Respiratory Illness',
    source: 'American College of Radiology (ACR) Appropriateness Criteria: Acute Respiratory Illness in Immunocompetent Patients (JACR)',
    year: 2024,
    category: 'radiology',
    keywords: [
      'cxr',
      'chest x-ray',
      'radiograph',
      'rll',
      'right lower lobe',
      'air bronchogram',
      'costophrenic',
      'effusion',
      'ctr',
      'cardiothoracic',
    ],
    summary:
      'On upright PA chest radiography, lobar airspace consolidation with visible air bronchograms and silhouette obscuration confirms alveolar filling (pneumonia vs edema/hemorrhage). Mild costophrenic sulcus blunting raises concern for a small parapneumonic pleural effusion (~175–250 mL threshold on PA film); lateral decubitus view or point-of-care thoracic ultrasound can assess fluid mobility and size. Normal PA cardiothoracic ratio is <=0.50.',
    keyThresholds: [
      'Air bronchograms within hazy opacity = hallmark of parenchymal airspace consolidation',
      'Blunted costophrenic angle = evaluate for parapneumonic effusion via POCUS or lateral view',
      'Cardiothoracic ratio (CTR) <=0.50 on upright PA radiograph = normal cardiac silhouette',
    ],
    organs: ['lungs', 'heart'],
  },
  {
    id: 6,
    shortTitle: 'AAD Primary Cutaneous Melanoma Guideline',
    source: 'American Academy of Dermatology (AAD) Guidelines of Care for the Management of Primary Cutaneous Melanoma (JAAD)',
    year: 2019,
    category: 'dermatology',
    keywords: [
      'dermoscopy',
      'melanoma',
      'nevus',
      'abcde',
      'pigment network',
      'blue-gray veil',
      'scalloped',
      'asymmetry',
      'biopsy',
      'skin',
      'lesion',
    ],
    summary:
      'Evaluate pigmented cutaneous lesions systematically using ABCDE criteria (Asymmetry, Border irregularity/scalloping, Color variegation, Diameter >6 mm, Evolution) plus polarized dermoscopic structures. Lesions exceeding 6 mm with dual pigment distribution, atypical reticulated pigment network, irregular peripheral globules, or an eccentric blue-gray veil warrant prompt dermatology evaluation and full-thickness excisional biopsy rather than watchful waiting.',
    keyThresholds: [
      'Diameter >6.0 mm (e.g., 8.4 × 6.2 mm) + asymmetry + border scalloping = high-priority ABCDE referral criteria',
      'Eccentric blue-gray veil + atypical brown pigment network = high-specificity dermoscopic warning signs',
      'Preferred diagnostic sampling: complete excisional biopsy with 1–3 mm clinical margins (avoid superficial shave)',
    ],
    organs: ['skin'],
  },
  {
    id: 7,
    shortTitle: 'ATA Guidelines for the Treatment of Hypothyroidism',
    source: 'American Thyroid Association (ATA) Task Force on Thyroid Hormone Replacement — Guidelines for the Treatment of Hypothyroidism (Thyroid)',
    year: 2014,
    category: 'endocrine',
    keywords: [
      'thyroid',
      'levothyroxine',
      'tsh',
      'free t4',
      'calcium',
      'calcium carbonate',
      'absorption',
      'hypothyroidism',
      'interaction',
      'timing',
    ],
    summary:
      'Calcium carbonate, ferrous sulfate, and polyvalent cations bind levothyroxine in the gastrointestinal lumen, reducing oral bioavailability by 20–40% and causing persistent or worsening biochemical hypothyroidism (rising TSH, falling Free T4) despite nominal dose adherence. Separate levothyroxine and calcium supplements by at least 4 hours (e.g., levothyroxine 30–60 min before breakfast on an empty stomach, calcium with lunch or dinner) and recheck TSH/Free T4 in 6–8 weeks.',
    keyThresholds: [
      'Separate levothyroxine and calcium carbonate by >=4 hours',
      'TSH >4.5 mIU/L with Free T4 <0.82 ng/dL = overt biochemical hypothyroidism',
      'Recheck TSH & Free T4 6–8 weeks after correcting administration timing before escalating dose',
    ],
    organs: ['brain', 'vascular', 'heart'],
  },
  {
    id: 8,
    shortTitle: 'AHA/ACC Multisociety Blood Cholesterol Guideline',
    source: 'AHA/ACC/AACVPR/AAPA/ABC/ACPM/ADA/AGS/APhA/ASPC/NLA/PCNA Guideline on the Management of Blood Cholesterol (Circulation / JACC)',
    year: 2018,
    category: 'cardiology',
    keywords: [
      'cholesterol',
      'ldl',
      'hdl',
      'non-hdl',
      'triglycerides',
      'lipid',
      'statin',
      'ascvd',
      'hypothyroidism',
      'tg/hdl',
      'tc/hdl',
    ],
    summary:
      'Non-HDL cholesterol (Total Cholesterol minus HDL) captures all atherogenic apoB-containing lipoproteins; Non-HDL >=190 mg/dL, TC/HDL >=5.0, or TG/HDL >=3.5 signals elevated cardiometabolic risk. Critically, overt hypothyroidism reduces hepatic LDL-receptor clearance and is a classic reversible cause of secondary hypercholesterolemia—restore euthyroid status before committing to lifelong statin intensification.',
    keyThresholds: [
      'Non-HDL <130 mg/dL optimal; >=190 mg/dL markedly elevated atherogenic burden',
      'TG/HDL >=3.5 correlates with insulin resistance and small dense LDL phenotype',
      'Always treat overt hypothyroidism (TSH >4.5, low Free T4) and repeat fasting lipid panel in 8–12 weeks',
    ],
    organs: ['vascular', 'heart', 'liver'],
  },
  {
    id: 9,
    shortTitle: 'ACC/AHA/ACCP/HRS Atrial Fibrillation Guideline',
    source: 'ACC/AHA/ACCP/HRS Guideline for the Diagnosis and Management of Atrial Fibrillation (Circulation / JACC)',
    year: 2023,
    category: 'cardiology',
    keywords: [
      'atrial fibrillation',
      'afib',
      'cha2ds2-vasc',
      'stroke',
      'anticoagulation',
      'doac',
      'heart',
    ],
    summary:
      'Stratify ischemic stroke risk in atrial fibrillation with CHA₂DS₂-VASc. Direct oral anticoagulants (DOACs) are recommended for men with score >=2 and women with score >=3 (annual stroke risk >=2.2%/year), with renal dose adjustment required when eGFR/CrCl declines.',
    keyThresholds: [
      'Non-sex CHA₂DS₂-VASc >=2 -> oral anticoagulation strongly recommended',
      'Non-sex CHA₂DS₂-VASc = 1 -> individualized shared decision-making',
    ],
    organs: ['heart', 'brain', 'vascular'],
  },
  {
    id: 10,
    shortTitle: 'KDIGO Potassium Management & Electrolyte Safety',
    source: 'KDIGO Controversies Conference on Dyskalemia (Clase et al., Kidney Int 2020) & KDIGO 2024 CKD Guideline',
    year: '2020 / 2024',
    category: 'renal',
    keywords: [
      'potassium',
      'hyperkalemia',
      'calcium',
      'albumin',
      'corrected calcium',
      'ecg',
      'electrolyte',
    ],
    summary:
      'Confirm elevated serum potassium on a non-hemolyzed specimen and evaluate offending drugs (NSAIDs, ACE-I/ARB, potassium-sparing diuretics) and acidosis. Serum K+ 5.2–5.9 mEq/L warrants medication adjustment, dietary potassium review, and repeat BMP; K+ >=6.0 mEq/L or ECG changes require urgent emergency stabilization. Always correct total serum calcium for albumin via Payne equation.',
    keyThresholds: [
      'Serum K+ >5.1 mEq/L on non-hemolyzed draw = true hyperkalemia requiring drug reconciliation',
      'Serum K+ >=6.0 mEq/L or peaked T-waves = medical emergency',
      'Payne Corrected Ca = Ca + 0.8 × (4.0 - Albumin); normal 8.5–10.5 mg/dL',
    ],
    organs: ['kidneys', 'heart'],
  },
  {
    id: 11,
    shortTitle: 'OPTN/UNOS MELD-Na Policy & AASLD Cirrhosis Guidance',
    source: 'OPTN/UNOS MELD-Na Allocation Policy (2016) & AASLD Practice Guidance on Cirrhosis (Biggins et al., Hepatology 2021)',
    year: '2016 / 2021',
    category: 'hepatology',
    keywords: ['meld', 'meld-na', 'liver', 'cirrhosis', 'bilirubin', 'inr', 'hepatic', 'sodium'],
    summary:
      'The MELD-Na score incorporates serum bilirubin, INR, creatinine, and sodium (clamped 125–137 mEq/L when initial MELD >11) to predict 90-day mortality in cirrhosis and guide hepatology / transplant referral.',
    keyThresholds: [
      'MELD-Na <10: ~1.9% 90-day mortality',
      'MELD-Na >=15: evaluate for liver transplant referral',
      'MELD-Na >=20: high 90-day mortality (~19.6%+)',
    ],
    organs: ['liver'],
  },
  {
    id: 12,
    shortTitle: 'ASH Venous Thromboembolism Diagnosis Guideline',
    source: 'American Society of Hematology (ASH) Guidelines for Management of Venous Thromboembolism: Diagnosis (Blood Advances)',
    year: 2018,
    category: 'hematology',
    keywords: ['dvt', 'wells', 'thrombosis', 'venous', 'ultrasound', 'd-dimer', 'swelling', 'vascular'],
    summary:
      'Apply the two-tier Wells DVT clinical decision rule before imaging. A score <=1 ("DVT Unlikely") permits initial high-sensitivity D-dimer testing to safely exclude thrombosis; a score >=2 ("DVT Likely") warrants direct proximal compression venous ultrasonography.',
    keyThresholds: [
      'Wells DVT <=1: DVT Unlikely -> high-sensitivity D-dimer first',
      'Wells DVT >=2: DVT Likely -> direct duplex compression ultrasound',
    ],
    organs: ['vascular', 'lungs'],
  },
];

export function getGuidelineById(id: number): ClinicalGuidelineChunk | undefined {
  return CLINICAL_GUIDELINES.find((g) => g.id === id);
}

export function getCitationsByIds(ids: number[]): CitationRef[] {
  const unique = Array.from(new Set(ids)).sort((a, b) => a - b);
  const refs: CitationRef[] = [];
  for (const id of unique) {
    const chunk = getGuidelineById(id);
    if (chunk) {
      refs.push({
        id: chunk.id,
        shortTitle: chunk.shortTitle,
        source: chunk.source,
        year: chunk.year,
        excerpt: chunk.summary,
      });
    }
  }
  return refs;
}

export function searchClinicalGuidelines(
  query: string,
  organs: OrganId[] = [],
  limit = 5,
): ClinicalGuidelineChunk[] {
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const scored = CLINICAL_GUIDELINES.map((chunk) => {
    let score = 0;
    const haystack = `${chunk.shortTitle} ${chunk.summary} ${chunk.keywords.join(' ')} ${chunk.keyThresholds.join(' ')}`.toLowerCase();

    for (const token of tokens) {
      if (chunk.keywords.some((k) => k.includes(token) || token.includes(k))) {
        score += 4;
      } else if (haystack.includes(token)) {
        score += 2;
      }
    }
    for (const organ of organs) {
      if (chunk.organs.includes(organ)) {
        score += 2.5;
      }
    }
    return { chunk, score };
  });

  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.chunk.id - b.chunk.id)
    .slice(0, limit)
    .map((s) => s.chunk);
}

// ---------------------------------------------------------------------------
// Structured Medication-Lab Interaction Checker
// ---------------------------------------------------------------------------

function matchMed(meds: FhirMedicationStatement[], patterns: RegExp[]): FhirMedicationStatement | undefined {
  return meds.find(
    (m) =>
      m.status === 'active' &&
      patterns.some(
        (re) => re.test(m.name) || re.test(m.genericName) || re.test(m.drugClass),
      ),
  );
}

export function checkMedInteractions(
  medications: FhirMedicationStatement[],
  latestLabs: Record<string, FhirObservation>,
): MedInteractionAlert[] {
  const alerts: MedInteractionAlert[] = [];

  const nsaid = matchMed(medications, [/ibuprofen/i, /naproxen/i, /meloxicam/i, /celecoxib/i, /ketorolac/i, /diclofenac/i, /\bnsaid\b/i]);
  const raas = matchMed(medications, [/lisinopril/i, /enalapril/i, /ramipril/i, /benazepril/i, /losartan/i, /valsartan/i, /irbesartan/i, /ace[\s-]?i/i, /\barb\b/i]);
  const metformin = matchMed(medications, [/metformin/i, /biguanide/i]);
  const levothyroxine = matchMed(medications, [/levothyroxine/i, /synthroid/i, /thyroid hormone/i]);
  const calcium = matchMed(medications, [/calcium/i, /tums/i, /iron/i, /ferrous/i]);

  const egfr = latestLabs.egfr?.value;
  const creatinine = latestLabs.creatinine?.value;
  const potassium = latestLabs.potassium?.value;
  const bicarb = latestLabs.bicarbonate?.value;
  const tsh = latestLabs.tsh?.value;
  const freeT4 = latestLabs.free_t4?.value;

  // 1. Triple-Whammy: NSAID + ACE-I/ARB + CKD / Hyperkalemia
  const hasCkd = (egfr !== undefined && egfr < 60) || (creatinine !== undefined && creatinine > 1.2);
  if (nsaid && raas && hasCkd) {
    const labTriggers: string[] = [];
    if (egfr !== undefined) labTriggers.push(`eGFR ${egfr} mL/min/1.73m²`);
    if (creatinine !== undefined) labTriggers.push(`Creatinine ${creatinine} mg/dL`);
    if (potassium !== undefined && potassium > 5.0) labTriggers.push(`Potassium ${potassium} mEq/L (H)`);

    alerts.push({
      id: 'triple-whammy-nsaid-raas-ckd',
      severity: 'high',
      title: 'High-Alert Triple-Whammy: OTC NSAID + ACE Inhibitor + CKD & Hyperkalemia',
      medicationsInvolved: [`${nsaid.name} (${nsaid.dosage})`, `${raas.name} (${raas.dosage})`],
      labTriggers,
      mechanism:
        'NSAIDs inhibit renal prostaglandins needed to dilate the afferent glomerular arteriole while ACE inhibitors dilate the efferent arteriole—simultaneously collapsing glomerular filtration pressure and suppressing aldosterone-mediated potassium excretion.',
      clinicalRisk:
        `Acute-on-chronic kidney injury (eGFR ${egfr ?? 'low'}, Cr ${creatinine ?? 'elevated'}) and progressive hyperkalemia${potassium !== undefined ? ` (K⁺ ${potassium} mEq/L)` : ''} risking cardiac arrhythmia if unchecked.`,
      patientFriendlyExplanation:
        `Taking over-the-counter ${nsaid.genericName} alongside your blood pressure medicine (${raas.genericName}) puts double stress on your kidneys' blood flow, which can make kidney numbers drop faster and push potassium levels too high (${potassium ?? 'elevated'}).`,
      recommendedAction:
        'Discuss stopping OTC ibuprofen immediately with your clinician, explore kidney-safe knee pain alternatives (e.g., acetaminophen, physical therapy), and recheck a Basic Metabolic Panel (BMP) within 3–7 days.',
      affectedOrgans: ['kidneys', 'heart', 'vascular'],
      citationIds: [3, 1, 10],
    });
  } else if (nsaid && hasCkd) {
    alerts.push({
      id: 'nsaid-ckd-nephrotoxicity',
      severity: 'high',
      title: 'Nephrotoxic Medication Alert: Systemic NSAID in Chronic Kidney Disease',
      medicationsInvolved: [`${nsaid.name} (${nsaid.dosage})`],
      labTriggers: [
        ...(egfr !== undefined ? [`eGFR ${egfr} mL/min/1.73m²`] : []),
        ...(creatinine !== undefined ? [`Creatinine ${creatinine} mg/dL`] : []),
      ],
      mechanism: 'Prostaglandin inhibition reduces afferent renal blood flow in compromised nephrons.',
      clinicalRisk: 'Accelerated eGFR decline, sodium/fluid retention, and hyperkalemia.',
      patientFriendlyExplanation:
        'Anti-inflammatory pain pills like ibuprofen can reduce blood flow to kidneys that are already working harder than usual.',
      recommendedAction: 'Review with clinician to stop systemic NSAIDs and select kidney-safe pain management.',
      affectedOrgans: ['kidneys'],
      citationIds: [3, 1],
    });
  } else if (raas && potassium !== undefined && potassium >= 5.2) {
    alerts.push({
      id: 'raas-hyperkalemia',
      severity: 'moderate',
      title: 'RAAS Inhibitor + Elevated Serum Potassium',
      medicationsInvolved: [`${raas.name} (${raas.dosage})`],
      labTriggers: [`Potassium ${potassium} mEq/L (H)`],
      mechanism: 'ACE-I/ARB therapy lowers aldosterone secretion, reducing distal renal potassium excretion.',
      clinicalRisk: 'Progressive hyperkalemia risking conduction abnormalities.',
      patientFriendlyExplanation:
        'Your blood pressure medication can raise potassium levels; your doctor should review your dose and repeat a blood check.',
      recommendedAction: 'Confirm non-hemolyzed K⁺, review dietary potassium & interacting OTC meds, and consider RAAS dose adjustment or potassium binder.',
      affectedOrgans: ['kidneys', 'heart'],
      citationIds: [1, 10],
    });
  }

  // 2. Metformin + eGFR < 45 renal ceiling / < 30 contraindication
  if (metformin && egfr !== undefined && egfr < 45) {
    const severe = egfr < 30;
    const triggers = [`eGFR ${egfr} mL/min/1.73m²`];
    if (bicarb !== undefined && bicarb < 22) {
      triggers.push(`CO₂/Bicarb ${bicarb} mEq/L (L)`);
    }

    alerts.push({
      id: 'metformin-renal-ceiling',
      severity: severe ? 'high' : 'moderate',
      title: severe
        ? 'Contraindicated: Metformin at eGFR < 30 mL/min/1.73m²'
        : 'Renal Dose Ceiling Review: Metformin at eGFR < 45 mL/min/1.73m²',
      medicationsInvolved: [`${metformin.name} (${metformin.dosage} ${metformin.frequency})`],
      labTriggers: triggers,
      mechanism:
        'Metformin is cleared exclusively unchanged by the kidneys; reduced GFR increases plasma drug accumulation and risk of metformin-associated lactic acidosis (MALA), especially with intercurrent AKI or low bicarbonate.',
      clinicalRisk: severe
        ? 'Metformin is contraindicated below eGFR 30 due to elevated lactic acidosis risk.'
        : `Current regimen (${metformin.dosage} ${metformin.frequency}) warrants renal dose-ceiling review (<=1000 mg/day cap recommended in KDIGO G3b: eGFR 30–44; avoid initiation <45; hold immediately if <30 or during acute illness).`,
      patientFriendlyExplanation:
        severe
          ? 'Because kidney filtration is below 30, metformin can build up in the body and should be stopped with your doctor right away.'
          : `Because your kidney filtration (eGFR ${egfr}) has dipped below 45, guidelines recommend reviewing your metformin dose—often reducing it to no more than 1,000 mg per day—and discussing kidney-protective diabetes options.`,
      recommendedAction: severe
        ? 'Discontinue metformin promptly and transition to renal-safe glycemic therapy (GLP-1 RA, DPP-4i, or insulin as appropriate).'
        : 'Ask clinician about capping Metformin to <=1000 mg/day, adding a kidney-protective SGLT2 inhibitor (safe to initiate down to eGFR 20), and rechecking BMP after stopping NSAIDs.',
      affectedOrgans: ['kidneys', 'vascular'],
      citationIds: [2, 1],
    });
  }

  // 3. Levothyroxine + Calcium Carbonate absorption binding interaction
  if (levothyroxine && calcium) {
    const tshHigh = tsh !== undefined && tsh > 4.5;
    const timingNote = `${levothyroxine.timing ?? ''} ${calcium.timing ?? ''}`.toLowerCase();
    const takenTogether =
      timingNote.includes('together') ||
      (timingNote.includes('am') && (calcium.timing?.toLowerCase().includes('am') || calcium.name.toLowerCase().includes('am')));

    const triggers: string[] = [];
    if (tsh !== undefined) triggers.push(`TSH ${tsh} mIU/L${tshHigh ? ' (H)' : ''}`);
    if (freeT4 !== undefined) triggers.push(`Free T4 ${freeT4} ng/dL${freeT4 < 0.82 ? ' (L)' : ''}`);
    if (latestLabs.ldl && latestLabs.ldl.value >= 130) {
      triggers.push(`Secondary LDL ${latestLabs.ldl.value} mg/dL (H)`);
    }

    alerts.push({
      id: 'levothyroxine-calcium-binding',
      severity: tshHigh ? 'high' : 'moderate',
      title: 'Drug-Supplement Binding Interaction: Levothyroxine + Calcium Carbonate',
      medicationsInvolved: [
        `${levothyroxine.name} (${levothyroxine.dosage}${levothyroxine.timing ? `, ${levothyroxine.timing}` : ''})`,
        `${calcium.name} (${calcium.dosage}${calcium.timing ? `, ${calcium.timing}` : ''})`,
      ],
      labTriggers: triggers,
      mechanism:
        'Calcium carbonate forms insoluble chelation complexes with levothyroxine in the gut lumen, reducing thyroid hormone absorption by 20–40%.',
      clinicalRisk:
        tshHigh
          ? `Explains progressive biochemical hypothyroidism (TSH ${tsh} mIU/L, Free T4 ${freeT4 ?? 'low'} ng/dL) and likely drives secondary elevation in LDL/Non-HDL cholesterol despite taking prescribed tablets${takenTogether ? ' together in the morning' : ''}.`
          : 'Concurrent dosing reduces levothyroxine absorption and can destabilize TSH control.',
      patientFriendlyExplanation:
        'Taking calcium pills at the same time as thyroid medication (levothyroxine) blocks your stomach from absorbing the thyroid hormone properly—which can explain why your TSH went up, Free T4 went down, and cholesterol climbed.',
      recommendedAction:
        'Separate Levothyroxine and Calcium Carbonate by at least 4 hours (e.g., take Levothyroxine first thing in the morning with water on an empty stomach, and move Calcium Carbonate to lunch or dinner). Recheck TSH, Free T4, and lipids in 6–8 weeks before escalating doses.',
      affectedOrgans: ['brain', 'vascular'],
      citationIds: [7, 8],
    });
  }

  return alerts;
}
