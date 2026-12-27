import type { PretendPrinterOptions } from "../pretend_printer";
import type { Picture } from "../../src/editor/printing/picture_to_dots";
import {
  BLACK,
  TRANSPARENT,
  WHITE,
  checkerboard,
  noise,
  plain,
  scale,
} from "./known_pictures";

type WholePrintCase = {
  name: string;
  picture: Picture;
  printer?: PretendPrinterOptions;
  /** The hash was made when the transcript still said this of each write. */
  hashedAs?: "write with response";
  /** SHA-256 of the transcript's lines, joined with newlines. */
  sha256: string;
};

// The hashes cover every byte, how the bytes are cut into writes, and every pause.
// Those of other printers than the M110 come from the code as it was before the
// conversion was taken out of the Bluetooth class (commit 7d3edec). Those of the M110
// are of the same prints, with its own commands instead of the general ones.
export const WHOLE_PRINT_CASES: WholePrintCase[] = [
  { name: "black", picture: plain(384, 384, BLACK), sha256: "9742f8b86e8cbf265ff367e2c773398fa96a251f778dcf858b9ed7478ea929b0" },
  { name: "white", picture: plain(384, 384, WHITE), sha256: "9b649d4c5b1756779ae7abcb18af7f2d18f573f2850cecf4acb58e7ef12ca4fe" },
  { name: "transparent", picture: plain(384, 384, TRANSPARENT), sha256: "9b649d4c5b1756779ae7abcb18af7f2d18f573f2850cecf4acb58e7ef12ca4fe" },
  { name: "checkerboard", picture: checkerboard(384, 384, 5), sha256: "26b5c17d2e52e842e84fe4b48b29cbe8a0f107dec59025b9a0550e2d8c684207" },
  { name: "noise, square", picture: scale(noise(500, 500), 384, 384), sha256: "b2de76a31c0a41997f0ac4d71986b1da3d86bcdee4797098254feec4df5cc0a5" },
  { name: "noise, wide", picture: scale(noise(701, 333), 384, 182), sha256: "6bc2c855157789902fd51f9aeda51a7f6b17247e0f992ddf18f186031b492963" },
  { name: "noise, tall", picture: scale(noise(120, 397), 384, 1270), sha256: "77ec372d40d7da066d10e0a4e5305de5768c283e548cee0b2bd0bc55a06d82a2" },
  { name: "a thin line", picture: plain(384, 1, BLACK), sha256: "cf9a3d0912955aebc6be00a4beca05ef9121c30c60b97c73ddbf87c8dafb6d43" },
  {
    name: "another narrow printer",
    picture: scale(noise(500, 500), 384, 384),
    printer: { name: "M02" },
    sha256: "ae5ad4e4910b8cb9b73af65400f4cd576c82e51ca850795679cb078f59e5da63",
  },
  {
    name: "a wide printer",
    picture: scale(noise(300, 200), 576, 384),
    printer: { name: "M220" },
    sha256: "b6ba0f74c75bcfc7e6e1a823b143450a1544824a9ff02261740514f71627af9b",
  },
  {
    name: "a printer that only writes with response",
    picture: scale(noise(200, 40), 384, 77),
    printer: { properties: { write: true, writeWithoutResponse: false } },
    hashedAs: "write with response",
    sha256: "db61c16c6ae5159ff526d8494d1e66f201b7ca317601d5268413cb18fb983ab4",
  },
  {
    name: "a printer that refuses writes without response",
    picture: scale(noise(200, 40), 384, 77),
    printer: { refusesWithoutResponse: true },
    hashedAs: "write with response",
    sha256: "db61c16c6ae5159ff526d8494d1e66f201b7ca317601d5268413cb18fb983ab4",
  },
];
