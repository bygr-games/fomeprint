// What the guest gets when downloading.

import { expect, type Download, type Page } from "@playwright/test";
import sharp from "sharp";
import { PARTS, Picture } from "./picture";

/** Collects what is downloaded from now on: each time a picture and its scene. */
export function collectDownloads(page: Page) {
  const downloads: Download[] = [];
  page.on("download", (download) => downloads.push(download));
  const named = (end: string) =>
    downloads.find((file) => file.suggestedFilename().endsWith(end))!;
  return {
    all: downloads,
    async pictureAndScene(): Promise<[Download, Download]> {
      await expect.poll(() => downloads.length).toBe(2);
      return [named(".png"), named(".fomeprint.red")];
    },
  };
}

export async function readPicture(download: Download): Promise<Picture> {
  const pixels = await sharp(await download.path())
    .flatten({ background: "white" })
    .greyscale()
    .resize(PARTS, PARTS, { kernel: "linear" })
    .raw()
    .toBuffer();
  return new Picture(
    Array.from({ length: PARTS }, (_, row) =>
      [...pixels.subarray(row * PARTS, (row + 1) * PARTS)].map((p) => p / 255),
    ),
  );
}
