import { PhomemoBluetoothPrinter } from "../../src/editor/printing/phomemo_bluetooth_printer";
import type { Picture } from "../../src/editor/printing/picture_to_dots";
import type { PrinterStatus } from "../../src/editor/printing/printer_status";
import {
  PretendPrinter,
  type PretendPrinterOptions,
} from "../pretend_printer";

/** Time that only passes when a test says so. */
class PretendClock {
  private now = 0;
  private readonly timers = new Set<{ at: number; run: () => void }>();

  readonly later = (ms: number, run: () => void) => {
    const timer = { at: this.now + ms, run };
    this.timers.add(timer);
    return () => void this.timers.delete(timer);
  };

  get isEmpty(): boolean {
    return this.timers.size === 0;
  }

  async pass(ms: number): Promise<void> {
    const end = this.now + ms;
    while (true) {
      await settle();
      const [next] = [...this.timers].sort((a, b) => a.at - b.at);
      if (!next || next.at > end) break;
      this.now = next.at;
      this.timers.delete(next);
      next.run();
    }
    this.now = end;
  }
}

/** Lets everything happen that doesn't wait for the clock. */
export async function settle(): Promise<void> {
  for (let turn = 0; turn < 10; turn++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** The real printer class; the guest chose a pretend printer. Pauses take no time. */
export async function choosePretendPrinter(options?: PretendPrinterOptions) {
  const pretend = new PretendPrinter(options);
  /** Every write and every pause of a print, in order. */
  const transcript: string[] = [];
  pretend.onWrite = ({ bytes, withResponse }) =>
    transcript.push(
      `${withResponse ? "write with response" : "write"} ${bytes.toHex()}`,
    );

  const clock = new PretendClock();
  const printer = new PhomemoBluetoothPrinter({
    wait: async (ms) => {
      if (transcript.length > 0) transcript.push(`wait ${ms}`);
    },
    later: clock.later,
  });

  const statuses: PrinterStatus[] = [];
  printer.subscribe((status) => statuses.push(status));

  const choose = (
    bluetooth: { requestDevice: unknown } = pretend.bluetooth,
    showAll = false,
  ) => withBluetooth(bluetooth, () => printer.choose({ showAll }));
  await choose();

  return {
    printer,
    pretend,
    clock,
    transcript,
    statuses,
    choose,
    print: (picture: Picture, whiteRowsAbove = 0) =>
      printer.printPicture(picture, whiteRowsAbove),
  };
}

async function withBluetooth<T>(
  bluetooth: unknown,
  run: () => Promise<T>,
): Promise<T> {
  const before = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    value: { bluetooth },
    configurable: true,
  });
  try {
    return await run();
  } finally {
    if (before) Object.defineProperty(globalThis, "navigator", before);
    else Reflect.deleteProperty(globalThis, "navigator");
  }
}
