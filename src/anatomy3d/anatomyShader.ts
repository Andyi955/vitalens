// Pure WebGL2 GLSL ES 3.00 Shaders for the VitaLens Precision 3D Anatomy Atlas

export const ORGAN_VERTEX_SHADER = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aDetail;

uniform mat4 uViewProj;
uniform vec3 uPulseCenter;
uniform float uPulseAmount;
uniform float uBreathAmount;
uniform float uTime;
uniform float uOrganKind;

out vec3 vWorldPos;
out vec3 vWorldNormal;
out vec4 vDetail;
out float vFlowPulse;

void main() {
  vec3 pos = aPosition;
  vec3 norm = normalize(aNormal);
  float motionWeight = aDetail.z;
  vFlowPulse = 0.0;

  // Heart (3.0): 72 BPM anatomical double-peak systolic/diastolic contraction
  if (abs(uOrganKind - 3.0) < 0.25) {
    vec3 rel = pos - uPulseCenter;
    // Slight phase-lead atrial kick near base (flowCoord > 0.75) vs bold radial ventricular systole
    float beatPhase = fract(uTime * 1.2);
    float atrialKick = exp(-pow((beatPhase - 0.05) / 0.045, 2.0)) * smoothstep(0.68, 0.92, aDetail.w) * 0.022;
    float radialScale = uPulseAmount * motionWeight + atrialKick * 0.55;
    vec3 aniso = vec3(1.12, 0.88, 1.15);
    pos = uPulseCenter + rel * (vec3(1.0) + aniso * radialScale);
  }
  // Lungs (2.0): Calm rhythmic respiratory breathing (~14 breaths/min), ribcage-aligned lateral & diaphragmatic expansion
  else if (abs(uOrganKind - 2.0) < 0.25) {
    float baseBias = 1.0 - aDetail.w * 0.62;
    vec3 rel = pos - uPulseCenter;
    float expand = uBreathAmount * motionWeight * baseBias;
    // Expand laterally outward from mediastinum, gently anteriorly/posteriorly, and slight diaphragmatic descent
    pos.x += sign(rel.x) * abs(rel.x) * (expand * 0.036);
    pos.z += rel.z * (expand * 0.030);
    pos.y -= expand * 0.010;
    if (abs(uPulseAmount) > 0.0001) {
      pos = uPulseCenter + (pos - uPulseCenter) * (1.0 + uPulseAmount * motionWeight);
    }
  }
  // Vascular (4.0): Traveling systolic pulse wave gliding down aorta, carotids, subclavians & iliacs
  else if (abs(uOrganKind - 4.0) < 0.25) {
    float beatPhase = fract(uTime * 1.2);
    float travel = fract(beatPhase - aDetail.w * 0.52 + 1.0);
    float sysWave = exp(-pow((travel - 0.16) / 0.085, 2.0));
    float dicrotic = 0.34 * exp(-pow((travel - 0.34) / 0.095, 2.0));
    float artMask = smoothstep(0.2, 0.8, aDetail.y) * motionWeight;
    vFlowPulse = (sysWave + dicrotic) * artMask;
    pos += norm * (vFlowPulse * 0.0026);
    if (abs(uPulseAmount) > 0.0001) {
      pos += norm * (uPulseAmount * 0.045 * motionWeight);
    }
  }
  // Brain (1.0), Liver (0.0), Kidneys (5.0): Subtle alert pulse breathing when flagged
  else if (abs(uPulseAmount) > 0.0001) {
    vec3 rel = pos - uPulseCenter;
    pos = uPulseCenter + rel * (1.0 + uPulseAmount * motionWeight);
  }

  vWorldPos = pos;
  vWorldNormal = norm;
  vDetail = aDetail;
  gl_Position = uViewProj * vec4(pos, 1.0);
}
`;

export const ORGAN_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vWorldNormal;
in vec4 vDetail;
in float vFlowPulse;

uniform vec3 uCameraPos;
uniform vec3 uBaseColor;
uniform vec3 uRimColor;
uniform float uAlpha;
uniform float uHighlight;
uniform float uDimFactor;
uniform float uAlertPulse;
uniform float uIsDermalShell;
uniform float uOrganKind;
uniform float uTime;

out vec4 fragColor;

// Fast smooth 3D procedural micro-surface field for organic vascular/sulcal/parenchymal micro-relief
float tissueMicroField(vec3 p, float scale) {
  vec3 q = p * scale;
  float a = sin(q.x + 0.65 * cos(q.y * 1.3 + q.z * 0.9));
  float b = cos(q.y * 1.15 - 0.55 * sin(q.z * 1.4 - q.x * 0.8));
  float c = sin(q.z * 1.25 + 0.60 * cos(q.x * 1.1 + q.y * 1.2));
  return (a * b + b * c + c * a) * 0.3333;
}

vec3 tissueMicroGrad(vec3 p, float scale) {
  float eps = 0.0045;
  float f0 = tissueMicroField(p, scale);
  float fx = tissueMicroField(p + vec3(eps, 0.0, 0.0), scale) - f0;
  float fy = tissueMicroField(p + vec3(0.0, eps, 0.0), scale) - f0;
  float fz = tissueMicroField(p + vec3(0.0, 0.0, eps), scale) - f0;
  return vec3(fx, fy, fz) / eps;
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(uCameraPos - vWorldPos);
  float ndotv = abs(dot(N, V));
  float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 2.35);

  if (uIsDermalShell > 0.5) {
    // Delicate outer dermal contour shell (highlights prominently when skin is hovered/selected/alert)
    float shellFresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 3.0);
    float scanLine = 0.86 + 0.14 * sin(vWorldPos.y * 44.0 - uTime * 1.2);
    vec3 dermalCol = mix(uBaseColor, vec3(0.10, 0.80, 0.74), uHighlight * 0.72);
    float outAlpha = uAlpha * (0.26 + shellFresnel * 1.18) * scanLine;
    fragColor = vec4(dermalCol * (0.86 + shellFresnel * 0.88), clamp(outAlpha, 0.0, 0.68));
    return;
  }

  float cavity = clamp(vDetail.x, 0.0, 1.0);
  float subTint = vDetail.y;

  // Organ-tailored procedural 3D micro-detail normal & tonal modulation (eliminates flat plastic feel)
  float microScale = 44.0;
  float microAmp = 0.011;
  float toneAmp = 0.07;
  if (abs(uOrganKind - 1.0) < 0.25) {
    // Brain: fine cortical micro-vasculature & sulcal texture
    microScale = 56.0;
    microAmp = 0.016;
    toneAmp = 0.10;
  } else if (abs(uOrganKind - 2.0) < 0.25) {
    // Lungs: delicate pleural lobular/alveolar mottling (smooth on trachea rings)
    float isParenchyma = 1.0 - smoothstep(-0.2, -0.5, subTint);
    microScale = 48.0;
    microAmp = 0.014 * isParenchyma + 0.004 * (1.0 - isParenchyma);
    toneAmp = 0.095 * isParenchyma + 0.03 * (1.0 - isParenchyma);
  } else if (abs(uOrganKind - 3.0) < 0.25) {
    // Heart: subtle helical myocardial fibers & coronary micro-veins
    microScale = 52.0;
    microAmp = 0.013;
    toneAmp = 0.085;
  } else if (abs(uOrganKind - 4.0) < 0.25) {
    // Vascular: smooth glossy arterial/venous wall sheen
    microScale = 36.0;
    microAmp = 0.0055;
    toneAmp = 0.045;
  }

  float microVal = tissueMicroField(vWorldPos, microScale);
  vec3 mGrad = tissueMicroGrad(vWorldPos, microScale);
  vec3 tangentGrad = mGrad - N * dot(mGrad, N);
  N = normalize(N - tangentGrad * microAmp);

  // Anatomical sub-structure color differentiation while keeping clinical severity 100% legible
  vec3 tissueBase = uBaseColor;
  vec3 sssTint = mix(uBaseColor, vec3(1.0, 0.56, 0.40), 0.30);

  if (abs(uOrganKind - 4.0) < 0.25) {
    // Vascular: crisp arterial (brighter/warmer high-pressure) vs venous (deeper cool cyan-sapphire)
    float artMask = smoothstep(0.1, 0.85, subTint);
    float venMask = smoothstep(-0.1, -0.85, subTint);
    vec3 artCol = tissueBase * vec3(1.16, 1.03, 0.88) + vec3(0.06, 0.02, 0.02);
    vec3 venCol = mix(tissueBase * 0.72, vec3(0.10, 0.44, 0.78), 0.46);
    tissueBase = mix(tissueBase, artCol, artMask);
    tissueBase = mix(tissueBase, venCol, venMask);
    sssTint = mix(sssTint, vec3(0.28, 0.72, 1.0), venMask * 0.65);
  } else if (abs(uOrganKind - 3.0) < 0.25) {
    // Heart: arterial aortic arch gleam vs cooler pulmonary/SVC venous chambers
    float artMask = smoothstep(0.1, 0.45, subTint);
    float venMask = smoothstep(-0.1, -0.55, subTint);
    tissueBase = mix(tissueBase, tissueBase * vec3(1.14, 1.02, 0.90) + vec3(0.04, 0.01, 0.01), artMask);
    tissueBase = mix(tissueBase, mix(tissueBase * 0.78, vec3(0.14, 0.52, 0.80), 0.44), venMask);
  } else if (abs(uOrganKind - 2.0) < 0.25) {
    // Lungs: pale cartilaginous cool-cyan trachea & bronchi vs rich spongy parenchyma
    float airwayMask = smoothstep(-0.25, -0.55, subTint);
    tissueBase = mix(tissueBase, mix(tissueBase * 0.84, vec3(0.58, 0.86, 0.94), 0.46), airwayMask);
  } else if (abs(uOrganKind - 1.0) < 0.25) {
    // Brain: cerebellum slightly deeper/warmer folia; brainstem paler pearlescent white-matter
    float cerebMask = smoothstep(-0.15, -0.35, subTint) * (1.0 - smoothstep(-0.38, -0.52, subTint));
    float stemMask = smoothstep(-0.40, -0.55, subTint);
    tissueBase = mix(tissueBase, tissueBase * vec3(0.88, 0.84, 0.92), cerebMask);
    tissueBase = mix(tissueBase, mix(tissueBase, vec3(0.66, 0.86, 0.90), 0.34), stemMask);
  } else if (abs(uOrganKind - 0.0) < 0.25) {
    // Liver: olive-emerald gallbladder sac & pearlescent falciform ligament
    float gbMask = smoothstep(-0.45, -0.75, subTint);
    float ligMask = smoothstep(0.15, 0.35, subTint);
    tissueBase = mix(tissueBase, mix(tissueBase * 0.80, vec3(0.16, 0.72, 0.34), 0.44), gbMask);
    tissueBase = mix(tissueBase, mix(tissueBase, vec3(0.76, 0.92, 0.90), 0.36), ligMask);
  } else if (abs(uOrganKind - 5.0) < 0.25) {
    // Kidneys: golden-ivory adrenal glands, pale ureters, arterial/venous renal pedicles
    float adrenalMask = smoothstep(0.45, 0.68, subTint) * (1.0 - smoothstep(0.70, 0.82, subTint));
    float ureterMask = smoothstep(-0.30, -0.52, subTint) * (1.0 - smoothstep(-0.62, -0.78, subTint));
    float renArtMask = smoothstep(0.70, 0.82, subTint);
    float renVenMask = smoothstep(-0.68, -0.82, subTint);
    tissueBase = mix(tissueBase, mix(tissueBase, vec3(0.92, 0.78, 0.42), 0.40), adrenalMask);
    tissueBase = mix(tissueBase, mix(tissueBase, vec3(0.64, 0.86, 0.88), 0.38), ureterMask);
    tissueBase = mix(tissueBase, tissueBase * vec3(1.16, 1.02, 0.88), renArtMask);
    tissueBase = mix(tissueBase, mix(tissueBase * 0.72, vec3(0.12, 0.46, 0.78), 0.45), renVenMask);
  }

  // Apply delicate micro-vascular surface tone & deep sulcal/fissure cavity ambient occlusion
  tissueBase *= (1.0 + microVal * toneAmp);
  float cavityAO = mix(0.42, 1.12, cavity);
  // Subtle warm subsurface reddening inside deep sulci/crevices
  vec3 creviceColor = tissueBase * vec3(0.56, 0.42, 0.48);
  vec3 shadedAlbedo = mix(creviceColor, tissueBase * cavityAO, smoothstep(0.08, 0.78, cavity));

  // Clinical studio three-point lighting rig
  vec3 keyDir = normalize(vec3(0.58, 0.78, 0.68));
  vec3 fillDir = normalize(vec3(-0.76, 0.24, 0.46));
  vec3 backDir = normalize(vec3(-0.14, 0.34, -0.92));

  // Soft wrapped diffuse for realistic biological depth
  float keyWrap = clamp((dot(N, keyDir) + 0.42) / 1.42, 0.0, 1.0);
  float fillWrap = clamp((dot(N, fillDir) + 0.32) / 1.32, 0.0, 1.0);
  float backWrap = clamp((dot(N, backDir) + 0.20) / 1.20, 0.0, 1.0);

  // View-dependent Subsurface Scattering (SSS) transmission through thin tissue margins & gyri crowns
  float sssKey = pow(max(0.0, dot(V, normalize(-keyDir + N * 0.35))), 2.5);
  float sssBack = pow(max(0.0, dot(V, normalize(-backDir + N * 0.35))), 2.5);
  float sssMask = (0.45 + 0.55 * cavity) * (0.35 + 0.65 * fresnel);
  vec3 sssGlow = sssTint * (sssKey * 0.38 + sssBack * 0.46) * sssMask;

  // Dual-lobe wet anatomical serosa specular catchlight (attenuated in deep crevices)
  vec3 Hkey = normalize(keyDir + V);
  vec3 Hfill = normalize(fillDir + V);
  float wetMask = smoothstep(0.20, 0.85, cavity);
  float broadSpec = pow(max(dot(N, Hkey), 0.0), 22.0) * 0.22;
  float crispSpec = pow(max(dot(N, Hkey), 0.0), 96.0) * 0.44 * (0.42 + 0.58 * fresnel);
  float fillSpec = pow(max(dot(N, Hfill), 0.0), 38.0) * 0.14;
  vec3 specCol = mix(vec3(0.86, 0.96, 1.0), uRimColor, 0.24) * (broadSpec + crispSpec + fillSpec) * wetMask;

  vec3 ambient = shadedAlbedo * 0.26;
  vec3 diffuse =
    shadedAlbedo * (keyWrap * 0.72 + fillWrap * 0.26) +
    mix(vec3(0.12, 0.26, 0.34), uRimColor * 0.45, 0.35) * backWrap * 0.24;

  // Luminous rim Fresnel (bright cyan-teal on select/hover, pulsing coral on alert)
  vec3 rim = uRimColor * fresnel * (0.64 + uHighlight * 0.88 + uAlertPulse * 0.58) * (0.55 + 0.45 * cavity);

  vec3 col = ambient + diffuse + sssGlow + specCol + rim;

  // Traveling systolic arterial wave shimmer gliding down the aorta -> carotids -> iliacs
  if (vFlowPulse > 0.001) {
    vec3 pulseTint = mix(uRimColor, vec3(1.0, 0.95, 0.86), 0.45);
    col += pulseTint * (vFlowPulse * 0.34 * (0.65 + 0.35 * fresnel));
  }

  // Rhythmic internal alert glow pulse
  col += uBaseColor * (uAlertPulse * 0.22);

  // Crisp clinical cyan-teal highlight rim when hovered or selected
  vec3 tealGlow = vec3(0.10, 0.86, 0.78);
  col = mix(col, col + tealGlow * (0.20 + fresnel * 0.72), uHighlight);

  // Gentle dimming for unfocused organs while one is actively selected
  col *= uDimFactor;

  // Soft highlight compression so saturated clinical colors stay crisp without harsh clipping
  col = col / (vec3(1.0) + max(vec3(0.0), col - vec3(0.88)) * 0.42);

  fragColor = vec4(col, uAlpha);
}
`;

export const GLASS_TORSO_VERTEX_SHADER = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;

uniform mat4 uViewProj;

out vec3 vWorldPos;
out vec3 vWorldNormal;

void main() {
  vWorldPos = aPosition;
  vWorldNormal = normalize(aNormal);
  gl_Position = uViewProj * vec4(aPosition, 1.0);
}
`;

export const GLASS_TORSO_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vWorldNormal;

uniform vec3 uCameraPos;
uniform float uTime;

out vec4 fragColor;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(uCameraPos - vWorldPos);
  float ndotv = abs(dot(N, V));
  float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 2.25);
  float edgeRim = pow(1.0 - clamp(ndotv, 0.0, 1.0), 4.2);

  // Subtle medical scanline elevation sweep + dual optical crystal studio catchlights
  float elevationBand = smoothstep(0.955, 1.0, sin(vWorldPos.y * 5.0 - uTime * 0.85) * 0.5 + 0.5) * 0.07;
  vec3 keyLightDir = normalize(vec3(0.48, 0.76, 0.56));
  vec3 fillLightDir = normalize(vec3(-0.62, 0.32, 0.52));
  float glassSpecKey = pow(max(dot(N, normalize(keyLightDir + V)), 0.0), 36.0) * 0.18;
  float glassSpecFill = pow(max(dot(N, normalize(fillLightDir + V)), 0.0), 28.0) * 0.08;

  vec3 deepSlate = vec3(0.08, 0.19, 0.31);
  vec3 glassCyan = vec3(0.30, 0.80, 0.88);
  vec3 rimCrystal = vec3(0.62, 0.94, 0.98);

  vec3 col =
    mix(deepSlate, glassCyan, fresnel) +
    rimCrystal * (edgeRim * 0.32 + glassSpecKey + glassSpecFill) +
    vec3(0.08, 0.78, 0.70) * elevationBand;

  // Keep central viewing window ultra-clear so sculpted internal organs read with museum clarity
  float alpha = clamp(0.09 + fresnel * 0.38 + edgeRim * 0.14 + elevationBand + (glassSpecKey + glassSpecFill) * 0.32, 0.09, 0.52);
  fragColor = vec4(col, alpha);
}
`;

export const LINE_VERTEX_SHADER = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
uniform mat4 uViewProj;

out vec3 vWorldPos;

void main() {
  vWorldPos = aPosition;
  gl_Position = uViewProj * vec4(aPosition, 1.0);
}
`;

export const LINE_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec3 vWorldPos;

uniform vec3 uColor;
uniform float uAlpha;

out vec4 fragColor;

void main() {
  fragColor = vec4(uColor, uAlpha);
}
`;
