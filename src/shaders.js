export const VERTEX_SHADER = `#version 300 es
precision highp float;

in vec2 a_position;

void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

export const FRAGMENT_SHADER = `#version 300 es
precision highp float;

out vec4 outColor;

uniform vec2 u_res;
uniform float u_time;
uniform float u_audio;
uniform vec4 u_bands;

uniform float u_spectral;
uniform float u_solid;
uniform float u_glass;
uniform float u_audioWeight;

uniform float u_amp;
uniform float u_speed;
uniform float u_lorentz;
uniform float u_soft;
uniform float u_thickness;
uniform float u_scale;
uniform float u_visibleWidth;
uniform float u_freq;

uniform float u_channels;
uniform float u_chroma;
uniform float u_hue;
uniform float u_fill;
uniform float u_edge;

uniform float u_orbW;
uniform float u_orbH;
uniform float u_shape;
uniform float u_refraction;
uniform float u_refractionDepth;
uniform float u_gloss;
uniform float u_edgeGlow;
uniform float u_specular;
uniform float u_glassOpacity;
uniform float u_outerGlow;
uniform float u_caustic;

uniform float u_audioSpeed;
uniform float u_audioAmp;
uniform float u_audioDensity;
uniform float u_audioDispersion;
uniform float u_breathing;
uniform float u_dynamicContrast;
uniform float u_audioWidth;
uniform float u_audioTaper;
uniform float u_ribbonHeight;
uniform float u_coreGlow;
uniform float u_halo;
uniform float u_saturation;

const float PI = 3.141592653589793;
const float TAU = 6.283185307179586;
const vec2 ORB_CENTER = vec2(0.0, 0.035);

float saturate(float value) {
  return clamp(value, 0.0, 1.0);
}

float wakeAmount(float audio) {
  float contrast = saturate((u_dynamicContrast - 1.0) / 2.0);
  float exponent = mix(1.65, 0.58, contrast);
  return pow(saturate(audio), exponent) * u_audioWeight;
}

vec3 hueRotate(vec3 color, float angle) {
  const vec3 axis = vec3(0.577350269);
  float c = cos(angle);
  float s = sin(angle);
  return color * c + cross(axis, color) * s + axis * dot(axis, color) * (1.0 - c);
}

vec3 channelColor(int index) {
  if (index == 0) return vec3(1.00, 0.14, 0.08);
  if (index == 1) return vec3(1.00, 0.61, 0.08);
  if (index == 2) return vec3(0.10, 0.82, 0.56);
  return vec3(0.10, 0.38, 1.00);
}

float waveEnvelope(float x, float span, float audio) {
  float wake = wakeAmount(audio);
  float taper = clamp(1.0 - wake * u_audioTaper, 0.42, 2.25);
  float q = min(abs(x) / max(span, 0.001), 1.0);
  return pow(max(0.0, cos(q * PI * 0.5)), 1.55 * taper);
}

float waveValue(float x, float span, float phase, float audio) {
  float wake = wakeAmount(audio);
  float taper = clamp(1.0 - wake * u_audioTaper, 0.42, 2.25);
  float envelope = waveEnvelope(x, span, audio);
  float gate = 1.0 - smoothstep(
    max(0.72, 0.92 + (taper - 1.0) * 0.08),
    1.08,
    abs(x) / max(span, 0.001)
  );
  float density = max(0.56, 1.0 + wake * u_audioDensity * 1.15);
  float freq = max(u_freq * density, 0.15);
  float time = u_time * u_speed * (1.0 + wake * u_audioSpeed * 0.72);
  float amplitude = u_amp * (1.0 + wake * (2.45 + max(u_audioAmp, -0.25) * 2.55));

  float value = 0.0;
  value += 0.074 * sin(x * 12.0 * freq + phase + time);
  value += 0.031 * sin(x * 6.8 * freq - phase * 0.73 + time * 0.61 + 1.25);
  value += 0.012 * sin(x * 20.0 * freq + phase * 1.36 + time * 1.41);
  value += 0.004 * sin(x * 36.0 * freq - phase * 0.42 + time * 2.17);
  return value * envelope * amplitude * gate;
}

float whiteStrandLocation(float x, float span, float audio) {
  return waveValue(x, span, 0.0, audio);
}

vec3 renderStrand(vec2 point, float span, float audio) {
  float y0 = whiteStrandLocation(point.x, span, audio);
  float d = abs(point.y - y0);
  float horizontal = 1.0 - smoothstep(0.92, 1.035, abs(point.x) / max(span, 0.001));
  float coreWidth = 0.0009 + u_thickness * 0.00078;
  float softWidth = 0.0032 + u_soft * 0.00265;
  float core = exp(-pow(d / coreWidth, 2.0));
  float lorentz = u_lorentz * 0.052 / (1.0 + 74.0 * (d / softWidth) * (d / softWidth));
  float bloom = (0.045 + u_lorentz * 0.0105) * exp(-d * d / (softWidth * softWidth * 9.0));
  float shimmer = 0.78 + 0.22 * waveEnvelope(point.x, span, audio);
  vec3 warmWhite = vec3(1.0, 0.955, 0.89);
  vec3 coolWhite = vec3(0.90, 0.94, 1.0);
  vec3 color = warmWhite * core * (1.25 + 0.25 * shimmer);
  color += mix(warmWhite, coolWhite, 0.35) * lorentz;
  color += coolWhite * bloom;
  return color * horizontal * (1.0 + wakeAmount(audio) * 0.9);
}

vec3 renderWovenRibbon(vec2 point, float span, float audio) {
  if (u_spectral < 0.001) return vec3(0.0);

  float x = point.x;
  float y = point.y;
  float wake = wakeAmount(audio);
  float yCenterRaw = whiteStrandLocation(x, span, audio);
  float yCenter = 0.032 * tanh(yCenterRaw / 0.032);
  float envelope = waveEnvelope(x, span, audio);
  float horizontal = 1.0 - smoothstep(0.925, 1.045, abs(x) / max(span, 0.001));
  float pixel = max(fwidth(y), 0.00085);
  float edgeSoftness = mix(0.012, 0.0013, saturate(u_edge));
  float fillSoftness = max(0.004, 0.004 + u_fill * 0.20);
  float activeChannels = clamp(u_channels, 1.0, 4.0);
  float solidBlend = smoothstep(0.02, 0.8, u_solid);
  float waveTime = u_time * u_speed * (1.0 + wake * u_audioSpeed * 0.72);
  float orientation = 0.52 + 0.48 * sin(waveTime * 0.36 + 0.8);

  vec3 sumColor = vec3(0.0);
  float sumIntensity = 0.0;
  float maximumIntensity = 0.0;

  for (int i = 0; i < 4; i++) {
    if (float(i) >= activeChannels - 0.001) break;

    float fi = float(i);
    float channelEnergy = u_bands[i];
    float breathing = clamp(u_breathing, 0.0, 1.5);
    float breathMod = 1.0 + wake * breathing * (channelEnergy - 0.16) * 0.72;
    float dispersion = 1.0 + wake * u_audioDispersion * 1.95;
    float phase = fi * u_chroma * mix(1.0, 4.1, solidBlend) * dispersion +
      fi * mix(0.08, 0.74, solidBlend);
    float channelSpan = span * (1.0 + wake * u_audioWidth * 0.45 + wake * breathing * channelEnergy * 0.035);
    float yChannel = waveValue(x, channelSpan, phase, audio);
    float edgeFold = smoothstep(0.015, 0.58, envelope);
    float bias = (fi - 1.5) * 0.033 * mix(0.22, 1.0, solidBlend) * edgeFold *
      (0.28 + wake * 0.72) *
      (0.90 + wake * breathing * (0.36 + max(u_audioAmp, 0.0) * 0.55) * breathMod) * orientation;
    yChannel = yCenter + (yChannel - yCenter) * (1.0 + wake * breathing * 0.34 * breathMod);
    yChannel += bias;

    if (activeChannels < 1.5) {
      yChannel = yCenter;
    }

    float low = min(yCenter, yChannel);
    float high = max(yCenter, yChannel);
    float insideLow = smoothstep(low - edgeSoftness, low + edgeSoftness, y);
    float insideHigh = 1.0 - smoothstep(high - edgeSoftness, high + edgeSoftness, y);
    float solidCore = insideLow * insideHigh;

    float outsideDistance = max(max(low - y, y - high), 0.0);
    float halo = exp(-(outsideDistance * outsideDistance) / (fillSoftness * fillSoftness * 9.0));

    float lineWidth = 0.00105 + u_thickness * 0.00043 + wake * channelEnergy * 0.00072;
    float thinLine = exp(-pow((y - yChannel) / max(lineWidth, pixel), 2.0));
    float bandMask = mix(thinLine * 0.94, solidCore, solidBlend);
    bandMask += halo * mix(0.035, 0.12, solidBlend) * smoothstep(0.02, 0.4, u_solid);
    bandMask *= 0.70 + 0.30 * envelope;

    vec3 color = channelColor(i);
    float hueFlow = u_hue * TAU +
      (x / max(span, 0.001)) * 0.86 +
      sin(fi * 2.15 + waveTime * 0.23) * 0.17;
    color = hueRotate(color, hueFlow);
    color *= 0.86 + wake * (0.25 + channelEnergy * 0.60) * max(breathMod, 0.3);
    vec3 softChannelColor = mix(vec3(1.0), color, 0.96);

    sumColor += softChannelColor * bandMask;
    sumIntensity += bandMask;
    maximumIntensity = max(maximumIntensity, bandMask);
  }

  if (sumIntensity < 0.0001) return vec3(0.0);

  vec3 chroma = sumColor / sumIntensity;
  float overlap = (sumIntensity - maximumIntensity) /
    max(maximumIntensity * max(activeChannels - 1.0, 1.0), 0.0001);
  float whiteness = smoothstep(0.90, 1.78, overlap);
  chroma = mix(chroma, vec3(1.0, 0.97, 0.93), whiteness * 0.42);

  float intensity = min(1.85, sumIntensity * (0.58 + whiteness * 0.14));
  vec3 color = mix(vec3(1.0, 0.97, 0.92), chroma, saturate(u_spectral));
  color *= intensity;

  float centerDistance = abs(y - yCenter);
  float softWidth = 0.0032 + u_soft * 0.00265;
  float centerGlow = u_lorentz * 0.013 / (1.0 + 108.0 * (centerDistance / softWidth) * (centerDistance / softWidth));
  float centerBloom = 0.006 * min(u_lorentz, 5.0) *
    exp(-centerDistance * centerDistance / (softWidth * softWidth * 11.0));
  color += vec3(1.0, 0.965, 0.91) * (centerGlow + centerBloom);
  float hotCoreWidth = 0.0010 + u_thickness * 0.00046;
  float hotCore = exp(-pow(centerDistance / max(hotCoreWidth, pixel), 2.0));
  float hotSoft = exp(-pow(centerDistance / 0.0042, 2.0));
  color += vec3(1.0, 0.965, 0.90) *
    (hotCore * (0.48 + wake * 0.64) + hotSoft * (0.10 + wake * 0.34));

  float brightness = 1.38 * (1.0 + wake * (0.32 + clamp(u_audioAmp, 0.0, 1.2) * 0.48));
  return color * horizontal * brightness;
}

vec3 hsvToRgb(vec3 color) {
  vec4 offsets = vec4(1.0, 0.6666667, 0.3333333, 3.0);
  vec3 phase = abs(fract(color.xxx + offsets.xyz) * 6.0 - offsets.www);
  return color.z * mix(vec3(1.0), clamp(phase - offsets.xxx, 0.0, 1.0), color.y);
}

float bandMask(float y, float center, float edge, float softness) {
  float low = min(center, edge);
  float high = max(center, edge);
  float insideLow = smoothstep(low - softness, low + softness, y);
  float insideHigh = 1.0 - smoothstep(high - softness, high + softness, y);
  return insideLow * insideHigh;
}

float bandHalo(float y, float center, float edge, float spread) {
  float low = min(center, edge);
  float high = max(center, edge);
  float distanceOutside = max(max(low - y, y - high), 0.0);
  return exp(-distanceOutside * distanceOutside / max(spread * spread * 9.0, 0.00001));
}

vec3 renderDualRibbon(vec2 point, float span, float audio) {
  float x = point.x;
  float y = point.y;
  float wake = wakeAmount(audio);
  float envelope = waveEnvelope(x, span, audio);
  float horizontal = 1.0 - smoothstep(0.94, 1.06, abs(x) / max(span, 0.001));
  float yCenter = whiteStrandLocation(x, span, audio);
  float waveTime = u_time * u_speed * (1.0 + wake * u_audioSpeed * 0.62);
  float breathing = clamp(u_breathing, 0.0, 1.5);
  float edgeSoftness = mix(0.010, 0.0022, saturate(u_edge));
  float haloSpread = max(0.006, 0.006 + u_fill * 0.25);
  float heightScale = clamp(u_ribbonHeight, 0.35, 1.6);

  float phaseA = 0.70 + 0.46 * sin(waveTime * 0.17 + 0.4);
  float foldA = waveValue(x, span, phaseA, audio);
  float bandEnergyA = 0.5 + 0.5 * u_bands[0];
  float bandEnergyB = 0.5 + 0.5 * u_bands[3];
  float sheetGainA = 1.0 + wake * (0.45 + breathing * (0.90 + max(u_audioAmp, 0.0) * 2.30) *
    (0.72 + bandEnergyA * 0.56));
  float sheetGainB = 1.0 + wake * (0.45 + breathing * (0.90 + max(u_audioAmp, 0.0) * 2.30) *
    (0.72 + bandEnergyB * 0.56));
  float foldDelta = foldA - yCenter;
  float limitA = 0.062 * heightScale;
  float limitB = 0.059 * heightScale;
  float offsetA = foldDelta * sheetGainA;
  float offsetB = foldDelta * sheetGainB * (0.90 + 0.08 * sin(waveTime * 0.13 + 2.2));
  float yA = yCenter + limitA * tanh(offsetA / max(limitA, 0.001));
  float yB = yCenter - limitB * tanh(offsetB / max(limitB, 0.001));

  float maskA = bandMask(y, yCenter, yA, edgeSoftness);
  float maskB = bandMask(y, yCenter, yB, edgeSoftness);
  float haloA = bandHalo(y, yCenter, yA, haloSpread);
  float haloB = bandHalo(y, yCenter, yB, haloSpread);

  float xNormal = clamp(x / max(span * 1.06, 0.001), -1.0, 1.0);
  float warmDirection = smoothstep(-0.36, 0.36, sin(waveTime * 0.16 + 0.35));
  float coolDirection = smoothstep(-0.36, 0.36, sin(waveTime * 0.19 + 2.1));
  float warmU = mix(0.5 + 0.5 * xNormal, 0.5 - 0.5 * xNormal, warmDirection);
  float coolU = mix(0.5 + 0.5 * xNormal, 0.5 - 0.5 * xNormal, coolDirection);
  float warmSplit = smoothstep(0.30, 0.36, warmU);
  float warmVioletHue = mix(0.70, 0.76, smoothstep(0.0, 0.33, warmU));
  float warmRestHue = mix(1.00, 1.17, smoothstep(0.33, 1.0, warmU));
  float globalHue = u_hue * TAU;
  float warmHue = fract(
    mix(warmVioletHue, warmRestHue, warmSplit) +
      0.022 * sin(waveTime * 0.14 + 2.1) +
      globalHue
  );
  float coolSplit = smoothstep(0.57, 0.64, coolU);
  float coolBlueHue = mix(0.69, 0.52, smoothstep(0.0, 0.62, coolU));
  float coolGreenHue = mix(0.43, 0.36, smoothstep(0.60, 1.0, coolU));
  float coolHue = mix(coolBlueHue, coolGreenHue, coolSplit) +
    0.018 * sin(waveTime * 0.17 + 0.7) +
    globalHue;
  float saturationMax = clamp(u_saturation, 0.55, 1.0);
  float saturation = mix(saturationMax * 0.90, saturationMax, wake);
  vec3 colorA = hsvToRgb(vec3(warmHue, saturation, 1.0));
  vec3 colorB = hsvToRgb(vec3(fract(coolHue), saturation, 1.0));

  vec3 sheets = colorA * maskA + colorB * maskB;
  float coreProximity = exp(-pow((y - yCenter) / 0.072, 2.0));
  sheets *= 0.80 + 0.32 * coreProximity;
  float haloScale = clamp(u_halo, 0.0, 2.2);
  vec3 halos = (colorA * haloA + colorB * haloB) * (0.22 + wake * 0.17) * haloScale;

  float energy = 0.68 + wake * (0.20 + clamp(u_audioAmp, 0.0, 1.2) * 0.34);
  float fade = 0.74 + 0.26 * envelope;
  vec3 color = (sheets * energy + halos) * fade;

  float centerDistance = abs(y - yCenter);
  float softWidth = 0.0032 + u_soft * 0.00265;
  float centerGlow = u_lorentz * 0.014 / (1.0 + 132.0 * (centerDistance / softWidth) *
    (centerDistance / softWidth));
  float centerBloom = 0.009 * min(u_lorentz, 5.0) *
    exp(-centerDistance * centerDistance / (softWidth * softWidth * 8.0));
  float coreWidth = 0.0010 + u_thickness * 0.00043;
  float hotCore = exp(-pow(centerDistance / max(coreWidth, 0.00085), 2.0));
  float hotSoft = exp(-pow(centerDistance / 0.0074, 2.0));
  float hotSpotX = 0.20 * span * sin(waveTime * 0.27 + 1.1);
  float hotSpot = exp(-pow((x - hotSpotX) / max(span * 0.34, 0.001), 2.0));
  float coreScale = clamp(u_coreGlow, 0.0, 2.2);
  color += vec3(1.0, 0.97, 0.925) * coreScale *
    (centerGlow + centerBloom + hotCore * (0.68 + wake * 0.90) +
      hotSoft * (0.16 + wake * 0.46 + hotSpot * (0.14 + wake * 0.42)));

  return color * horizontal;
}

vec3 renderSpectralRibbon(vec2 point, float span, float audio) {
  if (u_spectral < 0.001) return vec3(0.0);
  vec3 woven = renderWovenRibbon(point, span, audio);
  if (u_glass < 0.001) return woven;
  vec3 dual = renderDualRibbon(point, span, audio);
  return mix(woven, dual, smoothstep(0.08, 0.78, u_glass));
}

vec3 renderRibbon(vec2 point, float span, float audio) {
  vec3 strand = renderStrand(point, span, audio);
  vec3 spectral = renderSpectralRibbon(point, span, audio);
  float spectralMix = saturate(u_spectral);
  return mix(strand, spectral + strand * 0.10, spectralMix);
}

float superellipseNorm(vec2 point, float halfWidth, float halfHeight, float exponent) {
  vec2 q = abs(point) / vec2(max(halfWidth, 0.001), max(halfHeight, 0.001));
  float value = pow(q.x, exponent) + pow(q.y, exponent);
  return pow(max(value, 0.0), 1.0 / max(exponent, 0.1));
}

vec3 backgroundColor(vec2 p) {
  vec3 color = vec3(0.0038, 0.0042, 0.0055);
  vec2 q1 = (p - vec2(-0.62, 0.55)) / vec2(0.30, 0.08);
  vec2 q2 = (p - vec2(0.63, -0.53)) / vec2(0.34, 0.10);
  float haze = exp(-dot(q1, q1) * 2.2) * 0.008 + exp(-dot(q2, q2) * 2.0) * 0.006;
  return color + vec3(0.78, 0.81, 0.87) * haze;
}

vec3 renderGlassScene(vec2 p, float audio) {
  vec2 local = p - ORB_CENTER;
  float orbScale = (u_res.x / u_res.y) / 0.80;
  float halfWidth = max(u_orbW * orbScale, 0.05);
  float halfHeight = max(u_orbH * orbScale, 0.04);
  float exponent = clamp(u_shape, 2.0, 5.0);
  float norm = superellipseNorm(local, halfWidth, halfHeight, exponent);
  float aa = max(fwidth(norm), 0.0015);
  float inside = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, norm);

  vec3 scene = backgroundColor(p);

  float wake = wakeAmount(audio);
  float ribbonSpan = halfWidth * 1.06 * (1.0 + wake * (u_audioWidth * 0.55 + 0.055));

  if (norm < 1.22) {
    float edgeBend = smoothstep(0.10, 1.0, norm);
    float baseRefraction = u_refraction * edgeBend * (0.42 + u_refractionDepth * 2.45);
    float dispersion = 0.10 + wake * (0.09 + max(u_audioDispersion, 0.0) * 0.11);
    vec2 sampleG = local * (1.0 - baseRefraction);
    vec2 sampleR = local * (1.0 - baseRefraction * (1.0 + dispersion));
    vec2 sampleB = local * (1.0 - baseRefraction * (1.0 - dispersion * 0.72));
    vec2 sampleCenter = local * (1.0 - baseRefraction * (0.94 + u_refractionDepth * 0.10));

    vec3 ribbonG = renderRibbon(sampleG, ribbonSpan, audio);
    vec3 ribbonR = renderRibbon(sampleR, ribbonSpan, audio);
    vec3 ribbonB = renderRibbon(sampleB, ribbonSpan, audio);
    vec3 ribbonCenter = renderRibbon(sampleCenter, ribbonSpan, audio);
    vec3 refracted = vec3(ribbonR.r, ribbonCenter.g, ribbonB.b);
    refracted = mix(ribbonCenter, refracted, 0.68 + wake * 0.12);
    refracted *= 1.10 + wake * 0.22;

    vec3 radial = vec3(local.x / halfWidth, local.y / halfHeight, 0.0);
    vec2 normalXY = normalize(radial.xy + vec2(0.00001)) * pow(clamp(norm, 0.0, 1.0), exponent * 0.78);
    float normalZ = sqrt(max(0.0, 1.0 - dot(normalXY, normalXY) * 0.70));
    vec3 normal = normalize(vec3(normalXY.x * 1.12, normalXY.y * 1.12, normalZ));
    vec3 lightDirection = normalize(vec3(0.34, 0.76, 0.55));
    float diffuse = max(dot(normal, lightDirection), 0.0);
    float vertical = local.y / halfHeight;
    float glossMix = saturate(u_gloss / 8.0);
    float specular = pow(diffuse, mix(96.0, 10.0, glossMix)) * u_specular * 0.95;
    float glossHighlight = pow(diffuse, mix(22.0, 4.0, glossMix)) * mix(0.006, 0.030, glossMix);
    float fresnel = pow(1.0 - clamp(normal.z, 0.0, 1.0), 2.85);
    float topBias = smoothstep(-0.88, 0.92, vertical);
    float bottomBias = 1.0 - smoothstep(-0.98, 0.35, vertical);
    float rimBand = exp(-pow((norm - 0.990) / 0.011, 2.0));
    float edgeLine = exp(-pow((norm - 1.012) / 0.009, 2.0));
    float angle = atan(local.y / halfHeight, local.x / halfWidth);
    vec3 edgeSpectrum = vec3(
      0.5 + 0.5 * sin(angle * 2.0 + 0.45),
      0.5 + 0.5 * sin(angle * 2.0 + 2.55),
      0.5 + 0.5 * sin(angle * 2.0 + 4.65)
    );
    vec3 rimColor = vec3(1.0) * rimBand * (0.008 + bottomBias * 0.48 + topBias * 0.008);
    rimColor += edgeSpectrum * rimBand * (0.005 + bottomBias * 0.27 + topBias * 0.004);
    rimColor += vec3(0.93, 0.96, 1.0) * fresnel * u_edgeGlow * 0.58;
    rimColor += vec3(1.0, 0.985, 0.95) *
      (specular + glossHighlight * 0.26 + edgeLine * (0.009 + bottomBias * 0.080 + topBias * 0.007));

    vec3 interiorBase = vec3(0.0075, 0.0105, 0.0150);
    interiorBase += vec3(0.018, 0.025, 0.034) * pow(max(0.0, 1.0 - norm), 1.65);
    interiorBase += vec3(0.009, 0.012, 0.017) * topBias * (1.0 - norm * 0.35);
    float lensFade = smoothstep(0.03, 0.18, abs(local.y) + abs(local.x) * 0.23);
    vec3 interior = interiorBase + refracted * inside * (0.80 + 0.20 * lensFade);
    interior += rimColor * inside;
    float opacity = saturate(u_glassOpacity);
    vec3 smokedGlass = vec3(0.006, 0.007, 0.009) + interiorBase * 0.55;
    interior = mix(interior, smokedGlass, opacity * 0.72);

    float outerHalo = exp(-max(norm - 1.0, 0.0) * 21.0) * (1.0 - inside);
    float outerStrength = max(u_outerGlow, 0.0) * 0.018;
    vec3 orbOnBlack = interior + vec3(0.70, 0.77, 0.91) * outerHalo * outerStrength;
    scene += orbOnBlack * inside;
    scene += vec3(0.70, 0.77, 0.91) * outerHalo * outerStrength;
  }

  // The soft caustic lives below the lens, not inside the glass silhouette.
  vec2 causticPoint = vec2(
    local.x / (halfWidth * 0.64),
    (local.y + halfHeight * 1.62) / (halfHeight * 0.50)
  );
  float causticShape = exp(-dot(causticPoint, causticPoint) * 3.35);
  float belowOrb = smoothstep(halfHeight * 0.92, halfHeight * 1.30, -local.y);
  if (causticShape * belowOrb > 0.001) {
    vec2 causticSample = vec2(local.x * 0.86, local.y + halfHeight * 1.12);
    vec3 causticRibbon = renderRibbon(causticSample, ribbonSpan * 1.05, audio * 0.24);
    vec3 spectralTint = vec3(
      0.14 + 0.22 * (0.5 + 0.5 * sin(local.x * 23.0 + 0.7)),
      0.26 + 0.18 * (0.5 + 0.5 * sin(local.x * 19.0 + 2.1)),
      0.66 + 0.24 * (0.5 + 0.5 * sin(local.x * 17.0 + 4.4))
    );
    float causticHue = sin(u_time * 0.19 + local.x * 3.2) * 0.58;
    spectralTint = hueRotate(spectralTint, causticHue);
    scene += (causticRibbon * 0.60 + spectralTint * 0.23) *
      causticShape * belowOrb * u_caustic * (0.88 + wake * 0.56);
  }

  return scene;
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * u_res) / u_res.y;
  float aspect = u_res.x / u_res.y;
  float audio = saturate(u_audio);
  float glassMix = saturate(u_glass);
  float activeWake = wakeAmount(audio);

  float freeSpan = 0.40 * u_scale * u_visibleWidth *
    (1.0 + activeWake * (u_audioWidth * 0.42 + 0.035));
  freeSpan = min(freeSpan, aspect * 0.47);

  vec3 color = backgroundColor(p);

  if (glassMix < 0.999) {
    vec3 freeRibbon = renderRibbon(p - ORB_CENTER, freeSpan, audio);
    color += freeRibbon * (1.0 - glassMix);
  }

  if (glassMix > 0.001) {
    vec3 glassScene = renderGlassScene(p, audio);
    color = mix(color, glassScene, glassMix);
  }

  // Filmic compression keeps the hot center white without flattening the spectral edges.
  color = 1.0 - exp(-color * 1.30);
  color = pow(max(color, 0.0), vec3(0.92));

  vec2 vignettePoint = (gl_FragCoord.xy / u_res - 0.5) * vec2(aspect, 1.0);
  float vignette = 1.0 - smoothstep(0.52, 1.05, length(vignettePoint)) * 0.27;
  color *= vignette;

  // Fine static dither prevents visible banding in the deep black glass.
  float dither = (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  color += dither;

  outColor = vec4(max(color, 0.0), 1.0);
}
`;
