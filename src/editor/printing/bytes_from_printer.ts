// What the printer says back. A plain class: no screen, Bluetooth or clock.

// Phomemo doesn't publish these. Others read them off an M220 and an M110:
// https://github.com/Niko11111/SpoolmanScale (src/services/phomemo_m_series.h)
// https://github.com/transcriptionstream/phomymo (src/web/ble.js)
const PRINTED = "1a0f0c";
const STOPPED = "1a0bb8";
const MESSAGE_BYTES = 3;

/** Listens to one characteristic. A message can come in pieces. */
export class PrinterMessages {
  private last: number[] = [];

  /** What the printer said with these bytes and the few before them. */
  read(bytes: Uint8Array): "printed" | "stopped" | undefined {
    let news: "printed" | "stopped" | undefined;
    for (const byte of bytes) {
      this.last = [...this.last, byte].slice(-MESSAGE_BYTES);
      const message = this.last
        .map((value) => value.toString(16).padStart(2, "0"))
        .join("");
      if (message === PRINTED) news = "printed";
      if (message === STOPPED) news = "stopped";
    }
    return news;
  }
}
