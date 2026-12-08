<div align="center">

# VitaLens

**100% Offline Multimodal Medical Imaging, Lab Trends, Sandboxed Python Calculators & Pure WebGL2 3D Anatomy Workbench powered by Google MedGemma 2 E4B**

[![100% Offline · Zero-Cloud](https://img.shields.io/badge/Privacy-100%25%20Offline%20%C2%B7%20Zero%20Cloud-10b981?style=flat-square)](#privacy-security--licensing)
[![Raw WebGL2 3D](https://img.shields.io/badge/3D%20Anatomy-Raw%20WebGL2%20%28Zero%203D%20Deps%29-3b82f6?style=flat-square)](#feature-highlights)
[![MedGemma 2 · HAI-DEF](https://img.shields.io/badge/AI%20Model-MedGemma%202%20E4B%20%C2%B7%20HAI--DEF-8b5cf6?style=flat-square)](#1-command-medgemma-2-e4b-local-gpu-setup)
[![License: MIT](https://img.shields.io/badge/License-MIT-0ea5e9?style=flat-square)](LICENSE)

<br />

![VitaLens Patient Workbench](docs/screenshots/01-patient-workbench.png)

</div>

---

## What VitaLens Does

**VitaLens** is a local-first clinical reasoning and personal health workbench built to run completely offline on `127.0.0.1` — keeping sensitive labs, medical images, and AI reasoning off the cloud.

It unifies a **raw WebGL2 3D glass anatomy atlas**, a **calibrated PACS-grade radiology & dermoscopy image viewer**, **longitudinal FHIR R4 biomarker trend charts with drug-lab safety alerts**, **10 real AST-sandboxed Python clinical calculators**, and **verifiable inline guideline citations** into one workspace.

### Operating Modes (Transparent Local Architecture)

| Mode | When Active | What Runs Locally |
| :--- | :--- | :--- |
| **Live MedGemma 2 E4B Local GPU Mode** | Auto-enabled whenever LM Studio (`:1234`), Ollama (`:11434`), `llama-server` (`:8080`), or a custom `127.0.0.1`/`localhost`/`[::1]` runtime is running | Real multimodal vision + text inference from your local **Google MedGemma 2** weights grounded on executed Python calculator outputs, FHIR R4 records, drug-lab alerts, and inline citations. |
| **Offline Deterministic Clinical Showcase Mode** | Default zero-setup mode when no local LLM server is running (or when forced offline) | Real local FHIR R4 queries, real isolated Python (`-I`) clinical calculator execution, real drug-lab interaction auditing, real guideline retrieval, and deterministic clinical synthesis with zero mock math and zero network calls. |

---

## Feature Highlights

- **Pure WebGL2 3D Glass Anatomy Atlas** — Custom procedural GLSL shaders and interactive 3D picking across 7 organ systems (`brain`, `lungs`, `heart`, `liver`, `kidneys`, `vascular`, `skin`) with severity-coded glow states (`normal`, `watch`, `alert`), smooth orbit/focus camera presets, and zero Three.js or external 3D engine dependencies.
- **PACS Radiology & Dermoscopy Viewer** — Real-time LUT windowing (`Default`, `Lung`, `Bone`, `Invert`, `Auto-Contrast`), brightness/contrast/zoom/pan controls, calibrated millimeter (`mm/px`) caliper measurements, ROI pin placement, and private offline PNG/JPG/WebP image upload.
- **AST-Sandboxed Python Clinical Calculators** — Executes 10 validated calculators (`CKD-EPI 2021 eGFR`, `Anion Gap & Winter's`, `CURB-65`, `CHA₂DS₂-VASc`, `BMI & BSA`, `Corrected Calcium`, `MELD-Na`, `Lipid Ratios`, `Wells DVT`, `HOMA-IR`) plus a safe math evaluator in Python isolated mode (`-I`) with strict AST validation — zero `eval`/`exec` and zero filesystem or network escape.
- **Local FHIR R4 Longitudinal Trends & Drug-Lab Safety Alerts** — Tracks multi-visit lab sparklines against clinical reference ranges and flags active hazards automatically (e.g., *Triple-Whammy* OTC Ibuprofen + Lisinopril AKI risk, Metformin eGFR dosing thresholds, Levothyroxine–Calcium 4-hour separation).
- **Verifiable Inline Guideline Citations** — Grounded against 12 structured clinical guidelines with verified publication years (KDIGO 2024 CKD, ADA 2026 Diabetes, Lapi BMJ 2013 / KDIGO 2024 Triple-Whammy, ATS/IDSA 2019 CAP, ACR 2024 Acute Respiratory Illness, AAD 2019 Melanoma, ATA 2014 Hypothyroidism, AHA/ACC 2018 Blood Cholesterol, ACC/AHA/ACCP/HRS 2023 AFib, KDIGO 2020/2024 Dyskalemia, OPTN 2016 MELD-Na / AASLD 2021 Cirrhosis, ASH 2018 VTE Diagnosis). Clicking any inline `[n]` citation opens the source drawer with exact thresholds and provenance.
- **Plain-English Patient ↔ Clinician Mode & Printable Visit Prep** — Toggle seamlessly between jargon-free Patient explanations and concise Clinician summaries, or generate a printable **Doctor Visit Prep Brief** with prioritized questions and red-flag symptoms.
- **Multi-Runtime Local GPU Auto-Detection** — Probes LM Studio, Ollama, and `llama.cpp` alongside live NVIDIA VRAM telemetry (`nvidia-smi`), with seamless fallback to the deterministic Offline Clinical Engine when no local LLM is running.

---

## Screenshot Gallery

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/02-cxr-clinician-caliper.png" alt="Chest X-Ray Clinician Mode & Calibrated Millimeter Caliper" />
      <br />
      <sub><strong>PACS Chest X-Ray &amp; Millimeter Caliper (Clinician Mode)</strong> — Calibrated <code>0.35 mm/px</code> radiograph viewer with LUT windowing presets, ROI pinning, and CURB-65 pneumonia assessment.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/03-dermoscopy-citations.png" alt="Polarized Dermoscopy Viewer & Verifiable Citation Drawer" />
      <br />
      <sub><strong>Dermoscopy &amp; Verifiable Guideline Citations</strong> — <code>0.025 mm/px</code> polarized dermoscopy viewer with inline <code>[n]</code> guideline badges, AAD ABCDE criteria, and drug-absorption interaction alerts.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/04-3d-anatomy-python.png" alt="Pure WebGL2 3D Glass Anatomy Atlas & Sandboxed Python Calculators" />
      <br />
      <sub><strong>Raw WebGL2 3D Glass Anatomy &amp; Sandboxed Python</strong> — Interactive 3D organ picking synchronized with isolated Python <code>-I</code> AST-validated clinical calculators and transparent formula output.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/05-rtx5080-medgemma-setup.png" alt="Local GPU Telemetry & MedGemma 2 E4B Model Setup Modal" />
      <br />
      <sub><strong>Local GPU Auto-Detection &amp; MedGemma 2 Setup</strong> — Live VRAM telemetry (16 GB single-GPU ready) and one-click connection checks for LM Studio, Ollama, and <code>llama-server</code>.</sub>
    </td>
  </tr>
</table>

---

## Quick Start

### Prerequisites (Windows, macOS & Linux)
- **Node.js 20+** and **npm**
- **Python 3.9+** (auto-detected across Windows `py -3.12`/`py -3`/`python` and macOS/Linux `python3`/`python` for the isolated `-I` AST-sandboxed clinical calculators)

### Build & Run (Production Workbench)

```bash
# 1. Install dependencies
npm install

# 2. Build the production frontend bundle
npm run build

# 3. Start the local full-stack server on http://127.0.0.1:3847
npm run start
```

Open **`http://127.0.0.1:3847`** in your browser.

### Development & Verification

```bash
npm run dev:all        # Hot-reload Vite frontend (127.0.0.1:5173) + live API server (127.0.0.1:3847)
npm run typecheck      # Strict TypeScript check (tsc --noEmit)
npm run test -- --run  # Vitest suite (WebGL2 geometry, React UI, Python AST sandbox & API integration)
```

---

## 1-Command MedGemma 2 E4B Local GPU Setup

VitaLens works immediately offline with its grounded **Offline Clinical Engine**. To enable live multimodal **Google MedGemma 2** inference locally, start any supported runtime below — VitaLens auto-detects it from the **GPU / Model Setup** modal:

| Runtime | Local Endpoint | 1-Command Setup | VRAM Footprint (Single 16 GB GPU) |
| :--- | :--- | :--- | :--- |
| **LM Studio** | `http://127.0.0.1:1234/v1` | `lms get unsloth/medgemma-2-E4B-it-GGUF` | **~5.1 GB** weights + **~1 GB** vision/audio projector (**100% in 16 GB VRAM**) |
| **Ollama** | `http://127.0.0.1:11434` | `ollama run hf.co/unsloth/medgemma-2-E4B-it-GGUF:UD-Q4_K_XL` | **~5.1 GB** weights + **~1 GB** vision/audio projector (**100% in 16 GB VRAM**) |
| **llama.cpp** (`E4B`) | `http://127.0.0.1:8080/v1` | `llama-server -hf unsloth/medgemma-2-E4B-it-GGUF:UD-Q4_K_XL -ngl 99` | **~5.1 GB** weights + **~1 GB** vision/audio projector (**100% in 16 GB VRAM**) |
| **llama.cpp** (`26B-A4B MoE`) | `http://127.0.0.1:8080/v1` | `llama-server -hf unsloth/medgemma-2-26B-A4B-it-GGUF:UD-Q4_K_XL -ngl 99` | **~17.0 GB** total (partial system RAM offload on 16 GB GPU) |

> **VRAM Sizing Tip**: **MedGemma 2 E4B (`UD-Q4_K_XL`)** needs ~6.1 GB combined VRAM (model + multimodal projector), leaving generous headroom for high-resolution image context and fast single-GPU inference on 8–16 GB cards (such as RTX 4070 / RTX 5080).

---

## Included Synthetic Clinical Cases

All bundled cases are **100% synthetic (zero real PHI)** and cover diverse clinical workflows:

1. **Elena Vance (62F · Renal / Metabolic / Medication Safety)** — Multi-year exact CKD-EPI 2021 eGFR decline (`69.9 → 39.8 mL/min/1.73m²` from `Scr 0.94 → 1.48 mg/dL`, KDIGO Stage G3b), hyperkalemia (`K⁺ 5.3 mEq/L`), HbA1c `8.4%`, OTC Ibuprofen + Lisinopril *Triple-Whammy* alert, Metformin renal dosing review, and a scanned CMP lab panel.
2. **Marcus Chen (54M · Pulmonary / Chest X-Ray)** — Synthetic calibrated Chest X-Ray (`0.35 mm/px`) with right lower lobe consolidation and air bronchograms, CURB-65 (`1/5`), Anion Gap (`16.0` / Albumin-Corrected `17.0 mEq/L`, Alb `3.6`), SpO₂/CRP/Procalcitonin trend monitoring, and PACS Lung/Bone/Invert presets.
3. **Priya Nair (44F · Dermatology / Lipids / Endocrine)** — Synthetic polarized dermoscopy lesion (`0.025 mm/px`, 1 mm reticule, `8.4 × 6.2 mm`), Levothyroxine–Calcium 4-hour separation alert, TSH/LDL trends, and Non-HDL (`211 mg/dL`) / TC-HDL (`5.59`) / TG-HDL (`4.65`) lipid ratio calculations.
4. **Private Local Upload (`+ Upload`)** — Drag-and-drop any local PNG, JPG, or WebP medical image into `data/user-uploads/` (git-ignored) for immediate LUT windowing, calibrated caliper measurement, ROI pinning, and local analysis.

---

## Project Structure

```text
vitalens/
├── src/
│   ├── anatomy3d/          # Pure WebGL2 engine, GLSL shaders, procedural organ meshes & math3d
│   ├── components/         # PACS viewer, Lab trends, Python calculators, Citation drawer, Copilot, Modals
│   └── shared/             # Shared TypeScript contracts (FHIR, calculators, citations, system status)
├── server/
│   ├── index.ts            # Local 127.0.0.1 HTTP API server & static dist/ host
│   ├── medgemmaClient.ts   # Multi-runtime local LLM detector, NVIDIA telemetry & grounded clinical engine
│   ├── clinical_sandbox.py # Isolated Python (-I) AST-validated clinical calculators & math evaluator
│   ├── fhirStore.ts        # Local synthetic FHIR R4 case bundles & private upload resolver
│   └── guidelines.ts       # 12 structured clinical guideline references for inline citations
├── scripts/                # Deterministic synthetic case & calibrated medical image generator
└── docs/screenshots/       # Audited workbench screenshots
```

---

## Privacy, Security & Licensing

### Not a Medical Device
> **IMPORTANT MEDICAL SAFETY NOTICE:** VitaLens is strictly an **educational, research, and doctor-visit preparation workbench**. **VitaLens is NOT a medical device**, has not been cleared or approved by the FDA or any regulatory authority, and **must NOT be used for medical diagnosis, triage, or treatment prescriptions**. Always consult a qualified, licensed healthcare professional for medical evaluation and decisions. In an emergency, seek immediate emergency medical care.

### Local-Only Privacy & Security Guarantees
- **Strictly Loopback (`127.0.0.1`) & Zero-Cloud**: Both the backend API and Vite dev server bind explicitly to `127.0.0.1` (never `0.0.0.0`). Runtime has **zero external CDN scripts/fonts/trackers**, **zero telemetry**, **zero cloud uploads**, and **zero microphone/voice capture**.
- **SSRF & Exfiltration Prevention**: Any custom runtime URL is parsed via `new URL()` and strictly restricted to `http://` or `https://` on `127.0.0.1`, `localhost`, or `[::1]` (non-local hosts and non-HTTP schemes return HTTP 400).
- **Hardened Upload & Sandbox Isolation**: Uploaded images (`data/user-uploads/`, git-ignored) are validated by binary magic bytes (PNG/JPEG/WebP only), capped at 15 MB JSON / 10 MB image payload, and served with strict filename allowlisting and `path.resolve` containment. Python calculators run in isolated mode (`-I`) with an AST whitelist (zero `eval`/`exec`).
- **Zero Real PHI**: Every bundled patient profile, lab trajectory, and medical image is 100% synthetically generated.

### Licensing & Model Terms
- **VitaLens Source Code**: Released under the **[MIT License](LICENSE)** (Copyright © 2026 VitaLens Contributors).
- **Google MedGemma 2 Model Weights**: Model weights are **not** bundled in this repository and are separately governed by Google's **Health AI Developer Foundations (HAI-DEF) Terms of Use**. Users downloading or running MedGemma 2 locally via LM Studio, Ollama, or `llama.cpp` must review and comply with the HAI-DEF Terms of Use.
