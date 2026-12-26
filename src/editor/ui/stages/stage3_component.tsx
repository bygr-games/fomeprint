import jsx from "../jsx";
import { DataStore, KTUComponent } from "fra.ktu.red-component";
import {
  getPhomemoBluetoothPrinter,
  type PhomemoPrinterStatus,
} from "../../printing/phomemo_bluetooth_printer";
import { isM110 } from "../../printing/dots_to_bytes";
import { executeCommand } from "../../../ktu/helpers/commands_manager";
import { IconBack, IconDownload, IconPrint } from "../../helpers/icons";
import { SetFomeprintStageCommand } from "../../commands/fomeprint/set_fomeprint_stage_command";
import { FireErrorMessageCommand } from "../../commands/fomeprint/fire_error_message_command";
import { DeleteLayerCommand } from "../../commands/layers/delete_layer_command";
import { tellGuest } from "../../helpers/guest_message";
import { isSticker } from "../../helpers/sticker_helper";
import {
  drawNow,
  getLayersWithoutPicture,
  waitForPictures,
} from "../../managers/picture_loader";

class Stage3 extends KTUComponent {
  private readonly printer = getPhomemoBluetoothPrinter();
  private printerStatus: PhomemoPrinterStatus;
  private isDownloadWaiting = false;

  constructor(props: { binding?: string }) {
    const baseBinding = props.binding ?? "fomeprint.stage";
    super({
      binding: `${baseBinding},fomeprint.paperSize,fomeprint.paperAspectRatio,fomeprint.printMessage`,
    });
    this.printerStatus = this.printer.getStatus();
    this.printer.subscribe((status) => {
      const { connection, print } = this.printerStatus;
      const isNews = status.connection !== connection || status.print !== print;
      this.printerStatus = status;
      if (isNews && this.currentStage() === 3) {
        tellGuest(""); // it would hide the news
      }
      this.reRender();
    });
  }

  defaultBinding(): Record<string, any> {
    return {
      "fomeprint.stage": 1,
      "fomeprint.paperSize": "50x50",
      "fomeprint.paperAspectRatio": 1,
    };
  }

  private currentStage(): number {
    const stage = Number(this.bindingData["fomeprint.stage"]);
    if (stage === 1 || stage === 2 || stage === 3) {
      return stage;
    }
    return 1;
  }

  render(): Element {
    if (this.currentStage() !== 3) {
      return <div></div>;
    }

    const supportsBluetooth = this.printer.isBluetoothAvailable();
    const secureContext = window.isSecureContext;
    const canConnect = this.printerStatus.connection !== "connecting";
    const isConnected = this.printerStatus.connection === "connected";

    const statusKind = this.getStatusKind();

    return (
      <div class="panel-container left-ui stage-panel">
        <div class="stage-actions">
          <button
            type="button"
            class="ui-square-action-button"
            aria-label="Back"
            onclick={() => this.goBack()}
          >
            {IconBack()}
          </button>
          <button
            type="button"
            class="ui-square-action-button"
            aria-label="Download"
            onclick={() => void this.handleDownloadButton()}
          >
            {IconDownload()}
          </button>
          <button
            type="button"
            class="ui-square-action-button"
            aria-label="Print"
            onclick={() => void this.handleConnectButton()}
            disabled={
              isConnected || !supportsBluetooth || !secureContext || !canConnect
            }
          >
            {IconPrint()}
          </button>
        </div>
        <div class="stage3-messages">
          <div class="stage3-status">
            <span
              class={`stage3-status-dot stage3-status-${statusKind}`}
              aria-hidden="true"
            ></span>
            <span class="stage3-status-text" role="status">
              {this.statusText()}
            </span>
          </div>
          {!secureContext && (
            <div class="stage3-warning">
              Printing requires HTTPS or localhost.
            </div>
          )}
          {secureContext && !supportsBluetooth && (
            <div class="stage3-warning">
              Web Bluetooth is not supported in this browser.
            </div>
          )}
        </div>
      </div>
    );
  }

  private goBack() {
    executeCommand(new SetFomeprintStageCommand(2));
  }

  private statusText(): string {
    const message = this.bindingData["fomeprint.printMessage"];
    if (message) {
      return message;
    }

    const name = this.printerStatus.deviceName;
    if (this.printerStatus.connection === "connected" && name) {
      if (this.printerStatus.print === "printing") {
        return `Printing ${Math.max(0, this.printerStatus.progress)}%`;
      }
      return "Connected";
    }

    if (this.printerStatus.message) {
      return this.printerStatus.message;
    }

    return "Disconnected";
  }

  private getStatusKind(): "ok" | "warn" | "busy" {
    if (this.bindingData["fomeprint.printMessage"]) {
      return "warn";
    }
    if (this.printerStatus.print === "printing") {
      return "busy";
    }
    if (this.printerStatus.connection === "connected") {
      return "ok";
    }
    if (this.printerStatus.connection === "connecting") {
      return "busy";
    }
    return "warn";
  }

  private say(message: string): void {
    this.printerStatus = { ...this.printerStatus, message };
    this.reRender();
  }

  /** Waits until all pictures are there. Gives a message if they won't be. */
  private async findProblemWithPictures(): Promise<string | undefined> {
    if (getLayersWithoutPicture().length === 0) {
      return undefined;
    }

    const layers = await waitForPictures();
    if (this.currentStage() !== 3) {
      return "Stopped, because you went back.";
    }
    if (layers.length === 0) {
      return undefined;
    }

    const stickers = layers.filter(isSticker);
    if (stickers.length < layers.length) {
      return "The photo could not be loaded.";
    }
    // It can't be seen, so the guest couldn't delete it.
    for (const { id } of stickers) {
      executeCommand(new DeleteLayerCommand(id));
    }
    executeCommand(new SetFomeprintStageCommand(3)); // with nothing selected
    return "A sticker could not be loaded, and was removed.";
  }

  private async handleConnectButton(): Promise<void> {
    tellGuest("");
    try {
      // Connecting goes first: browsers only allow it right after a press.
      const findingProblem = this.findProblemWithPictures();
      if (this.printerStatus.connection !== "connected") {
        await this.printer.connect();
        this.logPrinterName();
      }
      const problem = await findingProblem;
      if (problem) {
        await this.printer.disconnect();
        this.say(problem);
        return;
      }
      this.handlePrintButton();
    } catch (error) {
      const message = "Connection Error";
      executeCommand(
        new FireErrorMessageCommand(
          error instanceof Error ? error.message : message,
        ),
      );
      console.error("Phomemo connect error:", error);
      this.printerStatus = {
        ...this.printerStatus,
        connection: "disconnected",
        message,
      };
      this.reRender();
    }
  }

  /** So that guests can read out what their printer calls itself. */
  private logPrinterName(): void {
    const { deviceName } = this.printer.getStatus();
    const commands = isM110(deviceName) ? "M110" : "general";
    executeCommand(
      new FireErrorMessageCommand(`Printer: ${deviceName} (${commands} commands)`),
    );
  }

  private async handlePrintButton(): Promise<void> {
    if (this.printerStatus.connection !== "connected") {
      return;
    }

    const canvas = document.querySelector(
      "#canvasContainer canvas",
    ) as HTMLCanvasElement | null;

    if (!canvas) {
      this.printerStatus = {
        ...this.printerStatus,
        message: "Could not find preview canvas to print.",
      };
      this.reRender();
      return;
    }

    try {
      drawNow();
      await this.printer.printCanvas(canvas);
      void this.disconnectAfterPrintSettles();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Print failed unexpectedly.";
      console.error("Phomemo print error:", error);
      this.printerStatus = {
        ...this.printerStatus,
        message,
      };
      this.reRender();
    }
  }

  private async disconnectAfterPrintSettles(): Promise<void> {
    // Some printers keep physically feeding paper shortly after data transfer.
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 10000);
    });

    const status = this.printer.getStatus();
    const printCompleted =
      status.print === "idle" && status.message === "Print complete.";
    if (!printCompleted || status.connection !== "connected") {
      return;
    }

    try {
      await this.printer.disconnect();
    } catch (error) {
      console.error("Phomemo auto-disconnect error:", error);
    }
  }

  private async handleDownloadButton(): Promise<void> {
    if (this.isDownloadWaiting) {
      return;
    }
    tellGuest("");
    if (getLayersWithoutPicture().length > 0) {
      this.isDownloadWaiting = true;
      this.say("Loading the picture...");
      const problem = await this.findProblemWithPictures();
      this.isDownloadWaiting = false;
      this.say(problem ?? this.printer.getStatus().message);
      if (problem) {
        return;
      }
    }
    this.download();
  }

  private download(): void {
    const canvas = document.querySelector(
      "#canvasContainer canvas",
    ) as HTMLCanvasElement | null;

    if (!canvas) {
      this.printerStatus = {
        ...this.printerStatus,
        message: "Could not find preview canvas to download.",
      };
      this.reRender();
      return;
    }

    const fileNameBase = this.buildDownloadFileNameBase();
    this.downloadEditorSceneState(fileNameBase);

    drawNow();
    canvas.toBlob((blob) => {
      if (blob) {
        this.downloadBlob(blob, `${fileNameBase}.png`);
        return;
      }

      this.downloadDataUrl(
        canvas.toDataURL("image/png"),
        `${fileNameBase}.png`,
      );
    }, "image/png");
  }

  private downloadEditorSceneState(fileNameBase: string): void {
    const editorSceneState = DataStore.getInstance().getStore("editorScene");
    if (!editorSceneState || typeof editorSceneState !== "object") {
      this.printerStatus = {
        ...this.printerStatus,
        message: "Could not find editor scene state to download.",
      };
      this.reRender();
      return;
    }

    const serializedState = JSON.stringify(editorSceneState, null, 2);
    const stateBlob = new Blob([serializedState], {
      type: "application/json;charset=utf-8",
    });
    this.downloadBlob(stateBlob, `${fileNameBase}.fomeprint.red`);
  }

  private downloadBlob(blob: Blob, fileName: string): void {
    const objectUrl = URL.createObjectURL(blob);
    this.downloadDataUrl(objectUrl, fileName);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  }

  private downloadDataUrl(dataUrl: string, fileName: string): void {
    const anchor = document.createElement("a");
    anchor.href = dataUrl;
    anchor.download = fileName;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  private buildDownloadFileNameBase(): string {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, "0");
    const timestamp = [
      `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`,
      `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`,
    ].join("-");

    return `fomeprint-${timestamp}`;
  }
}

export function Stage3Component(props: { binding?: string }): Element {
  return new Stage3(props);
}

customElements.define("stage-3-component", Stage3);
