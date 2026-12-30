/**
 * How much bigger than a house plot the project is: 1 up to 70 m, 2.5 for a stadium. Stretches the distances at which
 * fields fade into the sky, how far the ground reaches and how far cameras see. One value for the whole page,
 * shared by the shaders as a uniform.
 */
export const siteScale = { value: 1 };

const PLOT = 70; // m

export const scaleFor = (size: number): number => Math.max(1, size / PLOT);
