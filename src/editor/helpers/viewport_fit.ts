export type ViewportFittedSize = {
  width: number;
  height: number;
};

/** How high the picture may be: the style sheet leaves room for the buttons. */
function getMaxHeight(): number {
  const container = window.document.getElementById("canvasContainer");
  const maxHeight = container
    ? parseFloat(window.getComputedStyle(container).maxHeight)
    : NaN; // as for "none"
  return Number.isFinite(maxHeight)
    ? Math.min(Math.floor(maxHeight), window.innerHeight)
    : window.innerHeight;
}

export function getViewportFittedSize(aspectRatio: number): ViewportFittedSize {
  const safeAspectRatio =
    Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 1;

  const viewportWidth = Math.max(1, window.innerWidth);
  const maxHeight = Math.max(1, getMaxHeight());

  let width = viewportWidth;
  let height = Math.round(width / safeAspectRatio);

  if (height > maxHeight) {
    height = maxHeight;
    width = Math.round(height * safeAspectRatio);
  }

  return {
    width: Math.max(1, width),
    height: Math.max(1, height),
  };
}
