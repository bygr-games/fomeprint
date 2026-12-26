// A pretend printer: the few Web Bluetooth objects the camera uses, without
// Bluetooth. It remembers every write and can lose the connection halfway.

const WRITE_CHARACTERISTIC = 0xff02;
const NOTIFY_CHARACTERISTIC = 0xff03;

export type PretendPrinterOptions = {
  name?: string;
  /** The one service it offers. */
  service?: number | string;
  hasNotifications?: boolean;
  /** What the write characteristic says it can do. */
  properties?: { write: boolean; writeWithoutResponse: boolean };
  /** Refuse every write without response, whatever the properties say. */
  refusesWithoutResponse?: boolean;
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
  /** Another phone is connected to it. */
  isBusy = false;

  private readonly options: PretendPrinterOptions;

  constructor(options: PretendPrinterOptions = {}) {
    super();
    this.options = options;
    this.name = options.name ?? "M110";
    this.loseConnection = options.loseConnection ?? null;
  }

  readonly gatt = {
    connected: false,
    connect: async () => {
      if (this.isBusy) {
        throw new DOMException("Connection attempt failed.", "NetworkError");
      }
      this.gatt.connected = true;
      return { getPrimaryService: this.getPrimaryService };
    },
    disconnect: () => this.dropConnection(),
  };

  /** What `navigator.bluetooth` is when the guest picks this printer. */
  readonly bluetooth = { requestDevice: async (_options: unknown) => this };

  get bytes(): number[] {
    return this.writes.flatMap((write) => [...write.bytes]);
  }

  dropConnection(): void {
    if (!this.gatt.connected) return;
    this.gatt.connected = false;
    this.dispatchEvent(new Event("gattserverdisconnected"));
  }

  private readonly getPrimaryService = async (uuid: number | string) => {
    if (uuid !== (this.options.service ?? 0xff00)) {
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
        writeValue: (buffer: ArrayBuffer) => this.receive(buffer, true),
        writeValueWithoutResponse: async (buffer: ArrayBuffer) => {
          if (this.options.refusesWithoutResponse) {
            throw new DOMException("Not supported.", "NotSupportedError");
          }
          await this.receive(buffer, false);
        },
      };
    }
    if (
      uuid === NOTIFY_CHARACTERISTIC &&
      this.options.hasNotifications !== false
    ) {
      return {
        startNotifications: async () => {},
        stopNotifications: async () => {},
      };
    }
    throw new DOMException(`No characteristic ${uuid}.`, "NotFoundError");
  };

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

    if (lose?.when === "between" && this.writes.length === lose.afterWrites) {
      this.dropConnection();
    }
  }
}
