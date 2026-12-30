/** Turns a picture into an even grey one with its weave: `mean` on average, deviations times `contrast`. Changes `d` (RGBA). */
export function greyDetail(d: Uint8ClampedArray, mean: number, contrast: number): void {
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    sum += d[i];
  }
  const own = sum / (d.length / 4) || 1;
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = mean * (1 + (d[i] / own - 1) * contrast); // clamped by the array
}
