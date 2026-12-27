/** How high the paper may be: the style sheet leaves room for the buttons. */
function getMaxHeight(): number {
  const container = window.document.getElementById("canvasContainer");
  const maxHeight = container
    ? parseFloat(window.getComputedStyle(container).maxHeight)
    : NaN; // as for "none"
  return Number.isFinite(maxHeight)
    ? Math.min(Math.floor(maxHeight), window.innerHeight)
    : window.innerHeight;
}

/** The dots are all equally large if the paper may be this much smaller for it. */
const SMALLEST_SHARE = 0.9;

/** How large a dot is on the screen, in CSS pixels, for paper of this many dots. */
export function getDotSizeOnScreen(width: number, height: number): number {
  const largest = Math.min(
    Math.max(1, window.innerWidth) / width,
    Math.max(1, getMaxHeight()) / height,
  );
  const pixelsPerCssPixel = window.devicePixelRatio || 1;
  const even = Math.floor(largest * pixelsPerCssPixel) / pixelsPerCssPixel;
  return even >= largest * SMALLEST_SHARE ? even : largest;
}
