#!/usr/bin/env python3
"""
VitaLens Isolated Clinical Calculator & Safe Math Expression Sandbox.
Executed in Python isolated mode (`-I`) with strict AST validation (zero eval/exec,
zero network/filesystem/import escape). Reads a JSON request on stdin and emits
JSON on stdout.
"""

from __future__ import annotations

import ast
import json
import math
import operator
import sys
from typing import Any

# ---------------------------------------------------------------------------
# Strict AST-based mathematical expression evaluator (zero eval/exec!)
# ---------------------------------------------------------------------------

SAFE_MATH_FUNCS: dict[str, Any] = {
    "sqrt": math.sqrt,
    "log": math.log,
    "log10": math.log10,
    "exp": math.exp,
    "pow": math.pow,
    "floor": math.floor,
    "ceil": math.ceil,
    "fabs": math.fabs,
    "sin": math.sin,
    "cos": math.cos,
    "tan": math.tan,
}

SAFE_BUILTINS: dict[str, Any] = {
    "min": min,
    "max": max,
    "abs": abs,
    "round": round,
    **SAFE_MATH_FUNCS,
}

SAFE_CONSTANTS: dict[str, float] = {
    "pi": math.pi,
    "e": math.e,
}

SAFE_BINOPS: dict[type[ast.operator], Any] = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
}

SAFE_UNARYOPS: dict[type[ast.unaryop], Any] = {
    ast.UAdd: operator.pos,
    ast.USub: operator.neg,
}


class SandboxSecurityError(ValueError):
    """Raised when an expression attempts disallowed operations or escapes."""


def safe_eval_expression(expression: str, variables: dict[str, float] | None = None) -> float:
    if not isinstance(expression, str) or not expression.strip():
        raise SandboxSecurityError("Expression must be a non-empty string.")
    if len(expression) > 512:
        raise SandboxSecurityError("Expression exceeds maximum allowed length (512 chars).")
    if "__" in expression:
        raise SandboxSecurityError("Dunder attribute or identifier access is forbidden in sandbox.")

    env: dict[str, float] = {}
    for k, v in (variables or {}).items():
        if not isinstance(k, str) or not k.isidentifier() or k.startswith("_"):
            raise SandboxSecurityError(f"Invalid variable name: {k!r}")
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(float(v)):
            raise SandboxSecurityError(f"Variable {k!r} must be a finite numeric value.")
        env[k] = float(v)

    try:
        tree = ast.parse(expression, mode="eval")
    except SyntaxError as exc:
        raise SandboxSecurityError(f"Invalid expression syntax: {exc.msg}") from exc

    node_count = 0

    def _eval(node: ast.AST) -> float:
        nonlocal node_count
        node_count += 1
        if node_count > 200:
            raise SandboxSecurityError("Expression AST complexity exceeds sandbox limit.")

        if isinstance(node, ast.Expression):
            return _eval(node.body)

        if isinstance(node, ast.Constant):
            if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
                raise SandboxSecurityError("Only numeric literals are allowed.")
            val = float(node.value)
            if not math.isfinite(val):
                raise SandboxSecurityError("Non-finite numeric literal rejected.")
            return val

        if isinstance(node, ast.Name):
            if node.id.startswith("_"):
                raise SandboxSecurityError(f"Access to private identifier {node.id!r} is forbidden.")
            if node.id in env:
                return env[node.id]
            if node.id in SAFE_CONSTANTS:
                return SAFE_CONSTANTS[node.id]
            raise SandboxSecurityError(f"Unknown or disallowed identifier: {node.id!r}")

        if isinstance(node, ast.Attribute):
            if (
                isinstance(node.value, ast.Name)
                and node.value.id == "math"
                and node.attr in SAFE_CONSTANTS
            ):
                return SAFE_CONSTANTS[node.attr]
            raise SandboxSecurityError("Attribute traversal is forbidden in sandbox.")

        if isinstance(node, ast.UnaryOp):
            op_type = type(node.op)
            if op_type not in SAFE_UNARYOPS:
                raise SandboxSecurityError(f"Unary operator {op_type.__name__} is not allowed.")
            return float(SAFE_UNARYOPS[op_type](_eval(node.operand)))

        if isinstance(node, ast.BinOp):
            op_type = type(node.op)
            left = _eval(node.left)
            right = _eval(node.right)
            if op_type is ast.Pow:
                if abs(right) > 100 or (abs(left) > 1e6 and abs(right) > 6):
                    raise SandboxSecurityError("Exponent exceeds safe sandbox bounds.")
                res = float(math.pow(left, right))
            elif op_type in SAFE_BINOPS:
                if op_type in (ast.Div, ast.FloorDiv, ast.Mod) and right == 0.0:
                    raise SandboxSecurityError("Division by zero.")
                res = float(SAFE_BINOPS[op_type](left, right))
            else:
                raise SandboxSecurityError(f"Binary operator {op_type.__name__} is not allowed.")
            if not math.isfinite(res):
                raise SandboxSecurityError("Calculation overflowed finite numeric range.")
            return res

        if isinstance(node, ast.Call):
            if node.keywords:
                raise SandboxSecurityError("Keyword arguments are not permitted in sandbox calls.")
            fn = None
            if isinstance(node.func, ast.Name):
                if node.func.id in SAFE_BUILTINS:
                    fn = SAFE_BUILTINS[node.func.id]
                else:
                    raise SandboxSecurityError(f"Call to disallowed function: {node.func.id!r}")
            elif (
                isinstance(node.func, ast.Attribute)
                and isinstance(node.func.value, ast.Name)
                and node.func.value.id == "math"
                and node.func.attr in SAFE_MATH_FUNCS
            ):
                fn = SAFE_MATH_FUNCS[node.func.attr]
            else:
                raise SandboxSecurityError("Disallowed function call target in sandbox.")

            args = [_eval(arg) for arg in node.args]
            if len(args) == 0 or len(args) > 8:
                raise SandboxSecurityError("Invalid argument count for math function.")
            try:
                if fn is round and len(args) == 2:
                    res = float(round(args[0], int(args[1])))
                else:
                    res = float(fn(*args))
            except Exception as exc:
                raise SandboxSecurityError(f"Math domain error: {exc}") from exc
            if not math.isfinite(res):
                raise SandboxSecurityError("Function result is non-finite.")
            return res

        raise SandboxSecurityError(f"Disallowed AST construct: {type(node).__name__}")

    result = _eval(tree)
    if not math.isfinite(result):
        raise SandboxSecurityError("Expression produced non-finite value.")
    return result


# ---------------------------------------------------------------------------
# Input helpers
# ---------------------------------------------------------------------------

def req_num(
    inputs: dict[str, Any],
    key: str,
    min_val: float | None = None,
    max_val: float | None = None,
    default: float | None = None,
    positive_only: bool = False,
) -> float:
    raw = inputs.get(key)
    if raw is None:
        raw = default
    if raw is None or isinstance(raw, bool):
        raise ValueError(f"Missing or invalid numeric parameter: {key}")
    try:
        val = float(raw)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Invalid numeric parameter {key}: must be a finite number.") from exc
    if not math.isfinite(val):
        raise ValueError(f"Invalid parameter {key}: must be a finite numeric value (NaN/Infinity rejected).")
    if positive_only and val <= 0.0:
        raise ValueError(f"Invalid parameter {key} ({val}): must be strictly positive (> 0).")
    if min_val is not None and val < min_val:
        raise ValueError(f"Invalid parameter {key} ({val}): must be >= {min_val}.")
    if max_val is not None and val > max_val:
        raise ValueError(f"Invalid parameter {key} ({val}): must be <= {max_val}.")
    return val


def req_bool(inputs: dict[str, Any], key: str, default: bool = False) -> bool:
    raw = inputs.get(key, default)
    if isinstance(raw, bool):
        return raw
    if isinstance(raw, (int, float)):
        return bool(raw)
    if isinstance(raw, str):
        return raw.strip().lower() in ("true", "1", "yes")
    return default


def req_sex(inputs: dict[str, Any], key: str = "sex", default: str = "female") -> str:
    raw = str(inputs.get(key, default)).strip().lower()
    if raw in ("f", "female"):
        return "female"
    if raw in ("m", "male"):
        return "male"
    raise ValueError(f"Invalid sex value: {raw!r} (expected 'female' or 'male')")


# ---------------------------------------------------------------------------
# 10 Verified Clinical Calculators
# ---------------------------------------------------------------------------

def calc_ckd_epi_2021(inputs: dict[str, Any]) -> dict[str, Any]:
    scr = req_num(inputs, "creatinine_mg_dl", 0.1, 30.0, positive_only=True)
    age = req_num(inputs, "age", 18.0, 120.0, positive_only=True)
    sex = req_sex(inputs, "sex", "female")

    kappa = 0.7 if sex == "female" else 0.9
    alpha = -0.241 if sex == "female" else -0.302
    sex_mult = 1.012 if sex == "female" else 1.0

    egfr = 142.0 * (min(scr / kappa, 1.0) ** alpha) * (max(scr / kappa, 1.0) ** -1.200) * (0.9938 ** age) * sex_mult
    egfr_r = round(egfr, 1)

    if egfr_r >= 90:
        stage, sev = "G1 (Normal or high)", "normal"
    elif egfr_r >= 60:
        stage, sev = "G2 (Mildly decreased)", "normal"
    elif egfr_r >= 45:
        stage, sev = "G3a (Mildly to moderately decreased)", "watch"
    elif egfr_r >= 30:
        stage, sev = "G3b (Moderately to severely decreased)", "alert"
    elif egfr_r >= 15:
        stage, sev = "G4 (Severely decreased)", "alert"
    else:
        stage, sev = "G5 (Kidney failure)", "alert"

    metformin_note = (
        "Metformin contraindicated (<30)."
        if egfr_r < 30
        else ("Review Metformin ceiling <=1000 mg/day and avoid initiation (30-44)." if egfr_r < 45 else "Standard renal dosing applies (>=45).")
    )
    return {
        "id": "ckd_epi_2021",
        "name": "CKD-EPI 2021 Race-Free eGFR",
        "value": egfr_r,
        "unit": "mL/min/1.73m²",
        "formatted": f"{egfr_r:.1f} mL/min/1.73m² ({stage.split(' ')[0]})",
        "severity": sev,
        "interpretation": f"KDIGO Stage {stage}. {metformin_note}",
        "formulaText": "eGFR = 142 × min(Scr/κ, 1)^α × max(Scr/κ, 1)^(-1.200) × 0.9938^Age × (1.012 if female)",
        "pythonCode": (
            f"scr, age, sex = {scr}, {age}, '{sex}'\n"
            f"k, a, mult = (0.7, -0.241, 1.012) if sex == 'female' else (0.9, -0.302, 1.0)\n"
            f"egfr = 142 * (min(scr/k, 1)**a) * (max(scr/k, 1)**-1.200) * (0.9938**age) * mult  # -> {egfr_r}"
        ),
        "inputs": {"creatinine_mg_dl": scr, "age": age, "sex": sex},
        "citationIds": [1, 2],
        "secondaryValues": {
            "kdigoStage": {"label": "KDIGO GFR Category", "value": stage},
            "kappa": {"label": "κ (Sex Constant)", "value": kappa},
        },
    }


def calc_anion_gap(inputs: dict[str, Any]) -> dict[str, Any]:
    na = req_num(inputs, "sodium", 100.0, 190.0, positive_only=True)
    cl = req_num(inputs, "chloride", 60.0, 150.0, positive_only=True)
    hco3 = req_num(inputs, "bicarbonate", 2.0, 55.0, positive_only=True)
    albumin = req_num(inputs, "albumin", 0.5, 6.5, default=4.0, positive_only=True)

    ag = round(na - (cl + hco3), 1)
    corrected_ag = round(ag + 2.5 * (4.0 - albumin), 1)
    winters_mid = round(1.5 * hco3 + 8.0, 1)
    winters_low = round(winters_mid - 2.0, 1)
    winters_high = round(winters_mid + 2.0, 1)
    is_metabolic_acidosis = hco3 < 22.0

    winters_note = (
        f"Expected respiratory compensation (Winter's formula): PaCO₂ {winters_low}–{winters_high} mmHg."
        if is_metabolic_acidosis
        else f"Note: HCO₃ is {hco3:g} mEq/L (≥22) — Winter's formula ({winters_low}–{winters_high} mmHg) applies specifically to metabolic acidosis (HCO₃ <22 mEq/L)."
    )

    if corrected_ag > 16.0 or hco3 < 18.0:
        sev = "alert"
        interp = (
            f"Elevated albumin-corrected anion gap ({corrected_ag} mEq/L; normal 8–12). "
            f"Evaluate high-anion-gap metabolic acidosis (GOLDMARK). {winters_note}"
        )
    elif corrected_ag > 12.0 or hco3 < 22.0:
        sev = "watch"
        interp = (
            f"Mildly elevated albumin-corrected anion gap ({corrected_ag} mEq/L) or low bicarbonate ({hco3:g} mEq/L). "
            f"{winters_note}"
        )
    else:
        sev = "normal"
        interp = (
            f"Normal serum anion gap ({ag} mEq/L; albumin-corrected {corrected_ag} mEq/L). "
            f"{winters_note}"
        )

    winters_secondary = (
        {"label": "Winter's Expected PaCO₂", "value": f"{winters_low}–{winters_high}", "unit": "mmHg"}
        if is_metabolic_acidosis
        else {
            "label": "Winter's PaCO₂ (acidosis only)",
            "value": f"N/A (HCO₃ ≥22; ref {winters_low}–{winters_high})",
            "unit": "mmHg",
        }
    )

    return {
        "id": "anion_gap",
        "name": "Anion Gap, Albumin-Corrected AG & Winter's Formula",
        "value": ag,
        "unit": "mEq/L",
        "formatted": f"AG {ag:.1f} mEq/L (Corr {corrected_ag:.1f})",
        "severity": sev,
        "interpretation": interp,
        "formulaText": "AG = Na - (Cl + HCO₃); Corrected AG = AG + 2.5 × (4.0 - Albumin); Winter's PaCO₂ = 1.5 × HCO₃ + 8 ± 2 (metabolic acidosis only)",
        "pythonCode": (
            f"ag = {na} - ({cl} + {hco3})  # -> {ag}\n"
            f"corr_ag = ag + 2.5 * (4.0 - {albumin})  # -> {corrected_ag}\n"
            f"winters_paco2 = 1.5 * {hco3} + 8.0  # -> {winters_mid} ± 2 mmHg ({'applicable' if is_metabolic_acidosis else 'applies only if HCO3 < 22'})"
        ),
        "inputs": {"sodium": na, "chloride": cl, "bicarbonate": hco3, "albumin": albumin},
        "citationIds": [1, 4],
        "secondaryValues": {
            "correctedAg": {"label": "Albumin-Corrected AG", "value": corrected_ag, "unit": "mEq/L"},
            "wintersPaco2": winters_secondary,
        },
    }


def calc_curb65(inputs: dict[str, Any]) -> dict[str, Any]:
    confusion = req_bool(inputs, "confusion", False)
    bun = req_num(inputs, "bun_mg_dl", 1.0, 200.0, positive_only=True)
    rr = req_num(inputs, "respiratory_rate", 4.0, 80.0, positive_only=True)
    sbp = req_num(inputs, "systolic_bp", 40.0, 280.0, positive_only=True)
    dbp = req_num(inputs, "diastolic_bp", 20.0, 180.0, positive_only=True)
    age = req_num(inputs, "age", 18.0, 120.0, positive_only=True)

    c_pt = 1 if confusion else 0
    u_pt = 1 if bun > 19.0 else 0
    r_pt = 1 if rr >= 30.0 else 0
    b_pt = 1 if (sbp < 90.0 or dbp <= 60.0) else 0
    a_pt = 1 if age >= 65.0 else 0
    score = c_pt + u_pt + r_pt + b_pt + a_pt

    # Lim et al. Thorax 2003 published 30-day mortality tiers (scores 4-5 combined = 27.8%)
    mortality_map = {0: "0.6%", 1: "2.7%", 2: "6.8%", 3: "14.0%", 4: "27.8%", 5: "27.8%"}
    mort = mortality_map[score]

    if score == 0:
        sev = "normal"
        disposition = "Low risk (30-day mortality ~0.6%): outpatient management appropriate if SpO₂ & social support adequate."
    elif score == 1:
        sev = "watch"
        disposition = "Low-moderate risk (30-day mortality ~2.7%): outpatient therapy or brief observation; evaluate pulse oximetry (SpO₂ <94%) and comorbidities."
    elif score == 2:
        sev = "alert"
        disposition = "Moderate risk (30-day mortality ~6.8%): short inpatient hospitalization or closely supervised outpatient care recommended."
    elif score == 3:
        sev = "alert"
        disposition = "High risk (30-day mortality ~14.0%): urgent hospital admission; evaluate for ICU level of care."
    else:
        sev = "alert"
        disposition = "High risk (30-day mortality ~27.8% for scores 4–5): urgent hospital admission and strong consideration for ICU level of care."

    triggered = []
    if c_pt:
        triggered.append("Confusion")
    if u_pt:
        triggered.append(f"BUN {bun:g} > 19 mg/dL")
    if r_pt:
        triggered.append(f"RR {rr:g} >= 30/min")
    if b_pt:
        triggered.append(f"BP {sbp:g}/{dbp:g} (<90 or <=60)")
    if a_pt:
        triggered.append(f"Age {age:g} >= 65")

    return {
        "id": "curb65",
        "name": "CURB-65 Pneumonia Severity Score",
        "value": score,
        "unit": "points",
        "formatted": f"{score} / 5 (30d mort {mort})",
        "severity": sev,
        "interpretation": f"{disposition} Criteria met: {', '.join(triggered) if triggered else 'None'}.",
        "formulaText": "CURB-65 = Confusion(+1) + BUN>19(+1) + RR>=30(+1) + SBP<90/DBP<=60(+1) + Age>=65(+1)",
        "pythonCode": (
            f"score = int({confusion}) + int({bun} > 19) + int({rr} >= 30) "
            f"+ int({sbp} < 90 or {dbp} <= 60) + int({age} >= 65)  # -> {score}"
        ),
        "inputs": {
            "confusion": confusion,
            "bun_mg_dl": bun,
            "respiratory_rate": rr,
            "systolic_bp": sbp,
            "diastolic_bp": dbp,
            "age": age,
        },
        "citationIds": [4, 5],
        "secondaryValues": {
            "mortality30d": {"label": "Est. 30-Day Mortality", "value": mort},
            "criteriaMet": {"label": "Criteria Met", "value": ", ".join(triggered) if triggered else "None"},
        },
    }


def calc_cha2ds2_vasc(inputs: dict[str, Any]) -> dict[str, Any]:
    chf = req_bool(inputs, "chf", False)
    htn = req_bool(inputs, "hypertension", False)
    age = req_num(inputs, "age", 18.0, 120.0, positive_only=True)
    dm = req_bool(inputs, "diabetes", False)
    stroke = req_bool(inputs, "stroke_tia_te", False)
    vasc = req_bool(inputs, "vascular_disease", False)
    sex = req_sex(inputs, "sex", "female")

    # Age >= 75 (+2) and Age 65-74 (+1) are strictly mutually exclusive (max total score = 9)
    age_pts = 2 if age >= 75.0 else (1 if age >= 65.0 else 0)
    sex_pts = 1 if sex == "female" else 0
    score = int(chf) + int(htn) + age_pts + int(dm) + (2 if stroke else 0) + int(vasc) + sex_pts

    stroke_risk = {0: 0.0, 1: 1.3, 2: 2.2, 3: 3.2, 4: 4.0, 5: 6.7, 6: 9.8, 7: 9.6, 8: 6.7, 9: 15.2}[score]
    non_sex_score = score - sex_pts
    if non_sex_score >= 2:
        sev = "alert"
        rec = "Oral anticoagulation (DOAC preferred over warfarin in non-valvular AF) is recommended."
    elif non_sex_score == 1:
        sev = "watch"
        rec = "Consider oral anticoagulation based on bleeding risk (HAS-BLED) and patient preference."
    else:
        sev = "normal"
        rec = "Low thromboembolic risk; anticoagulation generally not required for AF stroke prevention."

    return {
        "id": "cha2ds2_vasc",
        "name": "CHA₂DS₂-VASc AF Stroke Risk Score",
        "value": score,
        "unit": "points",
        "formatted": f"{score} / 9 ({stroke_risk:.1f}%/yr stroke risk)",
        "severity": sev,
        "interpretation": f"Estimated annual ischemic stroke risk ~{stroke_risk:.1f}%. {rec}",
        "formulaText": "CHF(+1) + HTN(+1) + Age>=75(+2)/65-74(+1) + DM(+1) + Stroke/TIA(+2) + Vascular(+1) + Female(+1)",
        "pythonCode": (
            f"age_pts = 2 if {age} >= 75 else (1 if {age} >= 65 else 0)\n"
            f"score = int({chf}) + int({htn}) + age_pts + int({dm}) + (2 if {stroke} else 0) + int({vasc}) + (1 if '{sex}'=='female' else 0)  # -> {score}"
        ),
        "inputs": {
            "chf": chf,
            "hypertension": htn,
            "age": age,
            "diabetes": dm,
            "stroke_tia_te": stroke,
            "vascular_disease": vasc,
            "sex": sex,
        },
        "citationIds": [9],
        "secondaryValues": {
            "annualStrokeRisk": {"label": "Annual Stroke Risk", "value": f"{stroke_risk:.1f}%"},
            "nonSexScore": {"label": "Non-Sex Risk Points", "value": non_sex_score},
            "agePoints": {"label": "Age Points (mutually exclusive)", "value": age_pts},
        },
    }


def calc_bmi_bsa(inputs: dict[str, Any]) -> dict[str, Any]:
    weight_kg = req_num(inputs, "weight_kg", 15.0, 400.0, positive_only=True)
    height_cm = req_num(inputs, "height_cm", 80.0, 250.0, positive_only=True)

    height_m = height_cm / 100.0
    bmi = round(weight_kg / (height_m ** 2), 1)
    bsa = round(math.sqrt((height_cm * weight_kg) / 3600.0), 2)

    if bmi < 18.5:
        cat, sev = "Underweight", ("alert" if bmi < 17.0 else "watch")
    elif bmi < 25.0:
        cat, sev = "Normal weight", "normal"
    elif bmi < 30.0:
        cat, sev = "Overweight", "watch"
    elif bmi < 35.0:
        cat, sev = "Obesity Class I", "alert"
    elif bmi < 40.0:
        cat, sev = "Obesity Class II", "alert"
    else:
        cat, sev = "Obesity Class III", "alert"

    return {
        "id": "bmi_bsa",
        "name": "BMI & Mosteller Body Surface Area",
        "value": bmi,
        "unit": "kg/m²",
        "formatted": f"BMI {bmi:.1f} kg/m² | BSA {bsa:.2f} m²",
        "severity": sev,
        "interpretation": f"WHO Classification: {cat}. Mosteller Body Surface Area is {bsa:.2f} m² (useful for drug dosing and cardiac/renal indexing).",
        "formulaText": "BMI = Weight(kg) / Height(m)²; Mosteller BSA = sqrt(Height(cm) × Weight(kg) / 3600)",
        "pythonCode": (
            f"bmi = round({weight_kg} / (({height_cm} / 100.0) ** 2), 1)  # -> {bmi}\n"
            f"bsa = round(math.sqrt(({height_cm} * {weight_kg}) / 3600.0), 2)  # -> {bsa}"
        ),
        "inputs": {"weight_kg": weight_kg, "height_cm": height_cm},
        "citationIds": [2, 8],
        "secondaryValues": {
            "bsa": {"label": "Mosteller BSA", "value": bsa, "unit": "m²"},
            "category": {"label": "BMI Category", "value": cat},
        },
    }


def calc_corrected_calcium(inputs: dict[str, Any]) -> dict[str, Any]:
    ca = req_num(inputs, "calcium_mg_dl", 3.0, 20.0, positive_only=True)
    alb = req_num(inputs, "albumin_g_dl", 0.5, 6.5, positive_only=True)

    corrected = round(ca + 0.8 * (4.0 - alb), 2)
    if corrected < 8.0:
        sev, status = "alert", "Hypocalcemia — assess ionized Ca, Mg²⁺, PTH, and QT interval."
    elif corrected < 8.5:
        sev, status = "watch", "Borderline low corrected calcium — correlate with ionized calcium."
    elif corrected <= 10.5:
        sev, status = "normal", "Normocalcemia (8.5–10.5 mg/dL)."
    elif corrected <= 11.5:
        sev, status = "watch", "Mild hypercalcemia — check PTH, 25-OH Vitamin D, and thiazide/calcium intake."
    else:
        sev, status = "alert", "Moderate-to-severe hypercalcemia — urgent evaluation for primary hyperparathyroidism or malignancy."

    return {
        "id": "corrected_calcium",
        "name": "Payne Albumin-Corrected Serum Calcium",
        "value": corrected,
        "unit": "mg/dL",
        "formatted": f"{corrected:.2f} mg/dL",
        "severity": sev,
        "interpretation": f"Measured Ca {ca:.1f} mg/dL with Albumin {alb:.1f} g/dL adjusts to {corrected:.2f} mg/dL. {status}",
        "formulaText": "Corrected Ca = Measured Ca + 0.8 × (4.0 - Serum Albumin)",
        "pythonCode": f"corrected_ca = round({ca} + 0.8 * (4.0 - {alb}), 2)  # -> {corrected}",
        "inputs": {"calcium_mg_dl": ca, "albumin_g_dl": alb},
        "citationIds": [1, 10],
        "secondaryValues": {
            "deltaCa": {"label": "Albumin Adjustment", "value": round(corrected - ca, 2), "unit": "mg/dL"},
        },
    }


def calc_meld_na(inputs: dict[str, Any]) -> dict[str, Any]:
    bili = req_num(inputs, "bilirubin_mg_dl", 0.1, 60.0, positive_only=True)
    inr = req_num(inputs, "inr", 0.5, 15.0, positive_only=True)
    cr = req_num(inputs, "creatinine_mg_dl", 0.1, 20.0, positive_only=True)
    na = req_num(inputs, "sodium_meq_l", 100.0, 175.0, positive_only=True)
    dialysis = req_bool(inputs, "dialysis_twice_past_week", False)

    # OPTN/UNOS 2016 MELD-Na bounds: floor Bili/INR/Cr at 1.0, cap Cr at 4.0 (or 4.0 if dialysis >=2x/wk)
    bili_c = max(bili, 1.0)
    inr_c = max(inr, 1.0)
    cr_c = 4.0 if (dialysis or cr > 4.0) else max(cr, 1.0)
    na_c = min(max(na, 125.0), 137.0)

    meld_i_raw = 3.78 * math.log(bili_c) + 11.2 * math.log(inr_c) + 9.57 * math.log(cr_c) + 6.43
    # Round MELD(i) to nearest integer and bound to [6, 40] prior to Na adjustment
    meld_i = max(6, min(40, int(round(meld_i_raw))))
    if meld_i > 11:
        meld_na_raw = meld_i + 1.32 * (137.0 - na_c) - (0.033 * meld_i * (137.0 - na_c))
        meld_na = int(round(meld_na_raw))
    else:
        meld_na = meld_i
    meld_na = max(6, min(40, meld_na))

    if meld_na <= 9:
        sev, mort = "normal", "1.9%"
    elif meld_na <= 19:
        sev, mort = "watch", "6.0%"
    elif meld_na <= 29:
        sev, mort = "alert", "19.6%"
    elif meld_na <= 39:
        sev, mort = "alert", "52.6%"
    else:
        sev, mort = "alert", "71.3%"

    return {
        "id": "meld_na",
        "name": "MELD-Na Liver Severity Score",
        "value": meld_na,
        "unit": "points",
        "formatted": f"MELD-Na {meld_na} / 40 (90d mort {mort})",
        "severity": sev,
        "interpretation": f"OPTN MELD-Na score {meld_na} (initial MELD {max(6, min(40, meld_i))}). Estimated 3-month mortality ~{mort}.",
        "formulaText": "MELD(i) = 3.78·ln(Bili) + 11.2·ln(INR) + 9.57·ln(Cr) + 6.43; if >11: MELD-Na = MELD(i) + 1.32(137-Na) - 0.033·MELD(i)(137-Na)",
        "pythonCode": (
            f"b, i, c, na = max({bili},1), max({inr},1), 4.0 if ({dialysis} or {cr}>4) else max({cr},1), min(max({na},125),137)\n"
            f"meld_i = round(3.78*math.log(b) + 11.2*math.log(i) + 9.57*math.log(c) + 6.43)\n"
            f"meld_na = max(6, min(40, round(meld_i + 1.32*(137-na) - 0.033*meld_i*(137-na)) if meld_i>11 else meld_i))  # -> {meld_na}"
        ),
        "inputs": {
            "bilirubin_mg_dl": bili,
            "inr": inr,
            "creatinine_mg_dl": cr,
            "sodium_meq_l": na,
            "dialysis_twice_past_week": dialysis,
        },
        "citationIds": [11],
        "secondaryValues": {
            "meldInitial": {"label": "Base MELD(i)", "value": max(6, min(40, meld_i))},
            "mortality90d": {"label": "Est. 90-Day Mortality", "value": mort},
        },
    }


def calc_lipid_ratios(inputs: dict[str, Any]) -> dict[str, Any]:
    tc = req_num(inputs, "total_cholesterol", 50.0, 800.0, positive_only=True)
    hdl = req_num(inputs, "hdl", 10.0, 200.0, positive_only=True)
    tg = req_num(inputs, "triglycerides", 20.0, 2500.0, positive_only=True)
    if hdl >= tc:
        raise ValueError(f"Invalid lipid parameters: HDL ({hdl}) must be less than Total Cholesterol ({tc}).")

    ldl_in = inputs.get("ldl")
    if ldl_in is not None:
        ldl_val: float | None = round(req_num(inputs, "ldl", 1.0, 600.0, positive_only=True), 1)
    elif tg < 400.0:
        ldl_val = round(tc - hdl - tg / 5.0, 1)
    else:
        ldl_val = None  # Friedewald equation is invalid when TG >= 400 mg/dL

    non_hdl = round(tc - hdl, 1)
    tc_hdl = round(tc / hdl, 2)
    tg_hdl = round(tg / hdl, 2)

    if non_hdl >= 190.0 or tc_hdl >= 5.0 or tg_hdl >= 3.5:
        sev = "alert"
        summary = "Elevated atherogenic apoB burden (Non-HDL >=190 or TC/HDL >=5.0) and/or insulin-resistance dyslipidemia (TG/HDL >=3.5). Evaluate secondary causes (e.g., hypothyroidism) and statin/ASCVD risk."
    elif non_hdl >= 130.0 or tc_hdl >= 4.0 or tg_hdl >= 2.0:
        sev = "watch"
        summary = "Borderline-elevated Non-HDL cholesterol or lipid ratios; reinforce therapeutic lifestyle changes and review 10-year ASCVD risk."
    else:
        sev = "normal"
        summary = "Optimal Non-HDL cholesterol (<130 mg/dL) and favorable atherogenic lipid ratios."

    out_inputs: dict[str, Any] = {"total_cholesterol": tc, "hdl": hdl, "triglycerides": tg}
    if ldl_val is not None:
        out_inputs["ldl"] = ldl_val

    return {
        "id": "lipid_ratios",
        "name": "Non-HDL Cholesterol & Atherogenic Lipid Ratios",
        "value": non_hdl,
        "unit": "mg/dL",
        "formatted": f"Non-HDL {non_hdl:.0f} mg/dL | TC/HDL {tc_hdl:.2f} | TG/HDL {tg_hdl:.2f}",
        "severity": sev,
        "interpretation": summary,
        "formulaText": "Non-HDL = TC - HDL; TC/HDL Ratio = TC / HDL; TG/HDL Ratio = TG / HDL",
        "pythonCode": (
            f"non_hdl = round({tc} - {hdl}, 1)  # -> {non_hdl}\n"
            f"tc_hdl = round({tc} / {hdl}, 2)  # -> {tc_hdl}\n"
            f"tg_hdl = round({tg} / {hdl}, 2)  # -> {tg_hdl}"
        ),
        "inputs": out_inputs,
        "citationIds": [8, 7],
        "secondaryValues": {
            "tcHdlRatio": {"label": "TC / HDL Ratio", "value": tc_hdl},
            "tgHdlRatio": {"label": "TG / HDL Ratio (IR proxy)", "value": tg_hdl},
            "ldl": (
                {"label": "LDL Cholesterol", "value": ldl_val, "unit": "mg/dL"}
                if ldl_val is not None
                else {"label": "LDL Cholesterol", "value": "N/A (TG ≥400; Friedewald invalid)"}
            ),
        },
    }


def calc_wells_dvt(inputs: dict[str, Any]) -> dict[str, Any]:
    criteria = {
        "active_cancer": req_bool(inputs, "active_cancer", False),
        "paralysis_paresis_immobilization": req_bool(inputs, "paralysis_paresis_immobilization", False),
        "bedridden_or_major_surgery": req_bool(inputs, "bedridden_or_major_surgery", False),
        "localized_tenderness_deep_venous": req_bool(inputs, "localized_tenderness_deep_venous", False),
        "entire_leg_swollen": req_bool(inputs, "entire_leg_swollen", False),
        "calf_swelling_gt_3cm": req_bool(inputs, "calf_swelling_gt_3cm", False),
        "pitting_edema_symptomatic_leg": req_bool(inputs, "pitting_edema_symptomatic_leg", False),
        "collateral_superficial_veins": req_bool(inputs, "collateral_superficial_veins", False),
        "previous_dvt": req_bool(inputs, "previous_dvt", False),
        "alternative_diagnosis_likely": req_bool(inputs, "alternative_diagnosis_likely", False),
    }

    pos_sum = sum(1 for k, v in criteria.items() if k != "alternative_diagnosis_likely" and v)
    score = pos_sum - (2 if criteria["alternative_diagnosis_likely"] else 0)

    if score <= 0:
        sev, tier = "normal", "Low probability / DVT Unlikely (~5% prevalence): high-sensitivity D-dimer recommended to rule out DVT."
    elif score == 1:
        sev, tier = "watch", "Moderate / DVT Unlikely (~17% prevalence): order high-sensitivity D-dimer; ultrasound if positive."
    elif score == 2:
        sev, tier = "alert", "DVT Likely (score >=2): proceed directly to proximal compression venous ultrasonography."
    else:
        sev, tier = "alert", "High probability / DVT Likely (~53% prevalence): urgent duplex compression ultrasound recommended."

    return {
        "id": "wells_dvt",
        "name": "Wells Clinical Score for DVT",
        "value": score,
        "unit": "points",
        "formatted": f"{score} pts ({'DVT Likely' if score >= 2 else 'DVT Unlikely'})",
        "severity": sev,
        "interpretation": tier,
        "formulaText": "Wells DVT = Sum(9 positive clinical criteria × +1) - 2 (if alternative diagnosis at least as likely)",
        "pythonCode": f"score = {pos_sum} - (2 if {criteria['alternative_diagnosis_likely']} else 0)  # -> {score}",
        "inputs": criteria,
        "citationIds": [12],
        "secondaryValues": {
            "twoTier": {"label": "Two-Tier Wells", "value": "DVT Likely (>=2)" if score >= 2 else "DVT Unlikely (<=1)"},
        },
    }


def calc_homa_ir(inputs: dict[str, Any]) -> dict[str, Any]:
    glucose = req_num(inputs, "fasting_glucose_mg_dl", 30.0, 900.0, positive_only=True)
    insulin = req_num(inputs, "fasting_insulin_uiu_ml", 0.5, 300.0, positive_only=True)

    homa = round((glucose * insulin) / 405.0, 2)
    if homa < 1.9:
        sev, interp = "normal", "Optimal insulin sensitivity (HOMA-IR < 1.9)."
    elif homa < 2.9:
        sev, interp = "watch", "Early insulin resistance (HOMA-IR 1.9–2.8); prioritize glycemic lifestyle optimization and HbA1c tracking."
    else:
        sev, interp = "alert", "Significant insulin resistance (HOMA-IR >= 2.9); high cardiometabolic and type 2 diabetes progression risk."

    return {
        "id": "homa_ir",
        "name": "HOMA-IR Insulin Resistance Index",
        "value": homa,
        "unit": "index",
        "formatted": f"{homa:.2f}",
        "severity": sev,
        "interpretation": interp,
        "formulaText": "HOMA-IR = (Fasting Glucose [mg/dL] × Fasting Insulin [µIU/mL]) / 405",
        "pythonCode": f"homa_ir = round(({glucose} * {insulin}) / 405.0, 2)  # -> {homa}",
        "inputs": {"fasting_glucose_mg_dl": glucose, "fasting_insulin_uiu_ml": insulin},
        "citationIds": [2, 8],
        "secondaryValues": {
            "glucoseMmol": {"label": "Fasting Glucose (SI)", "value": round(glucose / 18.0182, 2), "unit": "mmol/L"},
        },
    }


CALCULATORS = {
    "ckd_epi_2021": calc_ckd_epi_2021,
    "anion_gap": calc_anion_gap,
    "curb65": calc_curb65,
    "cha2ds2_vasc": calc_cha2ds2_vasc,
    "bmi_bsa": calc_bmi_bsa,
    "corrected_calcium": calc_corrected_calcium,
    "meld_na": calc_meld_na,
    "lipid_ratios": calc_lipid_ratios,
    "wells_dvt": calc_wells_dvt,
    "homa_ir": calc_homa_ir,
}


def _reject_non_finite_json(token: str) -> Any:
    raise ValueError(f"Invalid non-finite JSON token: {token!r}")


def main() -> None:
    raw_in = sys.stdin.read()
    try:
        req = json.loads(raw_in, parse_constant=_reject_non_finite_json) if raw_in.strip() else {}
    except (json.JSONDecodeError, ValueError) as exc:
        print(json.dumps({"ok": False, "error": f"Invalid JSON payload: {exc}"}))
        sys.exit(0)

    action = req.get("action", "calculate")

    try:
        if action == "ping":
            print(json.dumps({"ok": True, "pythonVersion": sys.version.split()[0], "calculators": list(CALCULATORS.keys())}))
            return

        if action == "eval_expression":
            expr = req.get("expression", "")
            variables = req.get("variables") or {}
            val = safe_eval_expression(expr, variables)
            val_r = round(val, 4)
            print(
                json.dumps(
                    {
                        "ok": True,
                        "expression": expr,
                        "variables": variables,
                        "value": val_r,
                        "formatted": f"{val_r:g}",
                        "sandboxVerified": True,
                    }
                )
            )
            return

        if action == "calculate":
            calc_id = req.get("calculatorId")
            if calc_id not in CALCULATORS:
                raise ValueError(f"Unknown calculatorId: {calc_id!r}")
            inputs = req.get("inputs") or {}
            if not isinstance(inputs, dict):
                raise ValueError("inputs must be an object.")
            result = CALCULATORS[calc_id](inputs)
            result["sandboxVerified"] = True
            print(json.dumps({"ok": True, "result": result}))
            return

        raise ValueError(f"Unsupported sandbox action: {action!r}")

    except SandboxSecurityError as sec_err:
        print(json.dumps({"ok": False, "blocked": True, "error": str(sec_err)}))
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))


if __name__ == "__main__":
    main()
