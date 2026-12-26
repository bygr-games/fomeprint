import type { LayerState } from "fra.ktu.red-component";

export const STICKER_OUTLINE_COLOR = "#ffffff";
export const STICKER_OUTLINE_THICKNESS = 4;

/** Files saved earlier also have stickers of 6. */
const STICKER_OUTLINE_THICKNESSES = [STICKER_OUTLINE_THICKNESS, 6];

/** Older stickers have no `sourceType`: those are known by their outline. */
export function isSticker(layer: LayerState): boolean {
  const { sourceType, shaders } = layer as Record<string, unknown>;
  if (sourceType === "sticker") {
    return true;
  }
  return (
    Array.isArray(shaders) &&
    shaders.some(
      ({ type, thickness, color }: Record<string, unknown>) =>
        String(type ?? "")
          .toLowerCase()
          .includes("outer") &&
        STICKER_OUTLINE_THICKNESSES.includes(Number(thickness)) &&
        String(color ?? "").toLowerCase() === STICKER_OUTLINE_COLOR,
    )
  );
}
