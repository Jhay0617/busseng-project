// Only 20:9 is measured. Other presets reuse its geometry and need tester screenshots.
export const PRESETS = {
  tall: '20:9 Tall Android / modern iPhone',
  ultra: '21:9 Ultra-tall',
  classic: '16:9 Classic / emulator',
  tablet: '4:3 or 16:10 Tablet',
};
export const detectPreset = (ratio) =>
  ratio < 1.65
    ? 'tablet'
    : ratio < 1.9
    ? 'classic'
    : ratio < 2.3
    ? 'tall'
    : 'ultra';

// Kill digit box as frame fractions, measured from the top-right corner
export function presetBox(preset, vw, vh) {
  const u = preset === 'tablet' ? (vw * 9) / 16 : vh;
  return {
    x: (vw - 0.494 * u) / vw,
    y: (0.025 * u) / vh,
    w: (0.05 * u) / vw,
    h: (0.0348 * u) / vh,
  };
}
// Notches push the HUD left. Rightward stays small: the death count is about 3.4% to the right.
export const SHIFTS = [0, -0.01, 0.01, -0.02, -0.03, -0.04, -0.05, 0.015];
