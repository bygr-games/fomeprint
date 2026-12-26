import jsx from "./jsx";
import { DataStore, KTUComponent } from "fra.ktu.red-component";
import { executeCommand } from "../../ktu/helpers/commands_manager";
import { NewStateCommand } from "../commands/new_state_command";
import { SetFomeprintStageCommand } from "../commands/fomeprint/set_fomeprint_stage_command";
import { FireErrorMessageCommand } from "../commands/fomeprint/fire_error_message_command";
import { IconOpenFile, IconReset } from "../helpers/icons";
import { UpdateEditorSceneSizeForAspectRatioCommand } from "../commands/fomeprint/update_editor_scene_size_for_aspect_ratio_command";
import { CreateStickerVideoLayerCommand } from "../commands/layers/create_sticker_video_layer_command";
import { RemoveCameraLayerCommand } from "../commands/layers/remove_camera_layer_command";
import { loadPicture } from "../managers/picture_loader";
import { tellGuest } from "../helpers/guest_message";
import { isPictureItself, readSavedScene } from "../helpers/saved_scene";
import {
  addUploadedSticker,
  uploadedCategoryId,
} from "../managers/store_manager";

const readAsAddress = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

class TopUI extends KTUComponent {
  private lastOpening = 0;
  private isResetConfirmOpen = false;
  private resetCancelStage: 1 | 2 | 3 | null = null;
  private readonly onRequestResetConfirm = (event: Event) => {
    const customEvent = event as CustomEvent<{ returnStage?: unknown }>;
    const requestedStage = Number(customEvent.detail?.returnStage);
    if (requestedStage === 1 || requestedStage === 2 || requestedStage === 3) {
      this.resetCancelStage = requestedStage;
    } else {
      this.resetCancelStage = null;
    }

    this.promptResetState();
  };

  constructor(props: { binding?: string }) {
    const baseBinding = props.binding ?? "fomeprint.stage";
    super({ binding: baseBinding });
    window.addEventListener(
      "fomeprint:request-reset-confirm",
      this.onRequestResetConfirm,
    );
  }

  render(): Element {
    return (
      <div class="top-ui">
        <div class="top-ui-content">
          <button
            type="button"
            class="ui-square-action-button top-ui-corner-button top-ui-corner-button-left"
            onclick={() => this.openLoadFilePicker()}
            aria-label="Open file"
          >
            {IconOpenFile()}
          </button>
          <span class="header-logo">
            <img src="logo.png" alt="Fomeprint Logo" />
          </span>
          <button
            type="button"
            class="ui-square-action-button top-ui-corner-button top-ui-corner-button-right"
            onclick={() => this.promptResetState()}
            aria-label="Reset scene"
          >
            {IconReset()}
          </button>
        </div>
        {/*
          No `accept`: phones don't know the kind of a saved scene. An iPhone greys it
          out as soon as a kind that it does know, such as images, is in the list.
        */}
        <input
          id="top-ui-load-input"
          class="top-ui-load-input hidden"
          type="file"
          onchange={(event) => this.onLoadFileChange(event)}
        />
        {this.isResetConfirmOpen && (
          <div class="stage2-confirm-overlay" role="dialog" aria-modal="true">
            <div class="stage2-confirm-modal">
              <div class="stage2-confirm-title">Reset scene?</div>
              <div class="top-ui-reset-confirm-message">
                This will discard your current edits.
              </div>
              <div class="stage2-confirm-actions">
                <button
                  type="button"
                  class="stage2-confirm-button stage2-confirm-cancel"
                  onclick={() => this.cancelResetState()}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  class="stage2-confirm-button stage2-confirm-remove"
                  onclick={() => this.confirmResetState()}
                >
                  Reset
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  private openLoadFilePicker() {
    const input = this.querySelector(
      "#top-ui-load-input",
    ) as HTMLInputElement | null;
    if (!input) {
      return;
    }

    input.value = "";
    input.click();
  }

  private onLoadFileChange(event: Event) {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];

    if (input) {
      input.value = "";
    }

    if (!file) {
      return;
    }

    void this.openFile(file);
  }

  /** What is on the screen stays until the file turns out to be a good one. */
  private async openFile(file: File): Promise<void> {
    const opening = ++this.lastOpening;
    tellGuest("");
    try {
      const open = file.type.startsWith("image/")
        ? await this.prepareImage(file)
        : await this.prepareScene(file);
      if (opening === this.lastOpening) {
        open();
      }
    } catch (error) {
      console.error("Could not open the file:", error);
      if (opening === this.lastOpening) {
        const message =
          "Could not open this file. Please choose a picture or a saved scene.";
        tellGuest(message);
        executeCommand(new FireErrorMessageCommand(message));
      }
    }
  }

  private async prepareImage(file: File): Promise<() => void> {
    const content = await readAsAddress(file);
    await loadPicture(content);

    return () => {
      addUploadedSticker(content);
      DataStore.getInstance().setStore(
        "fomeprint.store.selectedCategory",
        uploadedCategoryId,
      );
      executeCommand(new RemoveCameraLayerCommand());
      executeCommand(new CreateStickerVideoLayerCommand(content));
      executeCommand(new SetFomeprintStageCommand(2));
    };
  }

  private async prepareScene(file: File): Promise<() => void> {
    const scene = readSavedScene(await file.text());
    // The app's own stickers can be missing: the print screen deals with that.
    await Promise.all(
      Object.values(scene.assets).filter(isPictureItself).map(loadPicture),
    );

    return () => {
      executeCommand(new NewStateCommand(scene));
      executeCommand(new SetFomeprintStageCommand(2));
      this.fitCanvasToCurrentPaperAspectRatio();
    };
  }

  private fitCanvasToCurrentPaperAspectRatio() {
    const aspectRatio = Number(
      DataStore.getInstance().getStore("fomeprint.paperAspectRatio"),
    );
    executeCommand(new UpdateEditorSceneSizeForAspectRatioCommand(aspectRatio));
  }

  private promptResetState() {
    if (!this.resetCancelStage) {
      this.resetCancelStage = null;
    }
    this.isResetConfirmOpen = true;
    this.reRender();
  }

  private cancelResetState() {
    if (!this.isResetConfirmOpen) {
      return;
    }

    const returnStage = this.resetCancelStage;
    this.isResetConfirmOpen = false;
    this.resetCancelStage = null;

    if (returnStage === 1 || returnStage === 2 || returnStage === 3) {
      executeCommand(new SetFomeprintStageCommand(returnStage));
    }

    this.reRender();
  }

  private confirmResetState() {
    if (!this.isResetConfirmOpen) {
      return;
    }

    this.isResetConfirmOpen = false;
    this.resetCancelStage = null;

    executeCommand(new NewStateCommand());
    this.fitCanvasToCurrentPaperAspectRatio();
    this.reRender();
  }
}

export function TopUIComponent(props: { binding?: string }): Element {
  return new TopUI(props);
}

customElements.define("top-ui", TopUI);
