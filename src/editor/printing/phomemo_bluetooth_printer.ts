// The only file that talks to Bluetooth. A phone is connected to the shared printer as
// shortly as possible: everything is ready before connecting, and whatever happens the
// connection ends with the print.

import { PrinterMessages } from "./bytes_from_printer";
import {
  dotsToPrintJob,
  getPrinterWidthBytes,
  type PrinterCommand,
  type PrintJob,
} from "./dots_to_bytes";
import { pictureToDots, type Picture } from "./picture_to_dots";
import {
  PrinterError,
  type PrinterOutcome,
  type PrinterStatus,
} from "./printer_status";

type StatusListener = (status: PrinterStatus) => void;

const BLE_SERVICE_UUIDS: Array<number | string> = [
  0xff00,
  0xffe0,
  0xae30,
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "0000ff00-0000-1000-8000-00805f9b34fb",
];

const WRITE_CHARACTERISTIC_UUID = 0xff02;
/** An M110 says on the first that it is done, an M220 on the second. */
const NOTIFY_CHARACTERISTIC_UUIDS = [0xff01, 0xff03];

const NAME_PREFIXES = ["M", "D", "P", "Q", "T", "A", "Phomemo"];

const CHUNK_SIZE = 128;
const CHUNK_DELAY_MS = 20;

/** Connecting usually takes a second or two; to a busy printer it takes forever. */
const LONGEST_CONNECT_MS = 8000;
/** For each question to a connected printer, and for each write. */
const LONGEST_ANSWER_MS = 5000;
const RETRY_PAUSE_MS = 1000;
/** Long enough for a few other guests to print. */
const LONGEST_TRYING_MS = 60_000;

/**
 * Browsers let the timers of a hidden page wait for up to a second. With one pause per
 * write, that would hold the printer for minutes; messages aren't slowed down.
 */
async function waitWhileHidden(ms: number): Promise<void> {
  const end = performance.now() + ms;
  const { port1, port2 } = new MessageChannel();
  while (performance.now() < end) {
    await new Promise((resolve) => {
      port1.onmessage = resolve;
      port2.postMessage(null);
    });
  }
  port1.close();
}

/** What the printer needs from the browser; tests pass their own. */
type PrinterSurroundings = {
  /** The pauses that the printer needs between commands. */
  wait: (ms: number) => Promise<void>;
  /** Does something later; gives what cancels it. */
  later: (ms: number, run: () => void) => () => void;
};

const BROWSER: PrinterSurroundings = {
  wait: (ms) =>
    document.hidden && ms <= CHUNK_DELAY_MS
      ? waitWhileHidden(ms)
      : new Promise((resolve) => window.setTimeout(resolve, ms)),
  later: (ms, run) => {
    const timer = window.setTimeout(run, ms);
    return () => window.clearTimeout(timer);
  },
};

type BluetoothOfBrowser = {
  requestDevice: (options: unknown) => Promise<any>;
};

const getBluetooth = (): BluetoothOfBrowser | undefined =>
  (navigator as Navigator & { bluetooth?: BluetoothOfBrowser }).bluetooth;

const isNamed = (error: unknown, name: string): boolean =>
  error instanceof Error && error.name === name;

/** One print, from the first try to connect until the printer is let go. */
class PrintTask {
  /** Rejects as soon as the print has to end. */
  readonly ended: Promise<never>;
  private rejectEnded!: (error: PrinterError) => void;
  hasSent = false;

  constructor() {
    this.ended = new Promise((_, reject) => (this.rejectEnded = reject));
    this.ended.catch(() => {}); // it may end when nothing is waiting
  }

  end(outcome: PrinterOutcome): void {
    this.rejectEnded(new PrinterError(outcome));
  }
}

/** One connection, or a try to get one. */
class Connection {
  readonly device: any;
  characteristic: any = null;
  useWriteWithResponse = false;
  isOpen = false;
  /** Rejects when the connection is lost. */
  readonly lost: Promise<never>;
  lose!: () => void;
  /** Resolves when the printer says that the paper is out, or that it stopped. */
  readonly finished: Promise<"printed" | "stopped">;
  private finish!: (news: "printed" | "stopped") => void;
  isPictureSent = false;

  constructor(device: any) {
    this.device = device;
    this.lost = new Promise((_, reject) => {
      this.lose = () => reject(new Error("The connection was lost."));
    });
    this.lost.catch(() => {});
    this.finished = new Promise((resolve) => (this.finish = resolve));
  }

  hear(news: "printed" | "stopped" | undefined): void {
    // Before that, it can only be about the print of another guest.
    if (news === "stopped" || (news && this.isPictureSent)) {
      this.finish(news);
    }
  }
}

export class PhomemoBluetoothPrinter {
  /** What the guest chose. It stays chosen while the page is open. */
  private device: any = null;
  private task: PrintTask | null = null;
  private connection: Connection | null = null;
  /** On some phones, listening to the printer ends the connection. */
  private isListeningHarmful = false;

  private readonly surroundings: PrinterSurroundings;
  private readonly listeners = new Set<StatusListener>();
  private readonly knownDevices = new WeakSet<object>();
  private status: PrinterStatus = { step: "idle", progress: 0 };

  constructor(surroundings: Partial<PrinterSurroundings> = {}) {
    this.surroundings = { ...BROWSER, ...surroundings };
  }

  subscribe(listener: StatusListener): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getStatus(): PrinterStatus {
    return { ...this.status };
  }

  isBluetoothAvailable(): boolean {
    return typeof getBluetooth()?.requestDevice === "function";
  }

  hasPrinter(): boolean {
    return this.device !== null;
  }

  /** How many dots the chosen printer has side by side. */
  getWidthDots(): number {
    return getPrinterWidthBytes(this.device?.name ?? "") * 8;
  }

  /**
   * Lets the guest choose a printer, without connecting to it. Browsers only allow this
   * right after a press. Gives false if no printer was chosen; the status says why, and
   * a printer that was chosen before stays chosen.
   */
  async choose({ showAll = false } = {}): Promise<boolean> {
    if (this.status.step !== "idle") {
      return false;
    }
    this.setStatus({ step: "choosing", progress: 0, outcome: undefined });
    try {
      const device = await getBluetooth()!.requestDevice({
        ...(showAll
          ? { acceptAllDevices: true }
          : { filters: NAME_PREFIXES.map((namePrefix) => ({ namePrefix })) }),
        optionalServices: BLE_SERVICE_UUIDS,
      });
      this.useDevice(device);
      this.setStatus({ step: "idle", printerName: device.name ?? "Unknown" });
      return true;
    } catch (error) {
      console.warn(`No printer chosen: ${error}`);
      this.setStatus({ step: "idle", outcome: this.whyNotChosen(error) });
      return false;
    }
  }

  /** Browsers use the same kind of error for all of these. */
  private whyNotChosen(error: unknown): PrinterOutcome {
    const message = error instanceof Error ? error.message : "";
    if (/adapter/i.test(message)) return "bluetoothOff";
    if (/denied|permission|policy|disabled/i.test(message)) return "notAllowed";
    return isNamed(error, "NotFoundError") ? "listClosed" : "failed";
  }

  private useDevice(device: any): void {
    this.device = device;
    if (this.knownDevices.has(device)) {
      return;
    }
    this.knownDevices.add(device);
    device.addEventListener("gattserverdisconnected", () => {
      const { connection } = this;
      // It can also be about an earlier connection.
      if (connection?.device === device && connection!.isOpen) {
        connection!.lose();
      }
    });
  }

  /**
   * Prints every pixel as one dot. The printer starts at the label's top edge. As long as
   * nothing was sent it tries again by itself; after that it never does, because it could
   * waste a sticker. Throws a PrinterError if it wasn't printed.
   */
  async printPicture(picture: Picture, whiteRowsAbove: number): Promise<void> {
    if (!this.device || this.status.step !== "idle") {
      throw new Error("The printer is not chosen yet, or already printing.");
    }

    const task = new PrintTask();
    this.task = task;
    this.setStatus({ step: "connecting", progress: 0, outcome: undefined });
    let outcome: PrinterOutcome = "failed";
    try {
      const dots = pictureToDots(picture, {
        printerWidth: this.getWidthDots(),
        whiteRowsAbove,
      });
      const job = dotsToPrintJob(dots, this.device.name ?? "");
      outcome = await this.keepTrying(task, job);
    } catch (error) {
      const problem =
        error instanceof PrinterError
          ? error
          : new PrinterError(task.hasSent ? "connectionLost" : "failed", error);
      outcome = problem.outcome;
      throw problem;
    } finally {
      this.letGo();
      this.task = null;
      if (outcome === "notAPrinter" || outcome === "noAnswer") {
        // The next print shows the list again: it only has printers that answer.
        this.device = null;
        this.setStatus({ printerName: undefined });
      }
      this.setStatus({ step: "idle", outcome });
    }
  }

  /** Stops trying to connect. A print that has started goes on, to not waste a sticker. */
  stopTrying(why: "stoppedByGuest" | "stoppedWhenHidden"): void {
    if (this.task && !this.task.hasSent) {
      this.task.end(why);
    }
  }

  /** Lets go of the printer now, also in the middle of a print: the page is closing. */
  abandon(): void {
    this.task?.end(this.task.hasSent ? "connectionLost" : "stoppedWhenHidden");
    this.letGo();
  }

  private async keepTrying(
    task: PrintTask,
    job: PrintJob,
  ): Promise<PrinterOutcome> {
    let isTimeUp = false;
    const cancel = this.surroundings.later(
      LONGEST_TRYING_MS,
      () => (isTimeUp = true),
    );
    try {
      while (true) {
        try {
          return await this.connectAndPrint(task, job);
        } catch (error) {
          if (task.hasSent || error instanceof PrinterError) {
            throw error;
          }
          console.warn(`Could not connect to the printer: ${error}`);
          if (isTimeUp) {
            throw new PrinterError("noAnswer", error);
          }
        } finally {
          this.letGo();
        }
        this.setStatus({ step: "retrying" });
        await this.pause(RETRY_PAUSE_MS, task);
      }
    } finally {
      cancel();
    }
  }

  private async connectAndPrint(
    task: PrintTask,
    job: PrintJob,
  ): Promise<PrinterOutcome> {
    const connection = new Connection(this.device);
    this.connection = connection;
    const within = <T>(ms: number, work: Promise<T>): Promise<T> =>
      this.within(ms, work, task.ended, connection.lost);
    const answer = <T>(work: Promise<T>) => within(LONGEST_ANSWER_MS, work);
    const wait = (ms: number) =>
      Promise.race([this.surroundings.wait(ms), task.ended, connection.lost]);

    const server = await within(LONGEST_CONNECT_MS, this.openConnection());
    connection.isOpen = true;
    await wait(100);
    const service = await this.findService(server, answer);
    await this.listen(connection, service, answer);

    const send = async (bytes: Uint8Array): Promise<void> => {
      await answer(this.write(connection, bytes));
      task.hasSent = true;
    };
    const sendCommands = async (commands: PrinterCommand[]) => {
      for (const { bytes, waitMs } of commands) {
        await send(bytes);
        await wait(waitMs);
      }
    };

    this.setStatus({ step: "printing", progress: 0 });
    await sendCommands(job.before);
    const { bytes, waitMs } = job.dots;
    for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
      const end = Math.min(offset + CHUNK_SIZE, bytes.length);
      await send(bytes.slice(offset, end));
      await wait(CHUNK_DELAY_MS);
      this.setStatus({ progress: Math.round((end / bytes.length) * 100) });
    }
    connection.isPictureSent = true;
    this.setStatus({ step: "finishing" });
    await wait(waitMs);
    await sendCommands(job.after);

    // A printer that loses its connection too early drops what it hasn't printed yet,
    // and a write that has succeeded may still be on its way.
    const news = await this.waitForPaper(task, connection, job.longestPrintMs);
    if (news === "stopped") {
      throw new PrinterError("stoppedByPrinter");
    }
    return news;
  }

  /** Until the printer says that it is done, or else until it must be. */
  private async waitForPaper(
    task: PrintTask,
    { finished, lost }: Connection,
    longestMs: number,
  ): Promise<"printed" | "stopped" | "sent"> {
    let cancel = () => {};
    const timeIsUp = new Promise<"sent">((resolve) => {
      cancel = this.surroundings.later(longestMs, () => resolve("sent"));
    });
    try {
      return await Promise.race([finished, timeIsUp, task.ended, lost]);
    } finally {
      cancel();
    }
  }

  private openConnection(): Promise<any> {
    const { device } = this;
    const connecting: Promise<any> = device.gatt.connect();
    // Older versions of Chrome can't cancel this: a try that was given up can still
    // succeed later, and would then hold the printer.
    connecting.then(
      () => {
        if (this.connection?.device !== device) {
          device.gatt.disconnect();
        }
      },
      () => {},
    );
    return connecting;
  }

  private async findService(
    server: any,
    answer: <T>(work: Promise<T>) => Promise<T>,
  ): Promise<any> {
    for (const uuid of BLE_SERVICE_UUIDS) {
      try {
        const service = await answer<any>(server.getPrimaryService(uuid));
        const characteristic = await answer<any>(
          service.getCharacteristic(WRITE_CHARACTERISTIC_UUID),
        );
        this.connection!.characteristic = characteristic;
        const { writeWithoutResponse, write } = characteristic.properties ?? {};
        this.connection!.useWriteWithResponse = !writeWithoutResponse && !!write;
        return service;
      } catch (error) {
        if (!isNamed(error, "NotFoundError")) {
          throw error;
        }
      }
    }
    throw new PrinterError("notAPrinter");
  }

  /** So that the printer can say when it is done. Printing works without it too. */
  private async listen(
    connection: Connection,
    service: any,
    answer: <T>(work: Promise<T>) => Promise<T>,
  ): Promise<void> {
    if (this.isListeningHarmful) {
      return;
    }
    for (const uuid of NOTIFY_CHARACTERISTIC_UUIDS) {
      try {
        const characteristic = await answer<any>(
          service.getCharacteristic(uuid),
        );
        const { notify, indicate } = characteristic.properties;
        if (!notify && !indicate) {
          continue;
        }
        const messages = new PrinterMessages();
        characteristic.addEventListener(
          "characteristicvaluechanged",
          ({ target }: { target: { value: DataView } }) => {
            const { buffer, byteOffset, byteLength } = target.value;
            const bytes = new Uint8Array(buffer, byteOffset, byteLength);
            connection.hear(messages.read(bytes));
          },
        );
        await answer(characteristic.startNotifications());
      } catch (error) {
        if (error instanceof PrinterError) {
          throw error;
        }
        if (isNamed(error, "NotFoundError")) {
          continue;
        }
        // In Chrome on some phones this fails, and the connection breaks soon after:
        // https://github.com/transcriptionstream/phomymo/issues/5
        this.isListeningHarmful = true;
        throw error;
      }
    }
  }

  private async write(
    connection: Connection,
    bytes: Uint8Array,
  ): Promise<void> {
    const { characteristic, device } = connection;
    const buffer = new Uint8Array(bytes).buffer;
    if (!connection.useWriteWithResponse) {
      try {
        await characteristic.writeValueWithoutResponse(buffer);
        return;
      } catch (error) {
        if (!device.gatt.connected) {
          throw error;
        }
        connection.useWriteWithResponse = true;
      }
    }
    await characteristic.writeValue(buffer);
  }

  private pause(ms: number, task: PrintTask): Promise<void> {
    let cancel = () => {};
    const over = new Promise<void>((resolve) => {
      cancel = this.surroundings.later(ms, resolve);
    });
    return Promise.race([over, task.ended]).finally(() => cancel());
  }

  private async within<T>(
    ms: number,
    work: Promise<T>,
    ...ends: Promise<never>[]
  ): Promise<T> {
    let cancel = () => {};
    const tooLong = new Promise<never>((_, reject) => {
      cancel = this.surroundings.later(ms, () =>
        reject(new Error("The printer took too long to answer.")),
      );
    });
    try {
      return await Promise.race([work, tooLong, ...ends]);
    } finally {
      cancel();
    }
  }

  /** Ends the connection, and also a try to connect that is still going on. */
  private letGo(): void {
    const device = this.connection?.device;
    this.connection = null; // first: what follows is no lost connection
    try {
      device?.gatt.disconnect();
    } catch (error) {
      console.warn(`Could not disconnect: ${error}`);
    }
  }

  private setStatus(partial: Partial<PrinterStatus>): void {
    this.status = { ...this.status, ...partial };
    for (const listener of this.listeners) {
      listener(this.getStatus());
    }
  }
}

const sharedPrinter = new PhomemoBluetoothPrinter();

export function getPhomemoBluetoothPrinter(): PhomemoBluetoothPrinter {
  return sharedPrinter;
}
