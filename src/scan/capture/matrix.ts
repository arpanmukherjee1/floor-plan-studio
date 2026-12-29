/** Column-major 4x4 helpers in the WebXR/WebGL layout, so capture code needs no three.js. */
export type Mat4 = ArrayLike<number>;

export function multiply(a: Mat4, b: Mat4): Float32Array {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}

/** Inverse of a rotation + translation. */
export function invertRigid(m: Mat4): Float32Array {
  const o = new Float32Array(16);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) o[c * 4 + r] = m[r * 4 + c];
    o[12 + r] = -(m[r * 4] * m[12] + m[r * 4 + 1] * m[13] + m[r * 4 + 2] * m[14]);
  }
  o[15] = 1;
  return o;
}

export function perspective(tanX: number, tanY: number, near = 0.05, far = 50): Float32Array {
  const p = new Float32Array(16);
  p[0] = 1 / tanX;
  p[5] = 1 / tanY;
  p[10] = (far + near) / (near - far);
  p[11] = -1;
  p[14] = (2 * far * near) / (near - far);
  return p;
}

/** Camera pose looking from `eye` to `target`, +Y up. */
export function lookAt(eye: readonly number[], target: readonly number[]): Float32Array {
  const z = [eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]];
  const lz = Math.hypot(z[0], z[1], z[2]) || 1;
  z.forEach((v, i) => (z[i] = v / lz));
  const lx = Math.hypot(z[2], z[0]) || 1;
  const x = [z[2] / lx, 0, -z[0] / lx];
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  return Float32Array.from([...x, 0, ...y, 0, ...z, 0, eye[0], eye[1], eye[2], 1]);
}
