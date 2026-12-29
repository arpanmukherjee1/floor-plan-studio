/** Small operations on indexed triangle meshes. */

/** Taubin smoothing: evens out bumps without shrinking the mesh. In place. */
export function smoothMesh(P: Float32Array, I: Uint32Array, passes: number): void {
  const n = P.length / 3;
  const sum = new Float32Array(n * 3);
  const count = new Uint16Array(n);
  for (let pass = 0; pass < passes * 2; pass++) {
    sum.fill(0);
    count.fill(0);
    const s = pass & 1 ? -0.53 : 0.5;
    for (let i = 0; i < I.length; i += 3)
      for (let e = 0; e < 3; e++) {
        const a = I[i + e];
        const b = I[i + ((e + 1) % 3)];
        for (let c = 0; c < 3; c++) {
          sum[a * 3 + c] += P[b * 3 + c];
          sum[b * 3 + c] += P[a * 3 + c];
        }
        count[a]++;
        count[b]++;
      }
    for (let i = 0; i < n; i++)
      if (count[i]) for (let c = 0; c < 3; c++) P[i * 3 + c] += s * (sum[i * 3 + c] / count[i] - P[i * 3 + c]);
  }
}

/** Area-weighted vertex normals. */
export function vertexNormals(P: Float32Array, I: ArrayLike<number>): Float32Array {
  const N = new Float32Array(P.length);
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
    for (const o of [a, b, c]) {
      N[o] += x;
      N[o + 1] += y;
      N[o + 2] += z;
    }
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    N[i] /= l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
  return N;
}

/** Triangles with an edge longer than `limit`, as found along the ragged border of a scan. */
export function isStretched(P: Float32Array, a: number, b: number, c: number, limit: number): boolean {
  const long = (i: number, j: number) =>
    Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]) > limit;
  return long(a, b) || long(b, c) || long(a, c);
}
