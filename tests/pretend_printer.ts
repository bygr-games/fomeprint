// A pretend printer: the few Web Bluetooth objects the camera uses, without
// Bluetooth. It remembers every write, says when a print is done, and can be busy, not
// answer, or lose the connection halfway. As the real one, it takes the rows it was
// promised before anything else: with fewer it waits, also for the next phone.

const WRITE_CHARACTERISTIC = 0xff02;
const NOTIFY_CHARACTERISTICS = [0xff01, 0xff03];

const PRINTED = [0x1a, 0x0f, 0x0c];
const STOPPED = [0x1a, 0x0b, 0xb8];
const TAKEN = [0x01, 0x01];
const PICTURE_HEADER = "1d763000";
/** The last command of a print: of the M110, and of the others. */
const LAST_COMMANDS = ["1ff005001ff00300", "1b4a20"];

export type PretendPrinterOptions = {
  name?: string;
  /** The one service it offers. */
  service?: number | string;
  hasNotifications?: boolean;
  /** Where it says that a print is done: an M110 on the first, an M220 on the second. */
  saysDoneOn?: 0xff01 | 0xff03;
  /** Listening to it goes wrong, as in Chrome on some phones. */
  failsToNotify?: boolean;
  /** As older versions of Chrome: disconnecting doesn't stop a try to connect. */
  cannotCancelConnecting?: boolean;
  /** What the write characteristic says it can do. */
  properties?: { write: boolean; writeWithoutResponse: boolean };
  /** Refuse every write without response, whatever the properties say. */
  refusesWithoutResponse?: boolean;
  refusesWithResponse?: boolean;
  /**
   * How long one write takes through the air, one after the other. A write without
   * response is over for the phone at once, and lost if the phone lets go before.
   */
  airMs?: number;
  /** How long it takes to take in one piece, and how many can wait for that. */
  takeMs?: number;
  roomForPieces?: number;
  /** Says 01 01 after every so many pieces of a picture; otherwise never. */
  confirmsEvery?: number;
  /** Does something later; tests with a pretend clock pass their own. */
  later?: (ms: number, run: () => void) => () => void;
  /**
   * Lose the connection once this many writes have arrived: right after the last
   * of them, or while the next one is being sent.
   */
  loseConnection?: { afterWrites: number; when: "between" | "during" };
};

export type PretendWrite = { bytes: Uint8Array; withResponse: boolean };

export class PretendPrinter extends EventTarget {
  readonly name: string;
  readonly writes: PretendWrite[] = [];
  onWrite: (write: PretendWrite) => void = () => {};
  /** Set to null to keep the connection from now on. */
  loseConnection: PretendPrinterOptions["loseConnection"] | null;
  /** Another phone is connected to it: it refuses at once, or never answers. */
  isBusy: boolean | "silent" = false;
  /** How many times a phone tried to connect. */
  tries = 0;
  /** Which connection this is, counted. */
  private connection = 0;
  /** How long the paper takes; never, if Infinity. */
  printMs = 0;
  /** The paper is out. */
  isOutOfPaper = false;
  /** How many stickers came out whole. */
  stickers = 0;

  private readonly characteristics = new Map<number, EventTarget>();
  /** Phones that wait for an answer. */
  private waiting: { accept: () => void; refuse: () => void }[] = [];
  private stopPrinting = () => {};
  airMs: number;
  /** Lets the phone refuse this many writes that come now. */
  refusals = 0;
  /** How many bytes of the picture are still to come. */
  missing = 0;
  /** Pieces that came too fast, and were dropped. */
  overflows = 0;
  private taken = 0;
  private inAir: Promise<void> = Promise.resolve();
  private readonly room: Uint8Array[] = [];

  service: number | string;
  private readonly options: PretendPrinterOptions;

  constructor(options: PretendPrinterOptions = {}) {
    super();
    this.options = options;
    this.service = options.service ?? 0xff00;
    this.name = options.name ?? "M110";
    this.loseConnection = options.loseConnection ?? null;
    this.airMs = options.airMs ?? 0;
  }

  readonly gatt = {
    connected: false,
    connect: async () => {
      this.tries++;
      if (this.isBusy === "silent") {
        await new Promise<void>((accept, reject) =>
          this.waiting.push({
            accept,
            refuse: () =>
              reject(new DOMException("Connection cancelled.", "AbortError")),
          }),
        );
      } else if (this.isBusy) {
        throw new DOMException("Connection attempt failed.", "NetworkError");
      }
      this.gatt.connected = true;
      this.connection++;
      return { getPrimaryService: this.getPrimaryService };
    },
    disconnect: () => {
      if (!this.options.cannotCancelConnecting) {
        for (const { refuse } of this.waiting.splice(0)) refuse();
      }
      this.dropConnection();
    },
  };

  switchOffAndOn(): void {
    this.dropConnection();
    this.missing = 0;
  }

  /** The other phone lets go, and phones that still wait are connected. */
  becomeFree(): void {
    this.isBusy = false;
    for (const { accept } of this.waiting.splice(0)) accept();
  }

  /** Sends bytes to the phone. */
  say(characteristic: number, bytes: number[]): void {
    const target = this.characteristics.get(characteristic);
    if (!target) return;
    Object.assign(target, { value: new DataView(new Uint8Array(bytes).buffer) });
    target.dispatchEvent(new Event("characteristicvaluechanged"));
  }

  /** What `navigator.bluetooth` is when the guest picks this printer. */
  readonly bluetooth = { requestDevice: async (_options: unknown) => this };

  get bytes(): number[] {
    return this.writes.flatMap((write) => [...write.bytes]);
  }

  dropConnection(): void {
    if (!this.gatt.connected) return;
    this.gatt.connected = false;
    this.connection++;
    // What isn't printed yet is lost, as was measured on an M220.
    this.stopPrinting();
    this.room.length = 0;
    this.characteristics.clear();
    this.dispatchEvent(new Event("gattserverdisconnected"));
  }

  private readonly getPrimaryService = async (uuid: number | string) => {
    if (uuid !== this.service) {
      throw new DOMException(`No service ${uuid}.`, "NotFoundError");
    }
    return { getCharacteristic: this.getCharacteristic };
  };

  private readonly getCharacteristic = async (uuid: number) => {
    if (uuid === WRITE_CHARACTERISTIC) {
      return {
        properties: this.options.properties ?? {
          write: true,
          writeWithoutResponse: true,
        },
        // As in Chrome on Android: without response if the printer offers both.
        writeValue: (buffer: ArrayBuffer) =>
          this.send(
            buffer,
            this.options.properties?.writeWithoutResponse === false,
          ),
        writeValueWithResponse: (buffer: ArrayBuffer) => this.send(buffer, true),
        writeValueWithoutResponse: (buffer: ArrayBuffer) =>
          this.send(buffer, false),
      };
    }
    if (
      NOTIFY_CHARACTERISTICS.includes(uuid) &&
      this.options.hasNotifications !== false
    ) {
      const characteristic = Object.assign(new EventTarget(), {
        properties: { notify: true, indicate: false },
        startNotifications: async () => {
          if (this.options.failsToNotify) {
            throw new DOMException(
              "GATT operation failed for unknown reason.",
              "NotSupportedError",
            );
          }
          this.characteristics.set(uuid, characteristic);
        },
      });
      return characteristic;
    }
    throw new DOMException(`No characteristic ${uuid}.`, "NotFoundError");
  };

  private readonly later = (ms: number, run: () => void): (() => void) => {
    if (this.options.later) return this.options.later(ms, run);
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  };

  private async send(buffer: ArrayBuffer, withResponse: boolean) {
    const { refusesWithoutResponse, refusesWithResponse } = this.options;
    if (withResponse ? refusesWithResponse : refusesWithoutResponse) {
      throw new DOMException("Not supported.", "NotSupportedError");
    }
    if (this.refusals > 0) {
      this.refusals--;
      throw new DOMException("GATT operation failed.", "NetworkError");
    }
    const { airMs } = this;
    if (airMs === 0) return this.receive(buffer, withResponse);

    const { connection } = this;
    const arriving = this.inAir.then(async () => {
      await new Promise<void>((resolve) => this.later(airMs, resolve));
      if (this.connection === connection) {
        await this.receive(buffer, withResponse);
      }
    });
    this.inAir = arriving.catch(() => {});
    if (withResponse) await arriving;
  }

  private async receive(buffer: ArrayBuffer, withResponse: boolean) {
    const lose = this.loseConnection;
    if (lose?.when === "during" && this.writes.length === lose.afterWrites) {
      this.dropConnection();
    }
    if (!this.gatt.connected) {
      throw new DOMException("GATT Server is disconnected.", "NetworkError");
    }

    const write = { bytes: new Uint8Array(buffer.slice(0)), withResponse };
    this.writes.push(write);
    this.onWrite(write);
    if (this.options.takeMs === undefined) {
      this.take(write.bytes);
    } else if (this.room.length >= (this.options.roomForPieces ?? Infinity)) {
      this.overflows++;
    } else {
      this.room.push(write.bytes);
      if (this.room.length === 1) this.takeNext();
    }

    if (lose?.when === "between" && this.writes.length === lose.afterWrites) {
      this.dropConnection();
    }
  }

  private takeNext(): void {
    const { connection } = this;
    this.later(this.options.takeMs!, () => {
      if (this.connection !== connection) return;
      this.take(this.room.shift()!);
      if (this.room.length > 0) this.takeNext();
    });
  }

  private take(bytes: Uint8Array): void {
    const { confirmsEvery } = this.options;
    if (this.missing > 0) {
      this.missing = Math.max(0, this.missing - bytes.length);
      this.taken++;
      if (confirmsEvery && this.taken % confirmsEvery === 0) {
        this.say(0xff03, TAKEN);
      }
    } else if (bytes.toHex().startsWith(PICTURE_HEADER)) {
      this.taken = 0;
      this.missing = (bytes[4] + 256 * bytes[5]) * (bytes[6] + 256 * bytes[7]);
    } else if (LAST_COMMANDS.includes(bytes.toHex())) {
      this.print();
    }
  }

  private print(): void {
    if (this.printMs === Infinity) return;
    this.stopPrinting = this.later(this.printMs, () => {
      if (!this.isOutOfPaper) this.stickers++;
      this.say(
        this.options.saysDoneOn ?? 0xff01,
        this.isOutOfPaper ? STOPPED : PRINTED,
      );
    });
  }
}
