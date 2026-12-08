// Pure WebGL2 GLSL ES 3.00 Shaders for the VitaLens Precision 3D Anatomy Atlas

export const ORGAN_VERTEX_SHADER = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;

uniform mat4 uViewProj;
uniform vec3 uPulseCenter;
uniform float uPulseAmount;

out vec3 vWorldPos;
out vec3 vWorldNormal;

void main() {
  vec3 pos = aPosition;
  if (abs(uPulseAmount) > 0.0001) {
    vec3 rel = pos - uPulseCenter;
    pos = uPulseCenter + rel * (1.0 + uPulseAmount);
  }
  vWorldPos = pos;
  vWorldNormal = normalize(aNormal);
  gl_Position = uViewProj * vec4(pos, 1.0);
}
`;

export const ORGAN_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vWorldNormal;

uniform vec3 uCameraPos;
uniform vec3 uBaseColor;
uniform vec3 uRimColor;
uniform float uAlpha;
uniform float uHighlight;
uniform float uDimFactor;
uniform float uAlertPulse;
uniform float uIsDermalShell;

out vec4 fragColor;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(uCameraPos - vWorldPos);
  float ndotv = abs(dot(N, V));
  float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 2.35);

  if (uIsDermalShell > 0.5) {
    // Delicate outer dermal contour shell (highlights prominently when skin is hovered/selected/alert)
    float shellFresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 3.1);
    float scanLine = 0.85 + 0.15 * sin(vWorldPos.y * 42.0);
    vec3 dermalCol = mix(uBaseColor, vec3(0.08, 0.72, 0.65), uHighlight * 0.7);
    float outAlpha = uAlpha * (0.28 + shellFresnel * 1.15) * scanLine;
    fragColor = vec4(dermalCol * (0.85 + shellFresnel * 0.85), clamp(outAlpha, 0.0, 0.68));
    return;
  }

  // Dual medical studio lights (warm-neutral key + cool cyan fill + back rim)
  vec3 keyDir = normalize(vec3(0.55, 0.78, 0.72));
  vec3 fillDir = normalize(vec3(-0.75, 0.25, 0.45));
  vec3 backDir = normalize(vec3(0.1, -0.35, -0.9));

  // Subsurface wrap lighting for realistic biological translucency
  float keyDiff = clamp((dot(N, keyDir) + 0.35) / 1.35, 0.0, 1.0);
  float fillDiff = clamp((dot(N, fillDir) + 0.25) / 1.25, 0.0, 1.0);
  float backDiff = clamp(dot(N, backDir), 0.0, 1.0);

  vec3 H = normalize(keyDir + V);
  float spec = pow(max(dot(N, H), 0.0), 36.0) * 0.34;

  vec3 ambient = uBaseColor * 0.28;
  vec3 diffuse = uBaseColor * (keyDiff * 0.72 + fillDiff * 0.24) + vec3(0.12, 0.26, 0.32) * backDiff * 0.22;
  vec3 rim = uRimColor * fresnel * (0.72 + uHighlight * 0.85 + uAlertPulse * 0.55);

  vec3 col = ambient + diffuse + rim + vec3(spec);

  // Subtle internal alert glow pulse
  col += uBaseColor * (uAlertPulse * 0.22);

  // Clinical teal crisp edge when hovered or selected
  vec3 tealGlow = vec3(0.08, 0.78, 0.70);
  col = mix(col, col + tealGlow * (0.25 + fresnel * 0.65), uHighlight);

  // Gentle dimming for unfocused organs while one is actively selected
  col *= uDimFactor;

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
  float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 2.15);

  // Subtle medical scanline elevation sheen + studio rim catchlight
  float elevationBand = smoothstep(0.95, 1.0, sin(vWorldPos.y * 5.0 - uTime * 0.85) * 0.5 + 0.5) * 0.075;
  vec3 rimLightDir = normalize(vec3(0.45, 0.75, 0.55));
  float glassSpec = pow(max(dot(N, normalize(rimLightDir + V)), 0.0), 28.0) * 0.16;

  vec3 deepSlate = vec3(0.10, 0.21, 0.33);
  vec3 glassCyan = vec3(0.32, 0.80, 0.86);
  vec3 col = mix(deepSlate, glassCyan, fresnel) + vec3(0.08, 0.78, 0.70) * elevationBand + vec3(0.65, 0.92, 0.96) * glassSpec;

  float alpha = clamp(0.14 + fresnel * 0.38 + elevationBand + glassSpec * 0.35, 0.14, 0.54);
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
