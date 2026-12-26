// What the + and - buttons of the settings can reach.

export const ADJUSTMENT_STEPS = [0.2, 0.4, 0.6, 0.8, 1, 1.5, 3, 6, 12];
export const THRESHOLD_STEPS = [
  0.5, 0.45, 0.4, 0.35, 0.3, 0.25, 0.2, 0.15, 0.1,
];

const limitsOf = (steps: number[]) => ({
  min: Math.min(...steps),
  max: Math.max(...steps),
});

export const ADJUSTMENT_LIMITS = limitsOf(ADJUSTMENT_STEPS);
export const THRESHOLD_LIMITS = limitsOf(THRESHOLD_STEPS);
export const PIXEL_SIZE_LIMITS = { min: 1, max: 5 };
