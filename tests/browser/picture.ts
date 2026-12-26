// Reads a picture the way a person would: what is light, what is dark, and where.
// Never exact pixels, because every computer draws them a little differently.

/** The parts a picture is split into, across and down. */
export const PARTS = 40;

type Area = { left: number; top: number; right: number; bottom: number };

/** Places and sizes go from 0 to 1. */
export type Light = { x: number; y: number; width: number; height: number };

const EVERYWHERE: Area = { left: 0, top: 0, right: 1, bottom: 1 };

export class Picture {
  /** Row by row, the lightness of each part, from 0 (black) to 1 (white). */
  constructor(private readonly parts: number[][]) {}

  /** The middle and size of everything light within an area. */
  light({ left, top, right, bottom } = EVERYWHERE): Light {
    const rows: number[] = [];
    const columns: number[] = [];
    this.parts.forEach((row, y) =>
      row.forEach((lightness, x) => {
        const [across, down] = [(x + 0.5) / PARTS, (y + 0.5) / PARTS];
        const isInside =
          across > left && across < right && down > top && down < bottom;
        if (isInside && lightness > 0.7) {
          rows.push(y);
          columns.push(x);
        }
      }),
    );
    if (rows.length === 0) return { x: 0, y: 0, width: 0, height: 0 };

    const [firstColumn, endColumn] = [
      Math.min(...columns),
      Math.max(...columns) + 1,
    ];
    const [firstRow, endRow] = [Math.min(...rows), Math.max(...rows) + 1];
    return {
      x: (firstColumn + endColumn) / 2 / PARTS,
      y: (firstRow + endRow) / 2 / PARTS,
      width: (endColumn - firstColumn) / PARTS,
      height: (endRow - firstRow) / PARTS,
    };
  }

  /** The places that aren't dark, except within this distance of a point. */
  notDarkAwayFrom(x: number, y: number, distance: number): string[] {
    return this.parts.flatMap((row, j) =>
      row.flatMap((lightness, i) => {
        const [across, down] = [(i + 0.5) / PARTS, (j + 0.5) / PARTS];
        const isAway = Math.hypot(across - x, down - y) > distance;
        return isAway && lightness > 0.1 ? [`${across}, ${down}`] : [];
      }),
    );
  }
}
