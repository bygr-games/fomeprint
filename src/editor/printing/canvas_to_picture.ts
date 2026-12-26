import type { Picture } from "./picture_to_dots";

/** Scales a canvas to the given size on a white background, and reads it. */
export function canvasToPicture(
  sourceCanvas: HTMLCanvasElement,
  width: number,
  height: number,
): Picture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not prepare print canvas.");
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(sourceCanvas, 0, 0, width, height);

  return { pixels: ctx.getImageData(0, 0, width, height).data, width, height };
}
