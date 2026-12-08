#!/usr/bin/env python3
"""
Generate 3 high-resolution realistic synthetic medical case images for VitaLens:
  1. public/cases/case-cxr-pneumonia.png   (1024x1024) - PA Chest X-Ray w/ RLL consolidation
  2. public/cases/case-derm-nevus.png      (1024x1024) - Polarized dermoscopy w/ 8.4x6.2 mm lesion
  3. public/cases/case-lab-panel.png       (1024x1280) - Scanned CMP + HbA1c + UACR report for Elena Vance
"""

from __future__ import annotations

import math
import os
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy.ndimage import distance_transform_edt, gaussian_filter

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "cases"


def load_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    font_dirs = [
        Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts",
        Path("/System/Library/Fonts"),
        Path("/System/Library/Fonts/Supplemental"),
        Path("/Library/Fonts"),
        Path("/usr/share/fonts/truetype/dejavu"),
        Path("/usr/share/fonts/truetype/liberation"),
    ]
    cross_platform_fallbacks = [
        "DejaVuSans-Bold.ttf",
        "DejaVuSans.ttf",
        "DejaVuSansMono.ttf",
        "LiberationSans-Regular.ttf",
        "Helvetica.ttc",
        "Menlo.ttc",
    ]
    for name in [*candidates, *cross_platform_fallbacks]:
        for d in font_dirs:
            p = d / name
            if p.exists():
                try:
                    return ImageFont.truetype(str(p), size=size)
                except OSError:
                    pass
    return ImageFont.load_default()


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / (edge1 - edge0 + 1e-8), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def fbm_noise(h: int, w: int, sigmas: list[tuple[float, float]], rng: np.random.Generator) -> np.ndarray:
    acc = np.zeros((h, w), dtype=np.float32)
    weight_sum = 0.0
    for sigma, weight in sigmas:
        raw = rng.standard_normal((h, w)).astype(np.float32)
        acc += gaussian_filter(raw, sigma=sigma) * weight
        weight_sum += weight
    acc /= max(weight_sum, 1e-6)
    acc = (acc - acc.min()) / (acc.max() - acc.min() + 1e-8)
    return acc


# ---------------------------------------------------------------------------
# 1. PA Chest X-Ray with Right Lower Lobe (RLL) Pneumonia (1024x1024)
#    Standard PA orientation: Patient's RIGHT is viewer's LEFT (x ~ 0.34, y ~ 0.64)
# ---------------------------------------------------------------------------
def generate_cxr_pneumonia(out_path: Path) -> None:
    size = 1024
    rng = np.random.default_rng(202604)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size

    # Base air exposure outside body
    img = np.full((size, size), 0.045, dtype=np.float32)

    # Torso / shoulders / neck soft-tissue silhouette
    # Upper neck
    neck = np.exp(-(((xx - 0.50) / 0.11) ** 2 + ((yy - 0.05) / 0.12) ** 2))
    # Shoulders + ribcage outer soft tissue
    shoulder_y = 0.135 + 0.11 * ((xx - 0.50) / 0.42) ** 2
    torso_width = 0.425 + 0.045 * np.sin(np.clip((yy - 0.15) / 0.70, 0.0, 1.0) * math.pi)
    torso_edge = 1.0 - smoothstep(torso_width - 0.055, torso_width + 0.025, np.abs(xx - 0.50))
    torso_top = smoothstep(shoulder_y - 0.035, shoulder_y + 0.045, yy)
    torso_mask = np.clip(torso_edge * torso_top + 0.55 * neck, 0.0, 1.0)

    # Soft tissue density (thickest laterally at arms/chest wall and subdiaphragmatically)
    lateral_wall = smoothstep(0.30, 0.44, np.abs(xx - 0.50)) * torso_mask
    img += torso_mask * (0.48 + 0.18 * lateral_wall)

    # Subdiaphragmatic abdomen (smoothly blended across midline so there is zero vertical seam!)
    right_diaph_y = 0.742 + 0.082 * ((xx - 0.31) / 0.19) ** 2 - 0.012 * smoothstep(0.18, 0.32, xx)
    left_diaph_y = 0.774 + 0.084 * ((xx - 0.69) / 0.19) ** 2 - 0.010 * smoothstep(0.82, 0.68, xx)
    mid_blend = smoothstep(0.44, 0.56, xx)
    diaph_y = right_diaph_y * (1.0 - mid_blend) + left_diaph_y * mid_blend
    abdomen = smoothstep(diaph_y - 0.020, diaph_y + 0.026, yy) * torso_mask
    img += abdomen * 0.28

    # Subtle gastric air bubble under left hemidiaphragm (viewer right)
    gastric = np.exp(-(((xx - 0.70) / 0.056) ** 2 + ((yy - 0.842) / 0.030) ** 2))
    img -= gastric * 0.13

    # Define anatomically shaped Right (viewer left) & Left (viewer right) lung masks
    # Right lung (viewer left: x ~ 0.175..0.468, y ~ 0.165..0.75)
    t_ry = np.clip((yy - 0.155) / 0.60, 0.0, 1.0)
    r_outer_x = 0.42 - 0.248 * np.power(t_ry, 0.46) - 0.012 * np.sin(t_ry * math.pi)
    r_inner_x = 0.456 + 0.012 * np.sin(t_ry * math.pi) - 0.032 * smoothstep(0.45, 0.75, yy)
    r_lung = (
        smoothstep(r_outer_x - 0.018, r_outer_x + 0.024, xx)
        * (1.0 - smoothstep(r_inner_x - 0.024, r_inner_x + 0.016, xx))
        * smoothstep(0.150 + 0.09 * ((xx - 0.36) / 0.14) ** 2, 0.188 + 0.09 * ((xx - 0.36) / 0.14) ** 2, yy)
        * (1.0 - smoothstep(right_diaph_y - 0.016, right_diaph_y + 0.012, yy))
    )

    # Left lung (viewer right: x ~ 0.532..0.825, y ~ 0.165..0.785)
    t_ly = np.clip((yy - 0.155) / 0.63, 0.0, 1.0)
    l_outer_x = 0.58 + 0.248 * np.power(t_ly, 0.46) + 0.012 * np.sin(t_ly * math.pi)
    l_inner_x = 0.544 - 0.012 * np.sin(t_ly * math.pi) + 0.068 * smoothstep(0.42, 0.76, yy)
    l_lung = (
        (1.0 - smoothstep(l_outer_x - 0.024, l_outer_x + 0.018, xx))
        * smoothstep(l_inner_x - 0.016, l_inner_x + 0.024, xx)
        * smoothstep(0.150 + 0.09 * ((xx - 0.64) / 0.14) ** 2, 0.188 + 0.09 * ((xx - 0.64) / 0.14) ** 2, yy)
        * (1.0 - smoothstep(left_diaph_y - 0.016, left_diaph_y + 0.012, yy))
    )

    lung_mask = np.clip(r_lung + l_lung, 0.0, 1.0)
    lung_grad = 0.34 + 0.055 * (1.0 - smoothstep(0.20, 0.72, yy))
    img -= lung_mask * lung_grad

    # Mediastinum + Thoracic Spine + Vertebral Bodies (visible through heart with soft shoulder curve)
    spine_band = np.exp(-(((xx - 0.50) / 0.044) ** 2)) * smoothstep(0.06, 0.15, yy)
    vertebra_pattern = 0.5 + 0.5 * np.cos(yy * 2.0 * math.pi * 17.0)
    vertebra_blocks = smoothstep(0.18, 0.72, vertebra_pattern) * np.exp(-(((xx - 0.50) / 0.032) ** 2))
    spinous = np.exp(-(((xx - 0.50) / 0.008) ** 2)) * (0.4 + 0.6 * smoothstep(0.3, 0.8, np.cos((yy - 0.015) * 2.0 * math.pi * 17.0)))
    img += spine_band * 0.18 + vertebra_blocks * 0.065 + spinous * 0.042

    # Tracheal air column + carina + mainstem bronchi
    trachea = np.exp(-(((xx - 0.50) / 0.0125) ** 2)) * smoothstep(0.05, 0.11, yy) * (1.0 - smoothstep(0.32, 0.36, yy))
    r_bronch_x = 0.50 - (yy - 0.33) * 0.72
    l_bronch_x = 0.50 + (yy - 0.33) * 0.80
    bronchi = (
        np.exp(-(((xx - r_bronch_x) / 0.009) ** 2)) + np.exp(-(((xx - l_bronch_x) / 0.009) ** 2))
    ) * smoothstep(0.32, 0.34, yy) * (1.0 - smoothstep(0.41, 0.45, yy))
    img -= (trachea * 0.11 + bronchi * 0.06)

    # Cardiac silhouette (CTR ~ 0.49) + seamlessly blended aortic knob & mediastinum
    heart_cx, heart_cy = 0.556, 0.608
    dx_h = xx - heart_cx
    dy_h = yy - heart_cy
    rx = dx_h * math.cos(-0.28) - dy_h * math.sin(-0.28)
    ry = dx_h * math.sin(-0.28) + dy_h * math.cos(-0.28)
    heart_dist = np.sqrt((rx / 0.146) ** 2 + (ry / 0.172) ** 2)
    heart_mask = (1.0 - smoothstep(0.80, 1.06, heart_dist)) * smoothstep(0.41, 0.49, yy)
    ra_dist = np.sqrt(((xx - 0.465) / 0.064) ** 2 + ((yy - 0.62) / 0.112) ** 2)
    ra_mask = 1.0 - smoothstep(0.72, 1.06, ra_dist)
    # Soft organic aortic arch curving smoothly into descending thoracic aorta
    aorta = (1.0 - smoothstep(0.55, 1.12, np.sqrt(((xx - 0.535) / 0.044) ** 2 + ((yy - 0.325) / 0.054) ** 2))) * 0.65
    desc_aorta = np.exp(-(((xx - 0.525) / 0.028) ** 2)) * smoothstep(0.32, 0.38, yy) * (1.0 - smoothstep(0.68, 0.76, yy)) * 0.38
    mediastinum = np.exp(-(((xx - 0.502) / 0.068) ** 2)) * smoothstep(0.18, 0.26, yy) * (1.0 - smoothstep(0.56, 0.74, yy))
    cardiac_total = np.clip(heart_mask * 0.85 + ra_mask * 0.48 + aorta + desc_aorta + mediastinum * 0.50, 0.0, 1.0)
    img += cardiac_total * 0.28

    # Pulmonary hila & organic curved vascular markings
    vasc_canvas = Image.new("L", (size, size), 0)
    vdraw = ImageDraw.Draw(vasc_canvas)
    for hilum_x, hilum_y, side in [(0.425, 0.468, -1), (0.575, 0.478, 1)]:
        for _ in range(30):
            angle = rng.uniform(-1.35, 1.35) if side == 1 else math.pi + rng.uniform(-1.35, 1.35)
            length = rng.uniform(0.10, 0.25)
            x0, y0 = hilum_x * size, hilum_y * size
            pts = [(x0, y0)]
            for seg in range(1, 7):
                frac = seg / 6.0
                ang_j = angle + rng.uniform(-0.28, 0.28) * frac
                r = length * frac * size
                pts.append((x0 + math.cos(ang_j) * r, y0 + math.sin(ang_j) * r))
            for seg in range(len(pts) - 1):
                w_px = max(1, int(round((6 - seg) * 0.95)))
                bright = int(145 - seg * 22)
                vdraw.line([pts[seg], pts[seg + 1]], fill=bright, width=w_px)
    vasc = gaussian_filter(np.asarray(vasc_canvas, dtype=np.float32) / 255.0, sigma=3.4)
    hila = (
        np.exp(-(((xx - 0.425) / 0.048) ** 2 + ((yy - 0.468) / 0.058) ** 2))
        + np.exp(-(((xx - 0.575) / 0.048) ** 2 + ((yy - 0.478) / 0.058) ** 2))
    )
    img += (vasc * 0.14 + hila * 0.10) * np.clip(lung_mask + 0.20, 0.0, 1.0)

    # Arched posterior ribs (10 pairs) + fainter steeper anterior ribs
    rib_layer = np.zeros((size, size), dtype=np.float32)
    rib_region = smoothstep(0.15, 0.21, yy) * (1.0 - smoothstep(0.79, 0.86, yy)) * torso_mask
    dx_center = np.abs(xx - 0.50)
    for i in range(10):
        y_base = 0.195 + i * 0.062
        y_post = y_base - 0.022 * np.sin(np.clip(dx_center / 0.36, 0.0, 1.0) * math.pi) + 0.045 * (dx_center / 0.36) ** 2
        post_rib = np.exp(-(((yy - y_post) / 0.009) ** 2)) * (1.0 - smoothstep(0.34, 0.42, dx_center))
        rib_layer += post_rib * 0.090

        if i < 7:
            y_ant_base = 0.245 + i * 0.072
            y_ant = y_ant_base + 0.088 * (1.0 - np.clip(dx_center / 0.35, 0.0, 1.0))
            ant_rib = np.exp(-(((yy - y_ant) / 0.010) ** 2)) * smoothstep(0.08, 0.14, dx_center) * (1.0 - smoothstep(0.32, 0.39, dx_center))
            rib_layer += ant_rib * 0.040

    # Clavicles
    for side in (-1.0, 1.0):
        s_x = (xx - 0.50) * side
        in_clav = smoothstep(0.03, 0.065, s_x) * (1.0 - smoothstep(0.32, 0.38, s_x))
        y_clav = 0.228 - 0.052 * smoothstep(0.04, 0.34, s_x) + 0.011 * np.sin((s_x - 0.04) * 14.0)
        clav = np.exp(-(((yy - y_clav) / 0.0095) ** 2)) * in_clav
        rib_layer += clav * 0.155

    # Faint scapular lateral edges
    for side in (-1.0, 1.0):
        s_x = (xx - 0.50) * side
        scap = np.exp(-(((s_x - (0.35 + 0.045 * (0.48 - yy))) / 0.013) ** 2)) * smoothstep(0.22, 0.28, yy) * (1.0 - smoothstep(0.48, 0.55, yy))
        rib_layer += scap * 0.052

    img += rib_layer * rib_region

    # -----------------------------------------------------------------------
    # PATHOLOGY: Right Lower Lobe (RLL) Hazy Consolidation + Air Bronchograms
    #            + Mild Right Costophrenic Blunting (centered at x=0.34, y=0.64)
    # -----------------------------------------------------------------------
    cloud_noise = fbm_noise(size, size, [(38.0, 0.45), (16.0, 0.35), (6.0, 0.20)], rng)
    rll_core = np.exp(-(((xx - 0.340) / 0.102) ** 2 + ((yy - 0.645) / 0.084) ** 2))
    rll_patch2 = np.exp(-(((xx - 0.280) / 0.078) ** 2 + ((yy - 0.682) / 0.068) ** 2))
    rll_patch3 = np.exp(-(((xx - 0.388) / 0.068) ** 2 + ((yy - 0.618) / 0.062) ** 2))
    consolidation = np.clip(rll_core * 0.95 + rll_patch2 * 0.68 + rll_patch3 * 0.56, 0.0, 1.2)
    consolidation *= (0.52 + 0.78 * cloud_noise) * np.clip(r_lung * 1.15, 0.0, 1.0)
    img += consolidation * 0.29

    # Subtle soft air bronchograms coursing naturally within RLL consolidation
    ab_canvas = Image.new("L", (size, size), 0)
    ab_draw = ImageDraw.Draw(ab_canvas)
    bronch_trees = [
        [(398, 598), (372, 628), (350, 662), (332, 694)],
        [(372, 628), (344, 646), (318, 664)],
        [(350, 662), (362, 692)],
        [(384, 616), (356, 622), (328, 634)],
    ]
    for pts in bronch_trees:
        for seg in range(len(pts) - 1):
            w_px = max(2, 5 - seg)
            ab_draw.line([pts[seg], pts[seg + 1]], fill=185 - seg * 32, width=w_px)
    air_bronch = gaussian_filter(np.asarray(ab_canvas, dtype=np.float32) / 255.0, sigma=3.0)
    img -= air_bronch * 0.11 * np.clip(consolidation * 2.2, 0.0, 1.0)

    # Mild right costophrenic sulcus blunting (meniscus at viewer-left lateral base)
    cp_blunt = np.exp(-(((xx - 0.215) / 0.052) ** 2 + ((yy - 0.740) / 0.038) ** 2))
    cp_meniscus = cp_blunt * smoothstep(0.692, 0.735, yy) * torso_mask
    img += cp_meniscus * 0.23

    # Realistic detector quantum mottle + film grain
    fine_noise = rng.normal(0.0, 0.013, (size, size)).astype(np.float32)
    med_noise = gaussian_filter(rng.normal(0.0, 0.016, (size, size)).astype(np.float32), sigma=1.8)
    img += fine_noise + med_noise

    # Beer-Lambert inspired soft shoulder curve (preserves retrocardiac spine detail without clipping to flat white!)
    img = np.clip(img, 0.0, 1.6)
    img = 1.0 - np.exp(-1.55 * img)
    img = (img - img.min()) / (img.max() - img.min() + 1e-8)
    img = 0.02 + 0.90 * (img ** 1.08)

    vignette = 1.0 - 0.14 * (((xx - 0.5) * 1.4) ** 2 + ((yy - 0.5) * 1.4) ** 2)
    img = np.clip(img * vignette, 0.0, 1.0)

    # Convert to RGB grayscale PNG and overlay crisp PACS HUD markers with dark subtle bar at bottom
    gray_u8 = (img * 255.0).astype(np.uint8)
    pil_img = Image.fromarray(np.stack([gray_u8, gray_u8, gray_u8], axis=-1), mode="RGB").convert("RGBA")
    hud = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(hud)
    font_lg = load_font(["arialbd.ttf", "segoeuib.ttf"], 30)
    font_sm = load_font(["consola.ttf", "arial.ttf"], 15)

    draw.text((32, 26), "R", fill=(224, 232, 238, 235), font=font_lg)
    draw.text((size - 56, 26), "L", fill=(224, 232, 238, 235), font=font_lg)
    draw.rectangle([(0, size - 44), (size, size)], fill=(8, 12, 16, 175))
    draw.text((24, size - 30), "PA UPRIGHT  |  120 kVp  2.5 mAs  |  CTR ~0.49", fill=(204, 216, 226, 230), font=font_sm)
    draw.text((size - 322, size - 30), "0.35 mm/px  |  RLL ROI (0.34, 0.64)", fill=(204, 216, 226, 230), font=font_sm)

    Image.alpha_composite(pil_img, hud).convert("RGB").save(out_path, format="PNG", optimize=True)


# ---------------------------------------------------------------------------
# 2. Polarized Dermoscopy Photograph (1024x1024)
#    pixelSpacingMm = 0.025 mm/px => 40 px = 1.0 mm
#    Asymmetric 8.4 mm x 6.2 mm lesion (336 px x 248 px) centered at (0.52, 0.49)
# ---------------------------------------------------------------------------
def generate_derm_nevus(out_path: Path) -> None:
    size = 1024
    rng = np.random.default_rng(202605)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)

    # Warm dermal skin base with subtle cross-polarized vascular mottling & micro-pores
    macro_var = fbm_noise(size, size, [(90.0, 0.55), (32.0, 0.30), (10.0, 0.15)], rng)
    micro_pores = fbm_noise(size, size, [(3.2, 0.5), (1.3, 0.5)], rng)
    erythema = fbm_noise(size, size, [(55.0, 0.6), (18.0, 0.4)], rng)

    # Base skin RGB ~ (224, 183, 155)
    r = 216.0 + 22.0 * macro_var + 10.0 * erythema - 12.0 * (1.0 - micro_pores)
    g = 174.0 + 18.0 * macro_var - 7.0 * erythema - 10.0 * (1.0 - micro_pores)
    b = 148.0 + 14.0 * macro_var - 8.0 * erythema - 8.0 * (1.0 - micro_pores)

    # Subtle skin micro-lines / dermatoglyphics
    grid_a = np.sin((xx * 0.13 + yy * 0.08) + 2.5 * macro_var)
    grid_b = np.sin((xx * 0.07 - yy * 0.14) + 2.0 * erythema)
    skin_lines = np.clip((grid_a * grid_b), 0.0, 1.0)
    r -= skin_lines * 5.0
    g -= skin_lines * 5.5
    b -= skin_lines * 5.0

    # Lesion geometry: center at (0.52 * 1024, 0.49 * 1024), 8.4 mm x 6.2 mm => semi-axes 168 px x 124 px
    cx, cy = 0.52 * size, 0.49 * size
    theta_rot = math.radians(-22.0)
    dx = xx - cx
    dy = yy - cy
    u = dx * math.cos(theta_rot) - dy * math.sin(theta_rot)
    v = dx * math.sin(theta_rot) + dy * math.cos(theta_rot)

    angle = np.arctan2(v, u)
    # Asymmetric scalloped border with subtle notches & slight pseudopod projection
    border_mod = (
        1.0
        + 0.095 * np.cos(angle - 0.4)
        + 0.075 * np.sin(2.0 * angle + 0.9)
        + 0.062 * np.cos(3.0 * angle - 1.1)
        + 0.042 * np.sin(5.0 * angle + 0.3)
        + 0.025 * np.cos(7.0 * angle - 0.5)
        + 0.055 * np.exp(-((angle - 0.55) / 0.32) ** 2)  # subtle asymmetric shoulder
    )
    a_px = 168.0  # half of 8.4 mm (336 px)
    b_px = 124.0  # half of 6.2 mm (248 px)
    norm_r = np.sqrt((u / a_px) ** 2 + (v / b_px) ** 2) / border_mod

    lesion_mask = 1.0 - smoothstep(0.88, 1.04, norm_r)
    outer_halo = (1.0 - smoothstep(0.95, 1.24, norm_r)) * (1.0 - lesion_mask * 0.5)

    # Subtle erythematous / faint tan halo around irregular margin
    r -= outer_halo * 16.0
    g -= outer_halo * 25.0
    b -= outer_halo * 28.0

    # Reticulated atypical brown pigment network inside lesion
    warp_x = fbm_noise(size, size, [(24.0, 0.7), (8.0, 0.3)], rng) * 18.0
    warp_y = fbm_noise(size, size, [(24.0, 0.7), (8.0, 0.3)], rng) * 18.0
    net1 = np.abs(np.sin((xx + warp_x) * 0.24) * np.cos((yy + warp_y) * 0.24))
    net2 = np.abs(np.sin(((xx - yy) * 0.7 + warp_x) * 0.19))
    pigment_network = 1.0 - smoothstep(0.08, 0.34, np.minimum(net1, net2))

    # Multi-tone melanin distribution: warm chestnut brown + deep umber blotches
    melanin_var = fbm_noise(size, size, [(34.0, 0.55), (12.0, 0.30), (4.5, 0.15)], rng)
    melanin_density = lesion_mask * (0.48 + 0.52 * melanin_var + 0.30 * pigment_network)
    melanin_density = np.clip(melanin_density, 0.0, 1.25)

    # Eccentric dark brown blotch (upper-right quadrant of lesion)
    blotch_dist = np.sqrt(((u - 52.0) / 88.0) ** 2 + ((v + 28.0) / 68.0) ** 2)
    dark_blotch = (1.0 - smoothstep(0.50, 1.10, blotch_dist)) * lesion_mask * (0.55 + 0.45 * melanin_var)

    # Blue-gray veil / slate regression zone (inferior-left quadrant of lesion)
    veil_dist = np.sqrt(((u + 48.0) / 85.0) ** 2 + ((v - 34.0) / 62.0) ** 2)
    blue_gray_veil = (1.0 - smoothstep(0.35, 1.05, veil_dist)) * lesion_mask * (0.55 + 0.45 * fbm_noise(size, size, [(20.0, 0.7), (7.0, 0.3)], rng))

    # Apply brown melanocytic coloration
    target_brown_r = 98.0 - 42.0 * dark_blotch
    target_brown_g = 56.0 - 26.0 * dark_blotch
    target_brown_b = 34.0 - 15.0 * dark_blotch
    alpha_brown = np.clip(melanin_density * 0.88, 0.0, 0.94)
    r = r * (1.0 - alpha_brown) + target_brown_r * alpha_brown
    g = g * (1.0 - alpha_brown) + target_brown_g * alpha_brown
    b = b * (1.0 - alpha_brown) + target_brown_b * alpha_brown

    # Blend blue-gray veil (classic atypical dermoscopic feature)
    alpha_veil = np.clip(blue_gray_veil * 0.72, 0.0, 0.76)
    r = r * (1.0 - alpha_veil) + 74.0 * alpha_veil
    g = g * (1.0 - alpha_veil) + 88.0 * alpha_veil
    b = b * (1.0 - alpha_veil) + 110.0 * alpha_veil

    # Scattered irregular peripheral brown-black globules/dots
    for _ in range(42):
        ang = rng.uniform(0.0, 2.0 * math.pi)
        rad = rng.uniform(0.45, 0.96)
        gx = cx + math.cos(ang + theta_rot) * a_px * rad * 0.95
        gy = cy + math.sin(ang + theta_rot) * b_px * rad * 0.95
        gr = rng.uniform(3.2, 8.2)
        g_mask = np.exp(-(((xx - gx) ** 2 + (yy - gy) ** 2) / (2.0 * (gr ** 2))))
        r = r * (1.0 - 0.65 * g_mask) + 38.0 * (0.65 * g_mask)
        g = g * (1.0 - 0.65 * g_mask) + 22.0 * (0.65 * g_mask)
        b = b * (1.0 - 0.65 * g_mask) + 16.0 * (0.65 * g_mask)

    # Subtle dermatoscope circular optics illumination falloff
    dist_center = np.sqrt(((xx - size * 0.5) / (size * 0.52)) ** 2 + ((yy - size * 0.5) / (size * 0.52)) ** 2)
    vignette = 1.0 - 0.32 * smoothstep(0.62, 1.38, dist_center)
    r = np.clip(r * vignette + rng.normal(0.0, 1.6, (size, size)), 0, 255)
    g = np.clip(g * vignette + rng.normal(0.0, 1.5, (size, size)), 0, 255)
    b = np.clip(b * vignette + rng.normal(0.0, 1.5, (size, size)), 0, 255)

    pil_img = Image.fromarray(np.stack([r, g, b], axis=-1).astype(np.uint8), mode="RGB")

    # Add delicate smoothly-curved wispy vellus hairs via quadratic Bezier interpolation
    hair_overlay = pil_img.copy()
    hdraw = ImageDraw.Draw(hair_overlay)
    hair_curves = [
        ((120, 218), (185, 232), (244, 298)),
        ((768, 170), (824, 222), (842, 296)),
        ((162, 768), (218, 720), (288, 706)),
        ((742, 742), (798, 796), (866, 816)),
        ((618, 242), (674, 248), (722, 278)),
    ]
    for (x0, y0), (cx_h, cy_h), (x1, y1) in hair_curves:
        pts = []
        for k in range(25):
            t = k / 24.0
            bx = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx_h + t**2 * x1
            by = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy_h + t**2 * y1
            pts.append((bx, by))
        hdraw.line(pts, fill=(112, 86, 68), width=1)
    hair_overlay = hair_overlay.filter(ImageFilter.GaussianBlur(radius=0.7))
    pil_img = Image.blend(pil_img, hair_overlay, alpha=0.38)

    # Calibrated millimeter glass reticule markings along bottom and left edges
    # Exact scale: 40 px = 1.0 mm (pixelSpacingMm = 0.025 mm/px)
    reticule = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    rdraw = ImageDraw.Draw(reticule)
    font_tick = load_font(["consola.ttf", "arial.ttf"], 15)
    font_hdr = load_font(["consolab.ttf", "arialbd.ttf"], 16)

    px_per_mm = 40  # 1.0 / 0.025
    # Bottom millimeter ruler (0 mm to 20 mm -> x = 112 to 912)
    y_base = size - 58
    rdraw.line([(112, y_base), (912, y_base)], fill=(255, 255, 255, 190), width=2)
    rdraw.line([(112, y_base + 2), (912, y_base + 2)], fill=(25, 20, 18, 120), width=1)
    for half_mm in range(0, 41):
        x_tick = 112 + half_mm * (px_per_mm // 2)
        is_major = half_mm % 2 == 0
        is_five = half_mm % 10 == 0
        tick_h = 22 if is_five else (14 if is_major else 8)
        rdraw.line([(x_tick, y_base - tick_h), (x_tick, y_base)], fill=(255, 255, 255, 210), width=2 if is_five else 1)
        rdraw.line([(x_tick + 1, y_base - tick_h), (x_tick + 1, y_base)], fill=(20, 16, 14, 110), width=1)
        if is_five:
            mm_val = half_mm // 2
            lbl = f"{mm_val}" if mm_val < 20 else "20 mm"
            rdraw.text((x_tick - 6, y_base + 7), lbl, fill=(255, 255, 255, 220), font=font_tick)

    # Left vertical millimeter ruler (0 mm to 18 mm -> y = 144 to 864)
    x_base = 56
    rdraw.line([(x_base, 144), (x_base, 864)], fill=(255, 255, 255, 190), width=2)
    for half_mm in range(0, 37):
        y_tick = 864 - half_mm * (px_per_mm // 2)
        is_major = half_mm % 2 == 0
        is_five = half_mm % 10 == 0
        tick_w = 20 if is_five else (13 if is_major else 7)
        rdraw.line([(x_base, y_tick), (x_base + tick_w, y_tick)], fill=(255, 255, 255, 210), width=2 if is_five else 1)
        if is_five:
            mm_val = half_mm // 2
            rdraw.text((18, y_tick - 8), f"{mm_val:2d}", fill=(255, 255, 255, 215), font=font_tick)

    # Subtle polarized dermoscopy header tag
    rdraw.text((28, 22), "POLARIZED DERMOSCOPY  |  10x  |  0.025 mm/px (40 px = 1 mm)", fill=(255, 255, 255, 200), font=font_hdr)

    combined = Image.alpha_composite(pil_img.convert("RGBA"), reticule).convert("RGB")
    combined.save(out_path, format="PNG", optimize=True)


# ---------------------------------------------------------------------------
# 3. Scanned Clinical Lab Report (1024x1280) for Elena Vance (62F)
# ---------------------------------------------------------------------------
def generate_lab_panel(out_path: Path) -> None:
    w, h = 1024, 1280
    rng = np.random.default_rng(202606)

    # Crisp warm off-white scanned paper background with ultra-subtle paper fiber grain
    base = np.zeros((h, w, 3), dtype=np.float32)
    base[:, :, 0] = 249.0
    base[:, :, 1] = 248.0
    base[:, :, 2] = 244.0
    grain = rng.normal(0.0, 1.4, (h, w, 1)).astype(np.float32)
    # Very subtle scanner illumination gradient at far edges
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    edge_shadow = 1.0 - 0.025 * (((xx - w * 0.5) / (w * 0.5)) ** 4 + ((yy - h * 0.5) / (h * 0.5)) ** 4)
    paper = np.clip((base + grain) * edge_shadow[:, :, None], 0, 255).astype(np.uint8)

    img = Image.fromarray(paper, mode="RGB")
    draw = ImageDraw.Draw(img)

    # Typography
    f_brand = load_font(["arialbd.ttf", "segoeuib.ttf"], 28)
    f_sub = load_font(["arial.ttf", "segoeui.ttf"], 15)
    f_sec = load_font(["arialbd.ttf", "segoeuib.ttf"], 18)
    f_hdr = load_font(["arialbd.ttf", "segoeuib.ttf"], 15)
    f_row = load_font(["arial.ttf", "segoeui.ttf"], 16)
    f_row_b = load_font(["arialbd.ttf", "segoeuib.ttf"], 16)
    f_mono = load_font(["consola.ttf", "cour.ttf"], 16)
    f_mono_b = load_font(["consolab.ttf", "courbd.ttf"], 17)
    f_small = load_font(["arial.ttf", "segoeui.ttf"], 13)

    # Top institution header band
    navy = (22, 48, 82)
    slate = (68, 82, 98)
    border = (188, 196, 206)
    red_fg = (186, 26, 36)
    red_bg = (253, 236, 236)
    amber_bg = (254, 245, 229)

    draw.rectangle([(44, 36), (w - 44, 114)], fill=navy)
    draw.text((66, 48), "PACIFIC DIAGNOSTICS CLINICAL LABORATORY", fill=(255, 255, 255), font=f_brand)
    draw.text((66, 84), "CLIA #05D2049811  |  CAP Accredited  |  FINAL CUMULATIVE LABORATORY REPORT", fill=(195, 214, 235), font=f_sub)
    draw.rectangle([(w - 208, 52), (w - 64, 96)], fill=(38, 72, 118), outline=(120, 155, 195), width=1)
    draw.text((w - 194, 64), "FINAL REPORT", fill=(255, 255, 255), font=f_hdr)

    # Patient & Specimen demographics box
    draw.rectangle([(44, 130), (w - 44, 248)], fill=(255, 255, 255), outline=border, width=2)
    draw.line([(w // 2, 130), (w // 2, 248)], fill=border, width=1)

    left_meta = [
        ("PATIENT NAME:", "VANCE, ELENA"),
        ("DOB / AGE / SEX:", "1963-11-04  (62 Y / Female)"),
        ("PATIENT MRN:", "VL-88412-EV"),
        ("FASTING STATUS:", "Fasting (10 hrs)  |  Non-hemolyzed"),
    ]
    right_meta = [
        ("ACCESSION #:", "PD-2026-0318-4491"),
        ("COLLECTED:", "2026-03-18  08:14 PDT"),
        ("REPORTED:", "2026-03-18  11:42 PDT"),
        ("ORDERING MD:", "Alvarez, M. MD (Internal Medicine)"),
    ]
    for idx, (k, v) in enumerate(left_meta):
        y = 144 + idx * 24
        draw.text((62, y), k, fill=slate, font=f_hdr)
        draw.text((216, y), v, fill=(18, 24, 32), font=f_row_b if idx == 0 else f_row)
    for idx, (k, v) in enumerate(right_meta):
        y = 144 + idx * 24
        draw.text((w // 2 + 18, y), k, fill=slate, font=f_hdr)
        draw.text((w // 2 + 162, y), v, fill=(18, 24, 32), font=f_row)

    # Alert summary strip
    draw.rectangle([(44, 262), (w - 44, 302)], fill=red_bg, outline=(228, 154, 158), width=1)
    draw.text(
        (62, 273),
        "KEY ABNORMAL FLAGS:  eGFR 39.8 L  |  Cr 1.48 H  |  BUN 28 H  |  K+ 5.3 H  |  CO2 21 L  |  Glu 186 H  |  A1c 8.4% H  |  UACR 142 H",
        fill=(145, 20, 28),
        font=f_small,
    )

    # Helper to draw a laboratory section table
    col_x = {
        "test": 62,
        "result": 470,
        "flag": 586,
        "ref": 672,
        "unit": 850,
    }

    def draw_section(title: str, rows: list[tuple[str, str, str, str, str]], y_start: int) -> int:
        draw.rectangle([(44, y_start), (w - 44, y_start + 34)], fill=(235, 241, 248), outline=border, width=1)
        draw.text((60, y_start + 7), title, fill=navy, font=f_sec)

        y = y_start + 34
        draw.rectangle([(44, y), (w - 44, y + 30)], fill=(246, 248, 250), outline=border, width=1)
        draw.text((col_x["test"], y + 7), "TEST / ANALYTE", fill=slate, font=f_hdr)
        draw.text((col_x["result"], y + 7), "RESULT", fill=slate, font=f_hdr)
        draw.text((col_x["flag"], y + 7), "FLAG", fill=slate, font=f_hdr)
        draw.text((col_x["ref"], y + 7), "REFERENCE RANGE", fill=slate, font=f_hdr)
        draw.text((col_x["unit"], y + 7), "UNITS", fill=slate, font=f_hdr)
        y += 30

        row_h = 34
        for idx, (name, val, flag, ref, unit) in enumerate(rows):
            is_abn = flag in ("H", "L")
            bg = red_bg if is_abn else ((255, 255, 255) if idx % 2 == 0 else (250, 251, 253))
            draw.rectangle([(44, y), (w - 44, y + row_h)], fill=bg, outline=(222, 228, 234), width=1)

            draw.text((col_x["test"], y + 8), name, fill=(18, 24, 32), font=f_row_b if is_abn else f_row)
            draw.text((col_x["result"], y + 8), val, fill=red_fg if is_abn else (20, 28, 36), font=f_mono_b if is_abn else f_mono)

            if is_abn:
                badge_box = [(col_x["flag"] - 4, y + 5), (col_x["flag"] + 34, y + row_h - 5)]
                draw.rounded_rectangle(badge_box, radius=4, fill=red_fg)
                draw.text((col_x["flag"] + 9, y + 7), flag, fill=(255, 255, 255), font=f_mono_b)
            else:
                draw.text((col_x["flag"] + 6, y + 8), "—", fill=(160, 168, 178), font=f_mono)

            draw.text((col_x["ref"], y + 8), ref, fill=(55, 65, 78), font=f_mono)
            draw.text((col_x["unit"], y + 8), unit, fill=(75, 86, 98), font=f_small)
            y += row_h
        return y

    cmp_rows = [
        ("Glucose, Fasting", "186", "H", "70 - 99", "mg/dL"),
        ("Blood Urea Nitrogen (BUN)", "28", "H", "7 - 20", "mg/dL"),
        ("Creatinine, Serum", "1.48", "H", "0.55 - 1.02", "mg/dL"),
        ("eGFR (CKD-EPI 2021 Race-Free)", "39.8", "L", ">= 60", "mL/min/1.73m2"),
        ("Sodium (Na+)", "138", "", "136 - 145", "mEq/L"),
        ("Potassium (K+)", "5.3", "H", "3.5 - 5.1", "mEq/L"),
        ("Chloride (Cl-)", "103", "", "98 - 107", "mEq/L"),
        ("Carbon Dioxide (CO2 / Bicarb)", "21", "L", "22 - 29", "mEq/L"),
        ("Calcium, Total", "9.2", "", "8.6 - 10.2", "mg/dL"),
        ("Albumin, Serum", "4.0", "", "3.5 - 5.0", "g/dL"),
        ("Total Bilirubin", "0.6", "", "0.1 - 1.2", "mg/dL"),
        ("AST (SGOT) / ALT (SGPT)", "22 / 24", "", "10 - 35", "U/L"),
    ]
    y_next = draw_section("COMPREHENSIVE METABOLIC PANEL (CMP)", cmp_rows, 318)

    glyc_rows = [
        ("Hemoglobin A1c (NGSP / IFCC)", "8.4", "H", "4.0 - 5.6", "%"),
        ("Estimated Average Glucose (eAG)", "194", "H", "< 117", "mg/dL"),
    ]
    y_next = draw_section("GLYCEMIC CONTROL PANEL", glyc_rows, y_next + 18)

    uacr_rows = [
        ("Urine Albumin / Creatinine Ratio (UACR)", "142", "H", "< 30", "mg/g"),
        ("Urine Microalbumin, Random", "168", "H", "< 20", "mg/L"),
    ]
    y_next = draw_section("DIABETIC NEPHROPATHY / RENAL MICROALBUMIN", uacr_rows, y_next + 18)

    # Clinical laboratory commentary & verification footer
    y_foot = y_next + 18
    draw.rectangle([(44, y_foot), (w - 44, y_foot + 104)], fill=amber_bg, outline=(224, 188, 128), width=1)
    draw.text((62, y_foot + 10), "LABORATORY INTERPRETIVE NOTES & SPECIMEN INTEGRITY:", fill=(122, 74, 14), font=f_hdr)
    notes = [
        "1. eGFR calculated via 2021 CKD-EPI Creatinine (race-free) equation (Scr 1.48, 62F). Value 39.8 mL/min/1.73m2 = KDIGO Stage G3b.",
        "2. Serum Potassium 5.3 mEq/L confirmed on non-hemolyzed specimen (Hemolysis Index = 0). Correlate with RAAS inhibitor & NSAID exposure.",
        "3. UACR 142 mg/g indicates KDIGO Category A2 (moderately increased albuminuria: 30-300 mg/g). Confirm with repeat morning specimen.",
    ]
    for i, line in enumerate(notes):
        draw.text((62, y_foot + 34 + i * 21), line, fill=(58, 48, 32), font=f_small)

    # Barcode & electronic signature footer
    y_sig = h - 78
    draw.line([(44, y_sig), (w - 44, y_sig)], fill=border, width=1)
    draw.text((48, y_sig + 14), "Electronically Verified: R. Takahashi, MD, FCAP (Medical Director)  |  Page 1 of 1", fill=slate, font=f_small)
    draw.text((48, y_sig + 34), "Synthetic Clinical Showcase Specimen — Generated Locally by VitaLens (Zero PHI)", fill=(120, 128, 138), font=f_small)

    # Crisp synthetic Code-128 style accession barcode on bottom right
    bx = w - 250
    for bar_i in range(52):
        bar_w = 2 if (bar_i * 7 + 3) % 5 != 0 else 4
        if (bar_i * 11 + 5) % 3 != 0:
            draw.rectangle([(bx, y_sig + 12), (bx + bar_w - 1, y_sig + 52)], fill=(30, 36, 44))
        bx += bar_w + 1

    img.save(out_path, format="PNG", optimize=True)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    cxr_path = OUT_DIR / "case-cxr-pneumonia.png"
    derm_path = OUT_DIR / "case-derm-nevus.png"
    lab_path = OUT_DIR / "case-lab-panel.png"

    print("Generating PA Chest X-Ray (1024x1024)...")
    generate_cxr_pneumonia(cxr_path)
    print(f"  -> {cxr_path} ({cxr_path.stat().st_size:,} bytes)")

    print("Generating Polarized Dermoscopy Lesion (1024x1024)...")
    generate_derm_nevus(derm_path)
    print(f"  -> {derm_path} ({derm_path.stat().st_size:,} bytes)")

    print("Generating Scanned Lab Report (1024x1280)...")
    generate_lab_panel(lab_path)
    print(f"  -> {lab_path} ({lab_path.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
