import type { PretendPrinterOptions } from "../pretend_printer";
import type { Picture } from "../../src/editor/printing/picture_to_dots";
import {
  BLACK,
  TRANSPARENT,
  WHITE,
  checkerboard,
  noise,
  plain,
} from "./known_pictures";

type WholePrintCase = {
  name: string;
  canvas: Picture;
  printer?: PretendPrinterOptions;
  /** SHA-256 of the transcript's lines, joined with newlines. */
  sha256: string;
};

// The hashes come from the code as it was before the conversion was taken out of
// the Bluetooth class (commit 7d3edec). They cover every byte, how the bytes are
// cut into writes, and every pause.
export const WHOLE_PRINT_CASES: WholePrintCase[] = [
  { name: "black", canvas: plain(400, 400, BLACK), sha256: "1a16d10c5bc72b8568098e52941bc59868aab76f44e1793e106e0845df9bd105" },
  { name: "white", canvas: plain(400, 400, WHITE), sha256: "6879ae0140cc454c6861fc0d685ebdf825a405b46b83695baa251bdc179bf467" },
  { name: "transparent", canvas: plain(400, 400, TRANSPARENT), sha256: "6879ae0140cc454c6861fc0d685ebdf825a405b46b83695baa251bdc179bf467" },
  { name: "checkerboard", canvas: checkerboard(384, 384, 5), sha256: "76b10ab0986b12a6b7d1a362f1c901db5ac00e0374f6984317c26b0015b74046" },
  { name: "noise, square", canvas: noise(500, 500), sha256: "ae5ad4e4910b8cb9b73af65400f4cd576c82e51ca850795679cb078f59e5da63" },
  { name: "noise, wide", canvas: noise(701, 333), sha256: "900fd4920f7aa2b662b87e02ebac5bfa3a487fc12b6fe54aa11eb8711b3ef9e9" },
  { name: "noise, tall", canvas: noise(120, 397), sha256: "a48b764e82006fa3e710df21d5fed7f9fd72eaeaaad90b5df95b2c75070ed34a" },
  { name: "one pixel", canvas: plain(1, 1, BLACK), sha256: "1a16d10c5bc72b8568098e52941bc59868aab76f44e1793e106e0845df9bd105" },
  { name: "a thin line", canvas: plain(2000, 1, BLACK), sha256: "8923f6fe7350af8dd27c099b4801f85f0e39290fb82c43ef69706848648ac971" },
  {
    name: "a wide printer",
    canvas: noise(300, 200),
    printer: { name: "M220" },
    sha256: "b6ba0f74c75bcfc7e6e1a823b143450a1544824a9ff02261740514f71627af9b",
  },
  {
    name: "a printer that only writes with response",
    canvas: noise(200, 40),
    printer: { properties: { write: true, writeWithoutResponse: false } },
    sha256: "f362afcce1056029f03f450159cfe4c88bbcedc7d62bd3bf24094ec898915fea",
  },
  {
    name: "a printer that refuses writes without response",
    canvas: noise(200, 40),
    printer: { refusesWithoutResponse: true },
    sha256: "f362afcce1056029f03f450159cfe4c88bbcedc7d62bd3bf24094ec898915fea",
  },
];
