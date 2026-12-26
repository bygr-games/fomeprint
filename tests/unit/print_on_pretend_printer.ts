import {
  PhomemoBluetoothPrinter,
  type PhomemoPrinterStatus,
} from "../../src/editor/printing/phomemo_bluetooth_printer";
import type { Picture } from "../../src/editor/printing/picture_to_dots";
import {
  PretendPrinter,
  type PretendPrinterOptions,
} from "../pretend_printer";
import { scale } from "./known_pictures";

/** The real printer class, connected to a pretend printer. Waiting takes no time. */
export async function connectToPretendPrinter(options?: PretendPrinterOptions) {
  const pretend = new PretendPrinter(options);
  /** Every write and every pause, in order. */
  const transcript: string[] = [];
  pretend.onWrite = ({ bytes, withResponse }) =>
    transcript.push(
      `${withResponse ? "write with response" : "write"} ${bytes.toHex()}`,
    );

  const printer = new PhomemoBluetoothPrinter({
    wait: async (ms) => {
      transcript.push(`wait ${ms}`);
    },
    canvasToPicture: (canvas, width, height) =>
      scale(canvas as unknown as Picture, width, height),
  });

  const statuses: PhomemoPrinterStatus[] = [];
  printer.subscribe((status) => statuses.push(status));

  const connect = () => withBluetooth(pretend, () => printer.connect());
  await connect();
  transcript.length = 0;

  return {
    printer,
    pretend,
    transcript,
    statuses,
    connect,
    /** Prints the picture as if it were the canvas on the screen. */
    print: (canvas: Picture) =>
      printer.printCanvas(canvas as unknown as HTMLCanvasElement),
  };
}

async function withBluetooth(
  pretend: PretendPrinter,
  run: () => Promise<void>,
): Promise<void> {
  const before = {
    window: Object.getOwnPropertyDescriptor(globalThis, "window"),
    navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"),
  };
  const set = (name: string, value: unknown) =>
    Object.defineProperty(globalThis, name, { value, configurable: true });

  set("window", { isSecureContext: true });
  set("navigator", { bluetooth: pretend.bluetooth });
  try {
    await run();
  } finally {
    for (const [name, descriptor] of Object.entries(before)) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
}
