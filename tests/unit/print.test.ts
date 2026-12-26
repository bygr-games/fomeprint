import { describe, expect, test } from "bun:test";
import { PAPER_SIZES } from "../../src/editor/helpers/paper_helper";
import { BLACK, WHITE, noise, picture, plain } from "./known_pictures";
import { connectToPretendPrinter } from "./print_on_pretend_printer";
import { WHOLE_PRINT_CASES } from "./whole_print_cases";

const RASTER_HEADER = [0x1d, 0x76, 0x30, 0x00];

const startsWith = (bytes: Uint8Array, start: number[]) =>
  start.every((byte, i) => bytes[i] === byte);

describe("a whole print", () => {
  test("sends exactly these bytes, with these pauses", async () => {
    // Two lines: the left half black, then the right half black.
    const { print, transcript } = await connectToPretendPrinter();
    await print(
      picture(384, 2, (x, y) => (x < 192 === (y === 0) ? BLACK : WHITE)),
    );
    expect(transcript).toEqual([
      "write 1b40",
      "wait 100",
      "write 1b37077202",
      "wait 30",
      "write 1d7c06",
      "wait 50",
      "write 1d76300030000200",
      "wait 30",
      `write ${"ff".repeat(24)}${"00".repeat(48)}${"ff".repeat(24)}`,
      "wait 20",
      "wait 300",
      "write 1b4a20",
      "wait 500",
    ]);
  });

  for (const { name, canvas, printer, sha256 } of WHOLE_PRINT_CASES) {
    test(`is the same as before the move: ${name}`, async () => {
      const { print, transcript } = await connectToPretendPrinter(printer);
      await print(canvas);
      const hash = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(transcript.join("\n")),
      );
      expect(new Uint8Array(hash).toHex()).toBe(sha256);
    });
  }

  test("counts up to 100% and says it is complete", async () => {
    const { print, statuses, printer } = await connectToPretendPrinter();
    statuses.length = 0;
    await print(plain(384, 8, BLACK)); // three writes of 128 bytes
    expect(statuses.map(({ progress }) => progress)).toEqual([
      0, 33, 67, 100, 100,
    ]);
    expect(printer.getStatus()).toEqual({
      connection: "connected",
      print: "idle",
      deviceName: "M110",
      message: "Print complete.",
      progress: 100,
    });
  });
});

describe("a connection lost halfway", () => {
  for (const when of ["between", "during"] as const) {
    test(`${when} writes: the print stops with an error, and can be done again`, async () => {
      const { print, printer, pretend, transcript, connect } =
        await connectToPretendPrinter({
          loseConnection: { afterWrites: 10, when },
        });
      const canvas = noise(384, 384);

      const error = await print(canvas).then(
        () => null,
        (reason: unknown) => reason,
      );
      expect(error instanceof Error).toBe(true);
      expect(pretend.writes.length).toBe(10);

      const status = printer.getStatus();
      expect(status.connection).toBe("disconnected");
      expect(status.print).toBe("idle");
      expect(status.message).toBe((error as Error).message);
      expect(printer.isConnected()).toBe(false);

      pretend.loseConnection = null;
      pretend.writes.length = 0;
      await connect();
      transcript.length = 0;
      await print(canvas);
      expect(printer.getStatus().message).toBe("Print complete.");
      // 4 commands, 48 x 384 bytes in writes of 128, and the feed.
      expect(pretend.writes.length).toBe(4 + 144 + 1);
      expect(pretend.writes.some(({ withResponse }) => withResponse)).toBe(
        false,
      );
    });
  }

  test("printing without a connection is refused", async () => {
    const { print, pretend } = await connectToPretendPrinter();
    pretend.dropConnection();
    const error = await print(plain(8, 8, BLACK)).catch((e: Error) => e);
    expect((error as Error).message).toBe(
      "Please connect to a Phomemo printer first.",
    );
    expect(pretend.writes.length).toBe(0);
  });
});

// Known bugs. When one is fixed, its test starts to pass and the run says so:
// change `test.failing` to `test`.

describe("the print has the right size for its paper", () => {
  const DOTS_PER_MM = 8;
  const M110_WIDTH_DOTS = 384; // 48 mm; wider paper keeps white edges

  for (const paper of PAPER_SIZES) {
    test.failing(paper.label, async () => {
      const { print, pretend } = await connectToPretendPrinter();
      await print(plain(paper.widthMm * 10, paper.heightMm * 10, BLACK));

      expect(sizeOfBlack(pretend.bytes)).toEqual({
        width: Math.min(paper.widthMm * DOTS_PER_MM, M110_WIDTH_DOTS),
        height: paper.heightMm * DOTS_PER_MM,
      });
    });
  }

  /** How many dots the black part of a print is wide and high. */
  function sizeOfBlack(bytes: number[]): { width: number; height: number } {
    const header = bytes.findIndex((_, i) =>
      RASTER_HEADER.every((byte, j) => bytes[i + j] === byte),
    );
    const [wLow, wHigh, hLow, hHigh] = bytes.slice(header + 4, header + 8);
    const widthBytes = wLow + wHigh * 256;
    const heightLines = hLow + hHigh * 256;

    const columns = new Set<number>();
    const lines = new Set<number>();
    for (let y = 0; y < heightLines; y++) {
      for (let x = 0; x < widthBytes * 8; x++) {
        const byte = bytes[header + 8 + y * widthBytes + (x >> 3)];
        if (byte & (0x80 >> (x & 7))) {
          columns.add(x);
          lines.add(y);
        }
      }
    }
    return { width: columns.size, height: lines.size };
  }
});

describe("the M110 gets its own commands", () => {
  async function printOnM110() {
    const { print, pretend } = await connectToPretendPrinter({ name: "M110" });
    await print(plain(384, 8, BLACK));
    const writes = pretend.writes.map(({ bytes }) => bytes);
    const header = writes.findIndex((bytes) => startsWith(bytes, RASTER_HEADER));
    return { beforePicture: writes.slice(0, header), last: writes.at(-1)! };
  }

  test.failing("speed, before the picture", async () => {
    const { beforePicture } = await printOnM110();
    const speed = beforePicture.filter((b) => startsWith(b, [0x1b, 0x4e, 0x0d]));
    expect(speed.map((bytes) => bytes.length)).toEqual([4]);
  });

  test.failing("density from 1 to 15, before the picture", async () => {
    const { beforePicture } = await printOnM110();
    const density = beforePicture.filter((b) =>
      startsWith(b, [0x1b, 0x4e, 0x04]),
    );
    expect(density.map((bytes) => bytes.length)).toEqual([4]);
    expect(density[0][3]).toBeGreaterThanOrEqual(1);
    expect(density[0][3]).toBeLessThanOrEqual(15);
  });

  test.failing("labels with gaps as media type, before the picture", async () => {
    const { beforePicture } = await printOnM110();
    const media = beforePicture.filter((b) => startsWith(b, [0x1f, 0x11]));
    expect(media.map((bytes) => bytes.toHex())).toEqual(["1f110a"]);
  });

  test.failing("the footer, at the end", async () => {
    const { last } = await printOnM110();
    expect(last.toHex()).toBe("1ff005001ff00300");
  });
});
