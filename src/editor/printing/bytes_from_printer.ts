// What the printer says back. A plain class: no screen, Bluetooth or clock.

// Phomemo doesn't publish these. Others read them off an M220 and an M110:
// https://github.com/Niko11111/SpoolmanScale (src/services/phomemo_m_series.h)
// https://github.com/transcriptionstream/phomymo (src/web/ble.js)
const MESSAGES = {
  /** It took a piece of the picture. Whether it says so for each isn't certain. */
  "0101": "taken",
  "1a0f0c": "printed",
  "1a0bb8": "stopped",
} as const;
const LONGEST_MESSAGE = 6; // in hexadecimal digits

export type PrinterNews = (typeof MESSAGES)[keyof typeof MESSAGES];

/** Listens to one characteristic. A message can come in pieces, or with others. */
export class PrinterMessages {
  private last = "";

  /** What the printer said with these bytes and the few before them. */
  read(bytes: Uint8Array): PrinterNews[] {
    const news: PrinterNews[] = [];
    for (const byte of bytes) {
      this.last += byte.toString(16).padStart(2, "0");
      this.last = this.last.slice(-LONGEST_MESSAGE);
      for (const [message, meaning] of Object.entries(MESSAGES)) {
        if (this.last.endsWith(message)) {
          news.push(meaning);
          this.last = "";
          break;
        }
      }
    }
    return news;
  }
}
