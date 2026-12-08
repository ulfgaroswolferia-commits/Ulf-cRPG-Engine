import { Filter, GlProgram } from 'pixi.js';

export const ENGINE_NAME = 'Ulf-cRPG-Engine';

export type RenderBufferMode =
  | 'final_pbr'
  | 'albedo_only'
  | 'normal_map'
  | 'depth_dag'
  | 'walkability_fov';

export interface ScreenSpacePointLight {
  screenX: number;
  screenY: number;
  zHeightPx: number;
  r: number;
  g: number;
  b: number;
  intensity: number;
  radiusPx: number;
}

export interface SurfaceNormalMaterialSample {
  nx: number;
  ny: number;
  roughness: number;
  metallic: number;
}

/**
 * Pure mathematical evaluation of the 2.5D Deferred Normal-Mapped PBR lighting model
 * (Blinn-Phong / GGX approximation with metallic specular response and radial falloff).
 */
export function evaluateDeferredPbrLightAtPoint(
  px: number,
  py: number,
  surface: SurfaceNormalMaterialSample,
  lights: ReadonlyArray<ScreenSpacePointLight>,
  ambientIntensity: number,
  out?: { r: number; g: number; b: number; specular: number }
): { r: number; g: number; b: number; specular: number } {
  const nz = Math.sqrt(Math.max(0.05, 1.0 - surface.nx * surface.nx - surface.ny * surface.ny));

  let totalR = ambientIntensity * 0.84;
  let totalG = ambientIntensity * 0.91;
  let totalB = ambientIntensity * 1.14;
  let totalSpec = 0;

  for (const l of lights) {
    const dx = l.screenX - px;
    const dy = l.screenY - py;
    const dist2D = Math.hypot(dx, dy);
    if (dist2D >= l.radiusPx) continue;

    const invLen = 1.0 / Math.max(1.0, Math.hypot(dx, dy, l.zHeightPx));
    const lx = dx * invLen;
    const ly = dy * invLen;
    const lz = l.zHeightPx * invLen;

    const nDotL = Math.max(0.0, surface.nx * lx + surface.ny * ly + nz * lz);
    const normDist = dist2D / l.radiusPx;
    const attenuation = Math.pow(1.0 - normDist * normDist, 2.0) * l.intensity;

    const hx = lx;
    const hy = ly;
    const hz = lz + 1.0;
    const hLen = Math.max(0.001, Math.hypot(hx, hy, hz));
    const nDotH = Math.max(
      0.0,
      (surface.nx * hx + surface.ny * hy + nz * hz) / hLen
    );

    const shininess = Math.max(4.0, (1.0 - surface.roughness) * 64.0);
    const spec =
      Math.pow(nDotH, shininess) *
      (0.18 + surface.metallic * 0.85) *
      attenuation *
      (nDotL > 0 ? 1.0 : 0.0);

    const diffuseTerm = (0.32 + 0.68 * nDotL) * attenuation;
    totalR += l.r * diffuseTerm + l.r * spec;
    totalG += l.g * diffuseTerm + l.g * spec;
    totalB += l.b * diffuseTerm + l.b * spec;
    totalSpec += spec;
  }

  if (out) {
    out.r = totalR;
    out.g = totalG;
    out.b = totalB;
    out.specular = totalSpec;
    return out;
  }

  return {
    r: totalR,
    g: totalG,
    b: totalB,
    specular: totalSpec
  };
}

const VERTEX_GLSL = `
in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vScreenPx;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition( void )
{
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    vScreenPx = position;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0*uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord( void )
{
    return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void)
{
    gl_Position = filterVertexPosition();
    vTextureCoord = filterTextureCoord();
}
`;

const FRAGMENT_GLSL = `
precision highp float;
in vec2 vTextureCoord;
in vec2 vScreenPx;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec4 uInputSize;
uniform float uAmbient;
uniform float uTime;
uniform float uEnablePbr;
uniform vec2 uCameraOffset;
uniform float uZoom;
uniform float uMistDensity;
uniform float uCloudShadowStrength;
uniform float uGodRayStrength;
uniform float uLightningFlash;
uniform float uLightningWarm;
uniform vec2 uPlayerScreenPos;
uniform float uNightFogStrength;
uniform vec4 uLight0PosRad;
uniform vec4 uLight0ColInt;
uniform vec4 uLight1PosRad;
uniform vec4 uLight1ColInt;
uniform vec4 uLight2PosRad;
uniform vec4 uLight2ColInt;
uniform vec4 uLight3PosRad;
uniform vec4 uLight3ColInt;
uniform vec4 uLight4PosRad;
uniform vec4 uLight4ColInt;
uniform vec4 uLight5PosRad;
uniform vec4 uLight5ColInt;
uniform vec4 uLight6PosRad;
uniform vec4 uLight6ColInt;
uniform vec4 uLight7PosRad;
uniform vec4 uLight7ColInt;
uniform vec4 uLight8PosRad;
uniform vec4 uLight8ColInt;
uniform vec4 uLight9PosRad;
uniform vec4 uLight9ColInt;
uniform vec4 uLight10PosRad;
uniform vec4 uLight10ColInt;
uniform vec4 uLight11PosRad;
uniform vec4 uLight11ColInt;

float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
}

float mistNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbmMist(vec2 p) {
    float v = 0.0;
    float a = 0.56;
    for (int i = 0; i < 2; i++) {
        v += a * mistNoise(p);
        p *= 2.03;
        a *= 0.44;
    }
    return v;
}

vec3 evalPointLight(vec4 posRad, vec4 colInt, vec2 fragPx, vec3 N, vec3 albedo) {
    if (posRad.w <= 1.0 || colInt.w <= 0.001) return vec3(0.0);
    vec2 delta = posRad.xy - fragPx;
    float distSq = dot(delta, delta);
    float radSq = posRad.w * posRad.w;
    if (distSq >= radSq) return vec3(0.0);

    float normDSq = distSq / radSq;
    float oneMinus = max(0.0, 1.0 - normDSq);
    float atten = oneMinus * oneMinus * min(colInt.w, 1.45);

    vec3 L = normalize(vec3(delta, posRad.z));
    float nDotL = max(0.0, dot(N, L));

    vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
    float nDotH = max(0.0, dot(N, H));
    float spec = pow(nDotH, 28.0) * 0.16 * atten;

    vec3 diffuse = albedo * colInt.rgb * (0.24 + 0.56 * nDotL) * atten;
    vec3 specular = colInt.rgb * spec;
    return diffuse + specular;
}

// Narkowicz ACES Filmic Tone Mapping curve for cinematic contrast & highlight rolloff
vec3 acesFilmic(vec3 x) {
    float a = 2.51;
    float b = 0.03;
    float c = 2.43;
    float d = 0.59;
    float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main(void) {
    vec4 base = texture(uTexture, vTextureCoord);
    if (uEnablePbr < 0.5) {
        finalColor = base;
        return;
    }

    // Stable upward normal to avoid spatial pixel aliasing and shimmering on high-contrast edges
    vec3 N = vec3(0.0, 0.0, 1.0);

    // Fast 4-tap diagonal Bloom with smooth knee for flames, torches, magic crystals and lights
    vec2 bStep = uInputSize.zw * 3.4;

    vec3 s1 = texture(uTexture, vTextureCoord + vec2(-bStep.x, -bStep.y)).rgb;
    vec3 s2 = texture(uTexture, vTextureCoord + vec2( bStep.x, -bStep.y)).rgb;
    vec3 s3 = texture(uTexture, vTextureCoord + vec2(-bStep.x,  bStep.y)).rgb;
    vec3 s4 = texture(uTexture, vTextureCoord + vec2( bStep.x,  bStep.y)).rgb;

    vec3 bloomSample = (s1 + s2 + s3 + s4) * 0.25;
    vec3 bloomThreshold = clamp((bloomSample - vec3(0.55)) * 2.0, 0.0, 1.0);
    vec3 bloomGlow = bloomThreshold * bloomThreshold * vec3(1.35, 1.08, 0.85) * 0.35;

    // Smooth continuous per-pixel world-space organic light dappling & drifting cloud shadows
    vec2 worldCoord = (vScreenPx - uCameraOffset) / max(0.2, uZoom);
    float dappleNoise = fbmMist(worldCoord * 0.0055);
    float dappleMod = 0.94 + dappleNoise * 0.12;
    if (uCloudShadowStrength > 0.001) {
        float cloudN = fbmMist(worldCoord * 0.0013 + vec2(uTime * 0.018, uTime * 0.009));
        float cloudShade = smoothstep(0.42, 0.84, cloudN) * uCloudShadowStrength * 2.0;
        dappleMod *= (1.0 - cloudShade);
    }

    // Natural ambient illumination with time-of-day atmospheric color grading
    // Cool crisp moonlight at low ambient; subtle warm golden daylight at high ambient
    float ambFactor = mix(0.76, 1.03, clamp(uAmbient, 0.1, 1.0));
    float dayFactor = smoothstep(0.32, 0.85, uAmbient);
    vec3 ambientTint = mix(vec3(0.86, 0.92, 1.08), vec3(1.03, 0.99, 0.94), dayFactor);
    vec3 ambientCol = base.rgb * ambientTint * ambFactor * dappleMod;

    vec3 dynamicLights = vec3(0.0);
    dynamicLights += evalPointLight(uLight0PosRad, uLight0ColInt, vScreenPx, N, base.rgb);
    dynamicLights += evalPointLight(uLight1PosRad, uLight1ColInt, vScreenPx, N, base.rgb);
    dynamicLights += evalPointLight(uLight2PosRad, uLight2ColInt, vScreenPx, N, base.rgb);
    dynamicLights += evalPointLight(uLight3PosRad, uLight3ColInt, vScreenPx, N, base.rgb);
    dynamicLights += evalPointLight(uLight4PosRad, uLight4ColInt, vScreenPx, N, base.rgb);
    dynamicLights += evalPointLight(uLight5PosRad, uLight5ColInt, vScreenPx, N, base.rgb);
    dynamicLights += evalPointLight(uLight6PosRad, uLight6ColInt, vScreenPx, N, base.rgb);
    dynamicLights += evalPointLight(uLight7PosRad, uLight7ColInt, vScreenPx, N, base.rgb);
    dynamicLights += evalPointLight(uLight8PosRad, uLight8ColInt, vScreenPx, N, base.rgb);
    dynamicLights += evalPointLight(uLight9PosRad, uLight9ColInt, vScreenPx, N, base.rgb);
    dynamicLights += evalPointLight(uLight10PosRad, uLight10ColInt, vScreenPx, N, base.rgb);
    dynamicLights += evalPointLight(uLight11PosRad, uLight11ColInt, vScreenPx, N, base.rgb);

    // Energy-conserving soft-knee compression so overlapping lights never blind or wash out textures
    dynamicLights = dynamicLights / (vec3(1.0) + dynamicLights * 0.95);

    // Subtle drifting woodland / swamp mist (density driven by weather & biome)
    float mist = fbmMist(worldCoord * 0.0035 + vec2(uTime * 0.03, -uTime * 0.015));
    float mistMask = smoothstep(0.46, 0.82, mist) * max(0.02, uMistDensity);
    vec3 mistCol = (vec3(0.14, 0.18, 0.24) + dynamicLights * 0.24) * mistMask;

    // Subtle diagonal sunlight shafts (god-rays) during dawn & clear daylight outdoors
    vec3 godRayCol = vec3(0.0);
    if (uGodRayStrength > 0.001) {
        float rayCoord = worldCoord.x * 0.0042 + worldCoord.y * 0.0024 - uTime * 0.014;
        float rayBand = pow(max(0.0, sin(rayCoord) * 0.5 + 0.5), 4.0);
        float rayNoise = mistNoise(vec2(rayCoord * 0.65, uTime * 0.02));
        float topFade = clamp(1.0 - vTextureCoord.y * 0.75, 0.15, 1.0);
        godRayCol = vec3(1.0, 0.88, 0.66) * rayBand * rayNoise * topFade * uGodRayStrength;
    }

    // Gentle non-strobing storm lightning or amber spark-storm sky flash
    vec3 flashCol = vec3(0.0);
    if (uLightningFlash > 0.001) {
        vec3 flashTint = mix(vec3(0.76, 0.86, 1.0), vec3(1.0, 0.78, 0.45), uLightningWarm);
        flashCol = (base.rgb * 0.55 + vec3(0.25)) * flashTint * uLightningFlash;
    }

    vec3 rawColor = ambientCol + dynamicLights + bloomGlow + mistCol + godRayCol + flashCol;

    // ACES Filmic tonemapping for lush, rich dark-fantasy contrast & deep velvet blacks
    vec3 graded = acesFilmic(rawColor * 1.08);
    // Subtle painterly vibrancy lift without oversaturating
    float luma = dot(graded, vec3(0.299, 0.587, 0.114));
    graded = mix(vec3(luma), graded, 1.06);

    // Nocturnal Fog of War starting ~3.8 isometric tiles away from the hero
    if (uNightFogStrength > 0.001) {
        vec2 deltaFromPlayer = (vScreenPx - uPlayerScreenPos) / max(0.2, uZoom);
        float isoTileDist = length(vec2(deltaFromPlayer.x / 32.0, deltaFromPlayer.y / 16.0));
        float fogNoise = fbmMist(worldCoord * 0.0065 + vec2(uTime * 0.022, -uTime * 0.014));
        float noisyDist = isoTileDist + (fogNoise - 0.5) * 1.15;
        float fogFactor = smoothstep(3.6, 8.8, noisyDist) * uNightFogStrength;
        // Dynamic lights (torches, campfires, crystals) carve warm pockets through the night fog
        float lightPunch = clamp(dot(dynamicLights, vec3(0.65, 0.65, 0.65)), 0.0, 0.72);
        fogFactor = clamp(fogFactor * (1.0 - lightPunch), 0.0, 0.94);
        vec3 nightFogColor = vec3(0.035, 0.052, 0.088) + vec3(0.025, 0.036, 0.055) * fogNoise;
        graded = mix(graded, nightFogColor, fogFactor);
    }

    // Gentle vignette
    vec2 centered = vTextureCoord * 2.0 - 1.0;
    float vig = clamp(1.0 - dot(centered, centered) * 0.14, 0.75, 1.0);
    graded *= vig;

    finalColor = vec4(clamp(graded, 0.0, 1.0), base.a);
}
`;

export function createAtmosphericPostFilter(): Filter | null {
  try {
    const glProgram = GlProgram.from({
      vertex: VERTEX_GLSL.trim(),
      fragment: FRAGMENT_GLSL.trim(),
      name: 'ulf-crpg-engine-post-fx'
    });
    return new Filter({
      glProgram,
      resources: {
        postUniforms: {
          uAmbient: { value: 0.46, type: 'f32' },
          uTime: { value: 0.0, type: 'f32' },
          uEnablePbr: { value: 1.0, type: 'f32' },
          uCameraOffset: { value: [640, 360], type: 'vec2<f32>' },
          uZoom: { value: 1.0, type: 'f32' },
          uMistDensity: { value: 0.035, type: 'f32' },
          uCloudShadowStrength: { value: 0.0, type: 'f32' },
          uGodRayStrength: { value: 0.0, type: 'f32' },
          uLightningFlash: { value: 0.0, type: 'f32' },
          uLightningWarm: { value: 0.0, type: 'f32' },
          uPlayerScreenPos: { value: [640, 360], type: 'vec2<f32>' },
          uNightFogStrength: { value: 0.0, type: 'f32' },
          uLight0PosRad: { value: [0, 0, 42, 0], type: 'vec4<f32>' },
          uLight0ColInt: { value: [1, 0.65, 0.25, 0], type: 'vec4<f32>' },
          uLight1PosRad: { value: [0, 0, 42, 0], type: 'vec4<f32>' },
          uLight1ColInt: { value: [1, 0.65, 0.25, 0], type: 'vec4<f32>' },
          uLight2PosRad: { value: [0, 0, 42, 0], type: 'vec4<f32>' },
          uLight2ColInt: { value: [1, 0.65, 0.25, 0], type: 'vec4<f32>' },
          uLight3PosRad: { value: [0, 0, 42, 0], type: 'vec4<f32>' },
          uLight3ColInt: { value: [1, 0.65, 0.25, 0], type: 'vec4<f32>' },
          uLight4PosRad: { value: [0, 0, 42, 0], type: 'vec4<f32>' },
          uLight4ColInt: { value: [1, 0.65, 0.25, 0], type: 'vec4<f32>' },
          uLight5PosRad: { value: [0, 0, 42, 0], type: 'vec4<f32>' },
          uLight5ColInt: { value: [1, 0.65, 0.25, 0], type: 'vec4<f32>' },
          uLight6PosRad: { value: [0, 0, 42, 0], type: 'vec4<f32>' },
          uLight6ColInt: { value: [1, 0.65, 0.25, 0], type: 'vec4<f32>' },
          uLight7PosRad: { value: [0, 0, 42, 0], type: 'vec4<f32>' },
          uLight7ColInt: { value: [1, 0.65, 0.25, 0], type: 'vec4<f32>' },
          uLight8PosRad: { value: [0, 0, 42, 0], type: 'vec4<f32>' },
          uLight8ColInt: { value: [1, 0.65, 0.25, 0], type: 'vec4<f32>' },
          uLight9PosRad: { value: [0, 0, 42, 0], type: 'vec4<f32>' },
          uLight9ColInt: { value: [1, 0.65, 0.25, 0], type: 'vec4<f32>' },
          uLight10PosRad: { value: [0, 0, 42, 0], type: 'vec4<f32>' },
          uLight10ColInt: { value: [1, 0.65, 0.25, 0], type: 'vec4<f32>' },
          uLight11PosRad: { value: [0, 0, 42, 0], type: 'vec4<f32>' },
          uLight11ColInt: { value: [1, 0.65, 0.25, 0], type: 'vec4<f32>' }
        }
      }
    });
  } catch {
    return null;
  }
}

const MAX_POST_LIGHTS = 12;

export interface AtmosphericUniformExtras {
  mistDensity?: number;
  cloudShadowStrength?: number;
  godRayStrength?: number;
  lightningFlash?: number;
  lightningWarm?: number;
  playerScreenX?: number;
  playerScreenY?: number;
  nightFogStrength?: number;
}

export function updateAtmosphericFilterUniforms(
  filter: Filter | null,
  ambient: number,
  time: number,
  enablePbr: boolean,
  cameraOffsetX: number,
  cameraOffsetY: number,
  zoom: number,
  lights: ReadonlyArray<ScreenSpacePointLight>,
  viewportCenterX = 640,
  viewportCenterY = 360,
  extras?: AtmosphericUniformExtras
): void {
  if (!filter) return;
  const group = filter.resources.postUniforms?.uniforms;
  if (!group) return;

  group.uAmbient = ambient;
  group.uTime = time;
  group.uEnablePbr = enablePbr ? 1.0 : 0.0;
  if (!group.uCameraOffset) {
    group.uCameraOffset = [cameraOffsetX, cameraOffsetY];
  } else {
    group.uCameraOffset[0] = cameraOffsetX;
    group.uCameraOffset[1] = cameraOffsetY;
  }
  group.uZoom = zoom;
  group.uMistDensity = extras?.mistDensity ?? 0.035;
  group.uCloudShadowStrength = extras?.cloudShadowStrength ?? 0.0;
  group.uGodRayStrength = extras?.godRayStrength ?? 0.0;
  group.uLightningFlash = extras?.lightningFlash ?? 0.0;
  group.uLightningWarm = extras?.lightningWarm ?? 0.0;
  const px = extras?.playerScreenX ?? viewportCenterX;
  const py = extras?.playerScreenY ?? viewportCenterY;
  if (!group.uPlayerScreenPos) {
    group.uPlayerScreenPos = [px, py];
  } else {
    group.uPlayerScreenPos[0] = px;
    group.uPlayerScreenPos[1] = py;
  }
  group.uNightFogStrength = extras?.nightFogStrength ?? 0.0;

  const selectedLights: ScreenSpacePointLight[] =
    lights.length <= MAX_POST_LIGHTS
      ? (lights as ScreenSpacePointLight[])
      : [...lights]
          .sort((a, b) => {
            const ax = cameraOffsetX + a.screenX * zoom;
            const ay = cameraOffsetY + a.screenY * zoom;
            const bx = cameraOffsetX + b.screenX * zoom;
            const by = cameraOffsetY + b.screenY * zoom;
            const da =
              ((ax - viewportCenterX) * (ax - viewportCenterX) +
                (ay - viewportCenterY) * (ay - viewportCenterY)) /
              Math.max(0.25, a.intensity);
            const db =
              ((bx - viewportCenterX) * (bx - viewportCenterX) +
                (by - viewportCenterY) * (by - viewportCenterY)) /
              Math.max(0.25, b.intensity);
            return da - db;
          })
          .slice(0, MAX_POST_LIGHTS);

  for (let i = 0; i < MAX_POST_LIGHTS; i++) {
    const l = selectedLights[i];
    const posKey = `uLight${i}PosRad`;
    const colKey = `uLight${i}ColInt`;
    if (l) {
      const canvasX = cameraOffsetX + l.screenX * zoom;
      const canvasY = cameraOffsetY + (l.screenY - 24) * zoom;
      if (!group[posKey]) {
        group[posKey] = [canvasX, canvasY, l.zHeightPx * zoom, l.radiusPx * zoom];
      } else {
        group[posKey][0] = canvasX;
        group[posKey][1] = canvasY;
        group[posKey][2] = l.zHeightPx * zoom;
        group[posKey][3] = l.radiusPx * zoom;
      }
      if (!group[colKey]) {
        group[colKey] = [l.r, l.g, l.b, l.intensity];
      } else {
        group[colKey][0] = l.r;
        group[colKey][1] = l.g;
        group[colKey][2] = l.b;
        group[colKey][3] = l.intensity;
      }
    } else {
      if (!group[posKey]) {
        group[posKey] = [0, 0, 0, 0];
      } else {
        group[posKey][0] = 0;
        group[posKey][1] = 0;
        group[posKey][2] = 0;
        group[posKey][3] = 0;
      }
      if (!group[colKey]) {
        group[colKey] = [0, 0, 0, 0];
      } else {
        group[colKey][0] = 0;
        group[colKey][1] = 0;
        group[colKey][2] = 0;
        group[colKey][3] = 0;
      }
    }
  }
}
