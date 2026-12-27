import type { Picture } from "./picture_to_dots";

/** Copies a canvas on a white background, each pixel this many times as large. */
export function copyCanvas(
  source: HTMLCanvasElement,
  times = 1,
): HTMLCanvasElement {
  const copy = document.createElement("canvas");
  copy.width = source.width * times;
  copy.height = source.height * times;

  const context = copy.getContext("2d");
  if (!context) {
    throw new Error("Could not prepare the picture.");
  }
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, copy.width, copy.height);
  context.imageSmoothingEnabled = false;
  context.drawImage(source, 0, 0, copy.width, copy.height);
  return copy;
}

/** Reads a canvas that `copyCanvas` made. */
export function readPixels(canvas: HTMLCanvasElement): Picture {
  const { width, height } = canvas;
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, width, height);
  return { pixels: data, width, height };
}
