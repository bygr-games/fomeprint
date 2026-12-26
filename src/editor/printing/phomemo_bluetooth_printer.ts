import { canvasToPicture } from "./canvas_to_picture";
import {
  dotsToPrintJob,
  getPrinterWidthBytes,
  type PrinterCommand,
} from "./dots_to_bytes";
import { fitToPrinterWidth, pictureToDots } from "./picture_to_dots";

type ConnectionState = "disconnected" | "connecting" | "connected";

type PrintState = "idle" | "printing";

export type PhomemoPrinterStatus = {
  connection: ConnectionState;
  print: PrintState;
  deviceName: string;
  message: string;
  progress: number;
};

type StatusListener = (status: PhomemoPrinterStatus) => void;

const BLE_SERVICE_UUIDS: Array<number | string> = [
  0xff00,
  0xffe0,
  0xae30,
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "0000ff00-0000-1000-8000-00805f9b34fb",
];

const WRITE_CHARACTERISTIC_UUID = 0xff02;
const NOTIFY_CHARACTERISTIC_UUID = 0xff03;

const CHUNK_SIZE = 128;
const CHUNK_DELAY_MS = 20;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/** What the printer needs from the browser; tests pass their own. */
type PrinterSurroundings = {
  wait: (ms: number) => Promise<void>;
  canvasToPicture: typeof canvasToPicture;
};

export class PhomemoBluetoothPrinter {
  private device: any = null;
  private server: any = null;
  private service: any = null;
  private writeCharacteristic: any = null;
  private notifyCharacteristic: any = null;
  private useWriteWithResponse = false;

  private readonly wait: PrinterSurroundings["wait"];
  private readonly canvasToPicture: PrinterSurroundings["canvasToPicture"];

  private readonly listeners = new Set<StatusListener>();

  private status: PhomemoPrinterStatus = {
    connection: "disconnected",
    print: "idle",
    deviceName: "",
    message: "Disconnected",
    progress: 0,
  };

  private readonly onDisconnected = () => {
    this.server = null;
    this.service = null;
    this.writeCharacteristic = null;
    this.notifyCharacteristic = null;
    this.setStatus({
      connection: "disconnected",
      print: "idle",
      message: "Disconnected",
      progress: 0,
    });
  };

  constructor(surroundings: Partial<PrinterSurroundings> = {}) {
    this.wait = surroundings.wait ?? delay;
    this.canvasToPicture = surroundings.canvasToPicture ?? canvasToPicture;
  }

  subscribe(listener: StatusListener): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getStatus(): PhomemoPrinterStatus {
    return { ...this.status };
  }

  isBluetoothAvailable(): boolean {
    const maybeNavigator = navigator as Navigator & {
      bluetooth?: { requestDevice: (options: unknown) => Promise<any> };
    };
    return typeof maybeNavigator.bluetooth?.requestDevice === "function";
  }

  canPrintInThisContext(): boolean {
    return window.isSecureContext && this.isBluetoothAvailable();
  }

  isConnected(): boolean {
    return (
      this.status.connection === "connected" &&
      !!this.device?.gatt?.connected &&
      this.writeCharacteristic !== null
    );
  }

  async connect(): Promise<void> {
    if (!this.isBluetoothAvailable()) {
      throw new Error("Web Bluetooth is not available in this browser.");
    }

    if (!window.isSecureContext) {
      throw new Error("Bluetooth printing requires HTTPS or localhost.");
    }

    this.setStatus({
      connection: "connecting",
      message: "Connecting...",
      progress: 0,
    });

    const maybeNavigator = navigator as Navigator & {
      bluetooth?: { requestDevice: (options: unknown) => Promise<any> };
    };

    let device: any;
    try {
      device = await maybeNavigator.bluetooth?.requestDevice({
        filters: [
          { namePrefix: "M" },
          { namePrefix: "D" },
          { namePrefix: "P" },
          { namePrefix: "Q" },
          { namePrefix: "T" },
          { namePrefix: "A" },
          { namePrefix: "Phomemo" },
        ],
        optionalServices: BLE_SERVICE_UUIDS,
      });
    } catch (filterError) {
      device = await maybeNavigator.bluetooth?.requestDevice({
        acceptAllDevices: true,
        optionalServices: BLE_SERVICE_UUIDS,
      });
      if (!device) {
        throw filterError;
      }
    }

    if (!device) {
      throw new Error("No Bluetooth device selected.");
    }

    this.device = device;

    if (!(this.device as any)._fomeprintDisconnectBound) {
      this.device.addEventListener(
        "gattserverdisconnected",
        this.onDisconnected,
      );
      (this.device as any)._fomeprintDisconnectBound = true;
    }

    this.server = await this.device.gatt.connect();
    await this.wait(100);

    let resolvedService: any = null;
    let lastServiceError: unknown = null;
    for (const serviceUuid of BLE_SERVICE_UUIDS) {
      try {
        resolvedService = await this.server.getPrimaryService(serviceUuid);
        break;
      } catch (error) {
        lastServiceError = error;
      }
    }

    if (!resolvedService) {
      throw new Error(
        `No compatible Bluetooth service found${lastServiceError instanceof Error ? `: ${lastServiceError.message}` : "."}`,
      );
    }

    this.service = resolvedService;
    this.writeCharacteristic = await this.service.getCharacteristic(
      WRITE_CHARACTERISTIC_UUID,
    );

    const properties = this.writeCharacteristic.properties;
    this.useWriteWithResponse =
      !properties?.writeWithoutResponse && !!properties?.write;

    try {
      this.notifyCharacteristic = await this.service.getCharacteristic(
        NOTIFY_CHARACTERISTIC_UUID,
      );
      await this.notifyCharacteristic.startNotifications();
    } catch {
      this.notifyCharacteristic = null;
    }

    this.setStatus({
      connection: "connected",
      deviceName: this.device?.name ?? "Unknown",
      message: `Connected: ${this.device?.name ?? "Unknown"}`,
      progress: 0,
    });
  }

  async disconnect(): Promise<void> {
    if (this.notifyCharacteristic) {
      try {
        await this.notifyCharacteristic.stopNotifications();
      } catch {
        // Ignore cleanup errors during disconnect.
      }
    }

    if (this.device?.gatt?.connected) {
      this.device.gatt.disconnect();
    }

    this.device = null;
    this.server = null;
    this.service = null;
    this.writeCharacteristic = null;
    this.notifyCharacteristic = null;

    this.setStatus({
      connection: "disconnected",
      print: "idle",
      deviceName: "",
      message: "Disconnected",
      progress: 0,
    });
  }

  async printCanvas(canvas: HTMLCanvasElement): Promise<void> {
    if (!this.isConnected()) {
      throw new Error("Please connect to a Phomemo printer first.");
    }

    const deviceName = this.device?.name ?? "";
    const widthBytes = getPrinterWidthBytes(deviceName);
    const size = fitToPrinterWidth(canvas.width, canvas.height, widthBytes);
    const picture = this.canvasToPicture(canvas, size.width, size.height);
    const job = dotsToPrintJob(pictureToDots(picture), deviceName);

    this.setStatus({
      print: "printing",
      message: "Preparing print job...",
      progress: 0,
    });

    try {
      await this.sendCommands(job.before);
      await this.sendDots(job.dots);
      await this.sendCommands(job.after);

      this.setStatus({
        print: "idle",
        message: "Print complete.",
        progress: 100,
      });
    } catch (error) {
      this.setStatus({
        print: "idle",
        message:
          error instanceof Error ? error.message : "Print failed unexpectedly.",
      });
      throw error;
    }
  }

  private async sendCommands(commands: PrinterCommand[]): Promise<void> {
    for (const { bytes, waitMs } of commands) {
      await this.send(bytes);
      await this.wait(waitMs);
    }
  }

  private async sendDots({ bytes, waitMs }: PrinterCommand): Promise<void> {
    for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
      const chunk = bytes.slice(offset, offset + CHUNK_SIZE);
      await this.send(chunk);
      await this.wait(CHUNK_DELAY_MS);

      const progress = Math.round(
        ((offset + chunk.length) / bytes.length) * 100,
      );
      this.setStatus({
        print: "printing",
        message: `Printing... ${progress}%`,
        progress,
      });
    }
    await this.wait(waitMs);
  }

  private async send(data: Uint8Array): Promise<void> {
    if (!this.isConnected()) {
      throw new Error("Printer is not connected.");
    }

    const buffer = new Uint8Array(data).buffer;

    if (this.useWriteWithResponse) {
      await this.writeCharacteristic.writeValue(buffer);
      return;
    }

    try {
      await this.writeCharacteristic.writeValueWithoutResponse(buffer);
    } catch {
      this.useWriteWithResponse = true;
      await this.writeCharacteristic.writeValue(buffer);
    }
  }

  private setStatus(partial: Partial<PhomemoPrinterStatus>): void {
    this.status = {
      ...this.status,
      ...partial,
    };

    for (const listener of this.listeners) {
      listener(this.getStatus());
    }
  }
}

const sharedPrinter = new PhomemoBluetoothPrinter();

export function getPhomemoBluetoothPrinter(): PhomemoBluetoothPrinter {
  return sharedPrinter;
}
