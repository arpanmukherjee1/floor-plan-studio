/**
 * The look of the picture, shared by the live view and photo mode: AgX tone mapping, which keeps detail and colour
 * in windows and lampshades, plus some of the contrast and saturation it takes away. Applied to display values.
 */
export const FILM_LOOK = { contrast: 0.55, saturation: 1.35 };

/**
 * Pulls back what is brighter than `from` (1 = a well lit white wall), as photographers do when they blend a
 * darker exposure into the windows. The brightest channel l becomes from + (l - from) / (1 + (l - from) * strength).
 */
export const HIGHLIGHTS = { from: 0.8, strength: 0.45 };
