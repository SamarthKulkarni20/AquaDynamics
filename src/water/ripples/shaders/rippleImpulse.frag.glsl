precision highp float;

#define MAX_IMPULSES 16

uniform sampler2D uStateTex;
uniform float uGridSize;
uniform int   uImpulseCount;
uniform vec4  uImpulses[MAX_IMPULSES]; // (u, v, radiusPx, strength)

varying vec2 vUv;

void main() {
  vec2 cell = floor(gl_FragCoord.xy);

  // Preserve zero Dirichlet boundaries (matching CPURippleSolver interior 1..N-2).
  if (cell.x < 0.5 || cell.x > uGridSize - 1.5 ||
      cell.y < 0.5 || cell.y > uGridSize - 1.5) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec2 centerUv = (cell + 0.5) / uGridSize;
  vec2 state = texture2D(uStateTex, centerUv).rg;

  float delta = 0.0;
  float maxCoord = uGridSize - 1.0;

  for (int k = 0; k < MAX_IMPULSES; k++) {
    if (k < uImpulseCount) {
      vec4 imp = uImpulses[k];
      float radius = imp.z;
      float strength = imp.w;
      vec2 centerCell = imp.xy * maxCoord;
      vec2 d = cell - centerCell;
      float dist2 = dot(d, d);
      float r2 = radius * radius;
      if (dist2 <= 4.0 * r2) {
        delta += strength * exp(-dist2 / (2.0 * r2));
      }
    }
  }

  // Zero initial velocity: perturb both current (.r) and previous (.g) height fields.
  gl_FragColor = vec4(state.r + delta, state.g + delta, 0.0, 1.0);
}
