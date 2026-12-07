uniform float uTime;
uniform samplerCube uEnvMap;
uniform float uHasEnvMap;

uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform float uAmbientScale;
uniform float uLightning;
uniform sampler2D uWakeFoam;
uniform float uWakeActive;
uniform float uUnderwater;
uniform vec3 uUnderwaterColor;

uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uScatterColor;
uniform vec3 uSkyColor;

uniform float uFresnelBias;
uniform float uFresnelPower;
uniform float uReflectionStrength;
uniform float uRoughness;
uniform float uSpecularStrength;
uniform float uScatterStrength;
uniform float uDetailNormalStrength;

uniform vec3 uFoamColor;
uniform float uFoamThreshold;
uniform float uFoamIntensity;

uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uShowNormals;

// Ripple system (fragment shader uses only the domain bounds for UV, normal work is in vert)
uniform sampler2D uRippleMap;
uniform vec2  uRippleDecode;
uniform vec2  uRippleDomainMin;
uniform vec2  uRippleDomainSize;

varying vec3 vWorldPosition;
varying vec3 vWorldNormal;
varying float vWaveHeight;
varying float vJacobian;
varying vec2 vRippleUV;

const float PI = 3.14159265359;

// Fast 2D hash and smooth value noise for procedural foam breakup and micro-ripples.
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);

  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));

  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Analytical finite-difference gradient of 2-octave scrolled noise for micro-wave detail.
vec2 detailNormalSlope(vec2 xz, float t) {
  vec2 uv1 = xz * 0.42 + vec2(t * 0.35, t * 0.22);
  vec2 uv2 = xz * 0.95 + vec2(-t * 0.28, t * 0.41);
  float eps = 0.08;

  float h0 = valueNoise(uv1) * 0.65 + valueNoise(uv2) * 0.35;
  float hx = valueNoise(uv1 + vec2(eps, 0.0)) * 0.65 + valueNoise(uv2 + vec2(eps, 0.0)) * 0.35;
  float hz = valueNoise(uv1 + vec2(0.0, eps)) * 0.65 + valueNoise(uv2 + vec2(0.0, eps)) * 0.35;

  return vec2(hx - h0, hz - h0) / eps;
}

float fbmFoam(vec2 xz, float t) {
  vec2 uv = xz * 0.32 + vec2(t * 0.08, -t * 0.06);
  float n = valueNoise(uv) * 0.6;
  n += valueNoise(uv * 2.15 + vec2(-t * 0.12, t * 0.09)) * 0.4;
  return n;
}

// GGX / Trowbridge-Reitz normal distribution and Smith geometry visibility.
float distributionGGX(float NdotH, float alpha) {
  float a2 = alpha * alpha;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 0.0001);
}

float geometrySchlickGGX(float NdotX, float k) {
  return NdotX / max(NdotX * (1.0 - k) + k, 0.0001);
}

void main() {
  vec3 analyticN = normalize(vWorldNormal);
  vec3 toCamera = cameraPosition - vWorldPosition;
  float dist = length(toCamera);
  vec3 V = toCamera / max(dist, 0.0001);

  // Sub-grid capillary/wind-wave normal perturbation (faded with distance to prevent aliasing).
  float detailFade = 1.0 - smoothstep(25.0, 145.0, dist);
  vec2 microSlope = detailNormalSlope(vWorldPosition.xz, uTime) * uDetailNormalStrength * detailFade;
  vec3 N = normalize(vec3(
    analyticN.x - microSlope.x,
    analyticN.y,
    analyticN.z - microSlope.y
  ));

  if (uShowNormals > 1.5) {
    // Ripple debug: show ripple texture encoded height as blue-white overlay
    float rDbg = texture2D(uRippleMap, clamp(vRippleUV, 0.0, 1.0)).r;
    float rH = clamp((rDbg - uRippleDecode.x) * uRippleDecode.y, -1.0, 1.0); // back to [-1, 1]
    vec3 rippleColor = rH > 0.0
      ? mix(vec3(0.0, 0.3, 1.0), vec3(1.0, 1.0, 1.0), rH)
      : mix(vec3(0.0, 0.1, 0.2), vec3(0.0, 0.3, 1.0), rH + 1.0);
    gl_FragColor = vec4(rippleColor, 1.0);
    return;
  }
  if (uShowNormals > 0.5) {
    gl_FragColor = vec4(N * 0.5 + 0.5, 1.0);
    return;
  }

  // Underwater-only underside coloration, with simplified transmission and attenuation.
  if (uUnderwater > 0.5) {
    float facing = clamp(dot(-N, V), 0.0, 1.0);
    vec3 transmission = mix(vec3(0.018,0.11,0.16),vec3(0.16,0.43,0.48),facing);
    float glint = pow(max(dot(normalize(uSunDirection), -V),0.0),18.0);
    transmission += vec3(0.10,0.18,0.16)*glint;
    transmission *= max(0.08,uAmbientScale);
    float attenuation = 1.0 - exp(-pow(dist * 0.047, 2.0));
    gl_FragColor = vec4(mix(transmission,uUnderwaterColor,attenuation),1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  vec3 L = normalize(uSunDirection);
  vec3 H = normalize(L + V);

  float NdotV = max(dot(N, V), 0.001);
  float NdotL = max(dot(N, L), 0.0);
  float NdotH = max(dot(N, H), 0.0);
  float VdotH = max(dot(V, H), 0.0);

  // 1. Schlick Fresnel reflectance (air-water interface F0 ~ 0.02)
  float fresnel = clamp(
    uFresnelBias + (1.0 - uFresnelBias) * pow(1.0 - NdotV, uFresnelPower),
    0.0,
    1.0
  );

  // 2. Sky / environment reflection
  vec3 R = reflect(-V, N);
  R.y = max(R.y, 0.015);
  R = normalize(R);

  vec3 envReflection = uSkyColor;
  if (uHasEnvMap > 0.5) {
    envReflection = textureCube(uEnvMap, R).rgb;
  }

  // 3. Water body colour variation & empirical crest subsurface scattering
  float heightFactor = smoothstep(-1.8, 1.6, vWaveHeight);
  vec3 bodyColor = mix(uDeepColor, uShallowColor, heightFactor);

  // Forward-scattered sunlight through thinner elevated wave crests
  vec3 scatterDir = normalize(L + N * 0.45);
  float forwardScatter = pow(max(dot(V, -scatterDir), 0.0), 3.0);
  float crestThinness = smoothstep(-0.25, 1.45, vWaveHeight);
  float ambientBounce = NdotL * 0.22;
  bodyColor += uScatterColor * uSunColor * (forwardScatter * crestThinness + ambientBounce) * uScatterStrength;

  // Combine refracted body colour and reflected sky using Fresnel
  vec3 color = mix(bodyColor * uAmbientScale, envReflection * uReflectionStrength, fresnel);

  // 4. GGX microfacet specular sun glint
  float alpha = max(uRoughness * uRoughness, 0.002);
  float D = distributionGGX(NdotH, alpha);
  float k = ((uRoughness + 1.0) * (uRoughness + 1.0)) / 8.0;
  float G = geometrySchlickGGX(NdotV, k) * geometrySchlickGGX(NdotL, k);
  float Fspec = uFresnelBias + (1.0 - uFresnelBias) * pow(1.0 - VdotH, 5.0);
  vec3 specular = ((D * G * Fspec) / max(4.0 * NdotV * NdotL, 0.001)) * NdotL * uSunColor * uSunIntensity * uSpecularStrength;
  color += specular;

  // 5. Crest foam driven by Gerstner horizontal compression (1 - Jacobian) + elevation
  float compression = clamp(1.0 - vJacobian, 0.0, 1.6);
  float crestSignal = compression * 0.78 + smoothstep(0.35, 1.8, vWaveHeight) * 0.52;
  float foamNoise = fbmFoam(vWorldPosition.xz, uTime);
  float foamFade = 1.0 - smoothstep(110.0, 240.0, dist);
  float foamMask = smoothstep(
    uFoamThreshold,
    uFoamThreshold + 0.35,
    crestSignal * (0.52 + 0.72 * foamNoise)
  ) * foamFade;

  vec3 foamLit = uFoamColor * (0.45 + 0.55 * NdotL) * uAmbientScale;
  color = mix(color, foamLit, clamp(foamMask * uFoamIntensity, 0.0, 1.0));

  // Surface-locked foam history: texture UV derives from displaced world XZ.
  if (uWakeActive > 0.5) {
    vec2 wakeUV = (vWorldPosition.xz - uRippleDomainMin) / uRippleDomainSize;
    if (wakeUV.x >= 0.0 && wakeUV.x <= 1.0 && wakeUV.y >= 0.0 && wakeUV.y <= 1.0) {
      float wake = texture2D(uWakeFoam,wakeUV).r;
      float breakup = valueNoise(vWorldPosition.xz*3.7+vec2(uTime*0.17,-uTime*0.11));
      color = mix(color,foamLit,clamp(wake*(0.50+breakup*0.95),0.0,0.94));
    }
  }
  // 6. Exponential squared horizon fog: sample sky cubemap just above horizon
  // along the view ray so distant water blends seamlessly at any sun angle.
  vec3 horizonDir = normalize(vec3(
    vWorldPosition.x - cameraPosition.x,
    0.025 * max(dist, 1.0),
    vWorldPosition.z - cameraPosition.z
  ));
  vec3 horizonFogColor = uHasEnvMap > 0.5 ? textureCube(uEnvMap, horizonDir).rgb : uFogColor;
  float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  color = mix(color, horizonFogColor, clamp(fogFactor, 0.0, 1.0));

  color += vec3(0.18, 0.24, 0.36) * uLightning;
  gl_FragColor = vec4(color, 1.0);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

