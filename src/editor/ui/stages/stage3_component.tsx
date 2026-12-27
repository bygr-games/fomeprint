import jsx from "../jsx";
import { DataStore, EventDispatcher, KTUComponent } from "fra.ktu.red-component";
import { getPhomemoBluetoothPrinter } from "../../printing/phomemo_bluetooth_printer";
import {
  describePrinter,
  PrinterError,
  type PrinterStatus,
} from "../../printing/printer_status";
import { isM110 } from "../../printing/dots_to_bytes";
import { copyCanvas, readPixels } from "../../printing/copy_canvas";
import { layOutPaper } from "../../printing/paper_layout";
import { getChosenPaper } from "../../helpers/paper_choice";
import { drawPicture } from "../../managers/picture_drawer";
import { executeCommand } from "../../../ktu/helpers/commands_manager";
import { IconBack, IconDownload, IconPrint } from "../../helpers/icons";
import { SetFomeprintStageCommand } from "../../commands/fomeprint/set_fomeprint_stage_command";
import { FireErrorMessageCommand } from "../../commands/fomeprint/fire_error_message_command";
import { DeleteLayerCommand } from "../../commands/layers/delete_layer_command";
import { tellGuest } from "../../helpers/guest_message";
import { isSticker } from "../../helpers/sticker_helper";
import {
  getLayersWithoutPicture,
  waitForPictures,
} from "../../managers/picture_loader";

/** A downloaded picture is at least this many pixels wide. */
const DOWNLOAD_WIDTH = 1000;

class Stage3 extends KTUComponent {
  private readonly printer = getPhomemoBluetoothPrinter();
  private printerStatus: PrinterStatus;
  private isDownloadWaiting = false;
  /** From the press until the printer is let go. */
  private isPrintWaiting = false;
  /** What there is to say that isn't about the printer. It stays if the guest goes back. */
  private note = "";

  constructor(props: { binding?: string }) {
    const baseBinding = props.binding ?? "fomeprint.stage";
    super({
      binding: `${baseBinding},fomeprint.printMessage`,
    });
    this.printerStatus = this.printer.getStatus();
    this.printer.subscribe((status) => {
      const isNews = status.step !== this.printerStatus.step;
      this.printerStatus = status;
      if (isNews) {
        this.clearMessages(); // they would hide the news
      }
      this.reRender();
    });
    this.letGoWhenGuestLeaves();
  }

  /**
   * A print that has started goes on when the guest goes back or looks at something
   * else: it lets go of the printer by itself, and stopping it would waste a sticker.
   * Only when the page closes, it can't go on. A page that the phone puts to sleep stays
   * connected and goes on later: the printer would keep waiting for the rest.
   */
  private letGoWhenGuestLeaves(): void {
    EventDispatcher.getInstance().addEventListener(
      "fomeprint.stage",
      "update",
      () => {
        if (DataStore.getInstance().getStore("fomeprint.stage") !== 3) {
          this.printer.stopTrying("stoppedByGuest");
        }
      },
    );
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.printer.stopTrying("stoppedWhenHidden");
      }
    });
    window.addEventListener("pagehide", () => this.printer.abandon());
  }

  defaultBinding(): Record<string, any> {
    return {
      "fomeprint.stage": 1,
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
    const canPrint = supportsBluetooth && secureContext;
    const { text, kind } = this.describe(canPrint);

    return (
      <div class="panel-container left-ui stage-panel">
        <div class="stage-actions stage3-actions">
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
          {canPrint && this.renderExtraButton()}
          <button
            type="button"
            class="ui-square-action-button"
            aria-label="Print"
            onclick={() => void this.handlePrintButton()}
            disabled={
              !canPrint ||
              this.isPrintWaiting ||
              this.printerStatus.step !== "idle"
            }
          >
            {IconPrint()}
          </button>
        </div>
        <div class="stage3-messages">
          <div class="stage3-status">
            <span
              class={`stage3-status-dot stage3-status-${kind}`}
              aria-hidden="true"
            ></span>
            <span class="stage3-status-text" role="status">
              {text}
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

  private describe(canPrint: boolean): {
    text: string;
    kind: "ok" | "busy" | "warn";
  } {
    const message = this.bindingData["fomeprint.printMessage"] || this.note;
    if (message) {
      return { text: message, kind: "warn" };
    }
    if (!canPrint) {
      return { text: "Printing doesn't work here.", kind: "warn" };
    }
    return describePrinter(this.printerStatus);
  }

  /** What else the guest can do now. */
  private renderExtraButton(): Element | string {
    const { step, outcome } = this.printerStatus;
    const button = (name: string, press: () => void) => (
      <button type="button" class="stage3-extra-button" onclick={press}>
        {name}
      </button>
    );
    if (step === "connecting" || step === "retrying") {
      return button("Stop", () => this.printer.stopTrying("stoppedByGuest"));
    }
    if (step !== "idle" || this.isPrintWaiting) {
      return "";
    }
    if (outcome === "listClosed") {
      return button("Show all", () => void this.chooseAndPrint(true));
    }
    if (this.printer.hasPrinter()) {
      return button("Other printer", () => void this.chooseAndPrint());
    }
    return "";
  }

  private say(note: string): void {
    this.note = note;
    this.reRender();
  }

  private clearMessages(): void {
    this.note = "";
    if (this.currentStage() === 3) {
      tellGuest("");
    }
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

  private async handlePrintButton(): Promise<void> {
    await this.chooseAndPrint(false, this.printer.hasPrinter());
  }

  /** Lets the guest choose a printer, unless there is one already, and prints. */
  private async chooseAndPrint(
    showAll = false,
    isChosen = false,
  ): Promise<void> {
    if (this.isPrintWaiting) {
      return; // pressed twice
    }
    this.isPrintWaiting = true;
    this.clearMessages();
    try {
      // Choosing goes first: browsers only allow it right after a press. It doesn't
      // connect yet, so that nobody has to wait while this phone gets ready.
      const findingProblem = this.findProblemWithPictures();
      if (!isChosen) {
        if (!(await this.printer.choose({ showAll }))) {
          return;
        }
        this.logPrinterName();
      }
      if (getLayersWithoutPicture().length > 0) {
        this.say("Loading the picture...");
      }
      const problem = await findingProblem;
      if (problem) {
        this.say(problem);
        return;
      }
      if (this.currentStage() !== 3) {
        return;
      }
      const layout = layOutPaper(getChosenPaper(), this.printer.getWidthDots());
      const picture = drawPicture(layout, (canvas) =>
        readPixels(copyCanvas(canvas)),
      );
      try {
        await this.printer.printPicture(picture, layout.top);
      } finally {
        executeCommand(new FireErrorMessageCommand(this.printer.getLog()));
      }
    } catch (error) {
      console.error("Print error:", error);
      // The status has the words for those of the printer.
      if (!(error instanceof PrinterError)) {
        this.say("Something went wrong. Try to print again.");
      }
    } finally {
      this.isPrintWaiting = false;
      this.reRender();
    }
  }

  /** So that guests can read out what their printer calls itself. */
  private logPrinterName(): void {
    const { printerName = "" } = this.printer.getStatus();
    const commands = isM110(printerName) ? "M110" : "general";
    executeCommand(
      new FireErrorMessageCommand(`Printer: ${printerName} (${commands} commands)`),
    );
  }

  private async handleDownloadButton(): Promise<void> {
    if (this.isDownloadWaiting) {
      return;
    }
    this.clearMessages();
    if (getLayersWithoutPicture().length > 0) {
      this.isDownloadWaiting = true;
      this.say("Loading the picture...");
      const problem = await this.findProblemWithPictures();
      this.isDownloadWaiting = false;
      this.say(problem ?? "");
      if (problem) {
        return;
      }
    }
    this.download();
  }

  private download(): void {
    const fileNameBase = this.buildDownloadFileNameBase();
    this.downloadEditorSceneState(fileNameBase);

    // As it is printed, but large enough to look at elsewhere.
    const canvas = drawPicture(layOutPaper(getChosenPaper()), (canvas) =>
      copyCanvas(canvas, Math.ceil(DOWNLOAD_WIDTH / canvas.width)),
    );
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
      this.say("Could not find editor scene state to download.");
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
