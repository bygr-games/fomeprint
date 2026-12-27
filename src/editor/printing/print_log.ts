// What happened during one print, in a few lines that fit in a photo of a phone. It is
// only shown on the screen. A plain class: no screen, Bluetooth or clock.

const MOST_STEPS = 12;
const MOST_MESSAGES = 8;
const MOST_BYTES = 8;
const LONGEST_END = 120;

/** Answers with the printer's serial number and its Bluetooth address: not shown. */
const PRIVATE_ANSWERS = ["1a 08", "1a 0d"];

type Heard = { times: number; first: number; last: number };

export class PrintLog {
  piecesSent = 0;
  piecesConfirmed = 0;
  /** Writes that the phone refused, and that went again. */
  refusedWrites = 0;
  slowestWriteMs = 0;
  /** How often the next piece had to wait until the printer confirmed more. */
  waits = 0;

  private readonly title: string;
  private readonly pieces: number;
  private readonly now: () => number;
  private readonly start: number;
  private readonly steps: { text: string; seconds: number; times: number }[] = [];
  private readonly heard = new Map<string, Heard>();
  private otherMessages = 0;

  constructor(title: string, pieces: number, now: () => number) {
    this.title = title;
    this.pieces = pieces;
    this.now = now;
    this.start = now();
  }

  /** The same step again only counts. */
  step(text: string): void {
    const last = this.steps.at(-1);
    if (last?.text === text) {
      last.times++;
    } else if (this.steps.length < MOST_STEPS) {
      this.steps.push({ text, seconds: this.time(), times: 1 });
    }
  }

  hear(channel: string, bytes: Uint8Array): void {
    const all = [...bytes].map((byte) => byte.toString(16).padStart(2, "0"));
    let text = all.slice(0, MOST_BYTES).join(" ");
    const secret = PRIVATE_ANSWERS.find((start) => text.startsWith(start));
    if (secret || all.length > MOST_BYTES) {
      text = `${secret ?? text} ...`;
    }
    const message = `${channel}: ${text}`;
    const seconds = this.time();
    const known = this.heard.get(message);
    if (known) {
      known.times++;
      known.last = seconds;
    } else if (this.heard.size < MOST_MESSAGES) {
      this.heard.set(message, { times: 1, first: seconds, last: seconds });
    } else {
      this.otherMessages++;
    }
  }

  /** The whole log. */
  end(how: string): string {
    const heard = [...this.heard].map(([message, { times, first, last }]) =>
      times === 1
        ? `${message} at ${first} s`
        : `${message} (${times} times, ${first} to ${last} s)`,
    );
    if (this.otherMessages > 0) {
      heard.push(`and ${this.otherMessages} others`);
    }
    return [
      this.title,
      ...this.steps.map(
        ({ text, seconds, times }) =>
          `${seconds} s ${text}${times > 1 ? ` (${times} times)` : ""}`,
      ),
      `${this.time()} s end: ${how.slice(0, LONGEST_END)}`,
      `Pieces: ${this.piecesSent} of ${this.pieces} sent, ${this.piecesConfirmed} confirmed`,
      `Slowest write ${Math.round(this.slowestWriteMs)} ms, ${this.refusedWrites} refused, ${this.waits} waits`,
      ...(heard.length > 0 ? heard : ["The printer said nothing"]),
    ].join("\n");
  }

  private time(): number {
    return Math.round((this.now() - this.start) / 100) / 10;
  }
}
