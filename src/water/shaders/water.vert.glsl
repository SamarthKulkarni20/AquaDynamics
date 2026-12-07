#define MAX_WAVES 4

uniform float uTime;
uniform vec4  uWaveParams[MAX_WAVES]; // (amplitude, wavelength, effectiveQ, speed)
uniform vec2  uWaveDirs[MAX_WAVES];   // normalized (dirX, dirZ)

// Ripple system -------------------------------------------------------
// uRippleMap stores height in .r; uRippleDecode = (offset, scale) converts
// encoded texels into signed unit height h = (r - offset) * scale:
//   CPU DataTexture (Uint8, 128=0): (0.5, 2.0)
//   GPU Float/HalfFloat RenderTarget: (0.0, 1.0)
uniform sampler2D uRippleMap;
uniform vec2      uRippleDecode;
uniform float     uRippleScale;          // world-space height multiplier
uniform float     uRippleNormalStrength; // how strongly ripple slope tilts the normal
uniform vec2      uRippleDomainMin;      // world XZ of UV (0,0)
uniform vec2      uRippleDomainSize;     // world XZ extent covered by the texture
// ---------------------------------------------------------------------

varying vec3  vWorldPosition;
varying vec3  vWorldNormal;
varying float vWaveHeight;
varying float vJacobian;
varying vec2  vRippleUV;

const float PI      = 3.14159265359;
const float GRAVITY = 9.81;

void main() {
  vec3 restPos  = position;
  vec3 displaced = restPos;

  // Analytic surface tangents dP/dx0 and dP/dz0
  vec3 tangentX = vec3(1.0, 0.0, 0.0);
  vec3 tangentZ = vec3(0.0, 0.0, 1.0);

  for (int i = 0; i < MAX_WAVES; i++) {
    float amplitude = uWaveParams[i].x;
    if (amplitude <= 0.0) continue;

    float wavelength = uWaveParams[i].y;
    float Q          = uWaveParams[i].z;
    float speed      = uWaveParams[i].w;
    vec2  dir        = uWaveDirs[i];

    float k     = (2.0 * PI) / wavelength;
    float omega = speed * sqrt(GRAVITY * k);
    float phase = k * dot(dir, restPos.xz) - omega * uTime;
    float cosP  = cos(phase);
    float sinP  = sin(phase);

    float qa = Q * amplitude;
    displaced.x += qa * dir.x * cosP;
    displaced.y += amplitude * sinP;
    displaced.z += qa * dir.y * cosP;

    float qkaSin = Q * k * amplitude * sinP;
    float kaCos  = k * amplitude * cosP;

    tangentX.x -= dir.x * dir.x * qkaSin;
    tangentX.y += dir.x * kaCos;
    tangentX.z -= dir.x * dir.y * qkaSin;

    tangentZ.x -= dir.x * dir.y * qkaSin;
    tangentZ.y += dir.y * kaCos;
    tangentZ.z -= dir.y * dir.y * qkaSin;
  }

  // Jacobian of the horizontal displacement map (< 1 at crests = crest foam signal)
  vJacobian = tangentX.x * tangentZ.z - tangentX.z * tangentZ.x;

  // Gerstner analytic normal (before ripple blending)
  vec3 gerstnerNormal = normalize(cross(tangentZ, tangentX));

  // ---- Ripple texture sampling ----------------------------------------
  // Map displaced XZ to normalised ripple UV.
  vRippleUV = (displaced.xz - uRippleDomainMin) / uRippleDomainSize;
  float inDomain = step(0.0, vRippleUV.x) * step(vRippleUV.x, 1.0)
                 * step(0.0, vRippleUV.y) * step(vRippleUV.y, 1.0);

  // Decode red channel cleanly across CPU (uint8) and GPU (float/half-float) formats.
  float rEncoded = texture2D(uRippleMap, clamp(vRippleUV, 0.001, 0.999)).r;
  float rippleH  = clamp((rEncoded - uRippleDecode.x) * uRippleDecode.y, -1.0, 1.0);
  rippleH *= uRippleScale * inDomain;

  displaced.y += rippleH;

  // Finite-difference surface gradient of ripple height for normal blending.
  // The texel size in world space is uRippleDomainSize / gridSize; we approximate
  // the gradient from the texture's own bilinear filtering by sampling +-epsilon.
  float eps = 1.5 / max(uRippleDomainSize.x, uRippleDomainSize.y);
  vec2  uvC  = clamp(vRippleUV, 0.001, 0.999);
  float rPX  = clamp((texture2D(uRippleMap, clamp(uvC + vec2(eps, 0.0), 0.0, 1.0)).r - uRippleDecode.x) * uRippleDecode.y, -1.0, 1.0);
  float rNX  = clamp((texture2D(uRippleMap, clamp(uvC - vec2(eps, 0.0), 0.0, 1.0)).r - uRippleDecode.x) * uRippleDecode.y, -1.0, 1.0);
  float rPZ  = clamp((texture2D(uRippleMap, clamp(uvC + vec2(0.0, eps), 0.0, 1.0)).r - uRippleDecode.x) * uRippleDecode.y, -1.0, 1.0);
  float rNZ  = clamp((texture2D(uRippleMap, clamp(uvC - vec2(0.0, eps), 0.0, 1.0)).r - uRippleDecode.x) * uRippleDecode.y, -1.0, 1.0);
  vec2  rGrad = vec2(rPX - rNX, rPZ - rNZ) * uRippleScale * uRippleNormalStrength * inDomain;

  // Blend ripple slope into the Gerstner normal (additive tilt in X and Z, re-normalised).
  vec3 blendedNormal = normalize(vec3(
    gerstnerNormal.x - rGrad.x,
    gerstnerNormal.y,
    gerstnerNormal.z - rGrad.y
  ));
  // -----------------------------------------------------------------------

  vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
  vWorldPosition = worldPosition.xyz;
  vWorldNormal   = normalize(mat3(modelMatrix) * blendedNormal);
  vWaveHeight    = displaced.y;

  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
