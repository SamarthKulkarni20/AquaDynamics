precision highp float;

// Ping-pong state layout:
//   .r = current height  h^n
//   .g = previous height h^(n-1)
uniform sampler2D uStateTex;
uniform float uTexelSize; // 1.0 / gridSize
uniform float uGridSize;
uniform float uDamping;
uniform float uPhysical;
uniform float uR2;
uniform float uGammaDt;
uniform float uSpongeCells;
uniform float uSpongeGammaDt;

varying vec2 vUv;

void main() {
  vec2 cell = floor(gl_FragCoord.xy);

  // Dirichlet zero boundary on all four edges (i=0, i=N-1, j=0, j=N-1).
  if (cell.x < 0.5 || cell.x > uGridSize - 1.5 ||
      cell.y < 0.5 || cell.y > uGridSize - 1.5) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec2 centerUv = (cell + 0.5) * uTexelSize;
  vec2 state = texture2D(uStateTex, centerUv).rg;
  float curr = state.r;
  float prev = state.g;

  float left  = texture2D(uStateTex, centerUv + vec2(-uTexelSize, 0.0)).r;
  float right = texture2D(uStateTex, centerUv + vec2( uTexelSize, 0.0)).r;
  float down  = texture2D(uStateTex, centerUv + vec2(0.0, -uTexelSize)).r;
  float up    = texture2D(uStateTex, centerUv + vec2(0.0,  uTexelSize)).r;

  float neighbours = left + right + down + up;
  float nextH;
  if (uPhysical > 0.5) {
    vec2 edge = min(cell, vec2(uGridSize - 1.0) - cell);
    float q = max(0.0, 1.0 - min(edge.x, edge.y) / uSpongeCells);
    float g = uGammaDt + uSpongeGammaDt * q * q;
    nextH = (2.0 * curr - (1.0 - g) * prev + uR2 * (neighbours - 4.0 * curr)) / (1.0 + g);
  } else {
    nextH = (neighbours * 0.5 - prev) * uDamping;
  }

  gl_FragColor = vec4(nextH, curr, 0.0, 1.0);
}
