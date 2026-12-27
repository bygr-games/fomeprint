// What the printer is doing, and how to say that to a guest. It doesn't matter here
// what does the sending: a browser or an app.

export type PrinterStep =
  | "idle"
  | "choosing"
  | "connecting"
  /** It didn't work at once; trying again. */
  | "retrying"
  | "printing"
  /** Everything is sent, but the paper is still moving. */
  | "finishing";

export type PrinterOutcome =
  | "printed"
  /** Everything was sent, but the printer didn't say that it is done. */
  | "sent"
  | "listClosed"
  | "bluetoothOff"
  | "notAllowed"
  | "notAPrinter"
  | "noAnswer"
  | "stoppedByGuest"
  | "stoppedWhenHidden"
  | "stoppedByPrinter"
  | "connectionLost"
  /** The connection was lost, or the page closed, in the middle of the picture. */
  | "cutOff"
  | "failed";

export type PrinterStatus = {
  step: PrinterStep;
  /** How much of the picture is sent, from 0 to 100. */
  progress: number;
  /** How the last print ended. */
  outcome?: PrinterOutcome;
  /** The printer that the guest chose, for the next print too. */
  printerName?: string;
};

/** Why nothing was printed, or not everything. */
export class PrinterError extends Error {
  readonly outcome: PrinterOutcome;

  constructor(outcome: PrinterOutcome, cause?: unknown) {
    super(cause instanceof Error ? `${outcome}: ${cause.message}` : outcome);
    this.name = "PrinterError";
    this.outcome = outcome;
  }
}

type Words = { text: string; kind: "ok" | "busy" | "warn" };

// Short enough for three lines on a small phone. The app can't see why a printer
// doesn't answer, so it says "may".
const OUTCOMES: Record<PrinterOutcome, Words> = {
  printed: { text: "Printed. Take your sticker!", kind: "ok" },
  sent: {
    text: "Sent, but the printer didn't say it's done. Check your sticker.",
    kind: "busy",
  },
  listClosed: {
    text: "No printer chosen. If yours isn't listed, it may be busy.",
    kind: "busy",
  },
  bluetoothOff: { text: "Turn on Bluetooth, then print again.", kind: "warn" },
  notAllowed: {
    text: "Allow Bluetooth for this browser, then print again.",
    kind: "warn",
  },
  notAPrinter: {
    text: "This app can't print on that. Press print to choose another.",
    kind: "warn",
  },
  noAnswer: {
    text: "No answer. The printer may be busy, off or too far away. Try again.",
    kind: "warn",
  },
  stoppedByGuest: { text: "Stopped. Nothing was printed.", kind: "busy" },
  stoppedWhenHidden: {
    text: "Stopped, because you left the app. Print again?",
    kind: "busy",
  },
  stoppedByPrinter: {
    text: "The printer stopped. Check the paper, or switch it off and on.",
    kind: "warn",
  },
  connectionLost: {
    text: "Lost the printer. Check your sticker, then print again.",
    kind: "warn",
  },
  // No command is known that makes a printer forget half a picture.
  cutOff: {
    text: "Lost the printer. If it waits for data, switch it off and on.",
    kind: "warn",
  },
  failed: { text: "Something went wrong. Try to print again.", kind: "warn" },
};

export function describePrinter({
  step,
  progress,
  outcome,
}: PrinterStatus): Words {
  switch (step) {
    case "choosing":
      return { text: "Choose the printer.", kind: "busy" };
    case "connecting":
      return { text: "Connecting to the printer...", kind: "busy" };
    case "retrying":
      return { text: "The printer may be busy. Trying again...", kind: "busy" };
    case "printing":
      return { text: `Printing ${progress}%`, kind: "busy" };
    case "finishing":
      return { text: "Almost done...", kind: "busy" };
    case "idle":
      return outcome
        ? OUTCOMES[outcome]
        : { text: "Ready to print.", kind: "ok" };
  }
}
