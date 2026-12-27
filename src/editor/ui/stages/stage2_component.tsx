import jsx from "../jsx";
import {
  DataStore,
  KTUComponent,
  type LayerState,
  type SceneState,
} from "fra.ktu.red-component";
import { executeCommand } from "../../../ktu/helpers/commands_manager";
import { SetFomeprintStageCommand } from "../../commands/fomeprint/set_fomeprint_stage_command";
import { CreateStickerVideoLayerCommand } from "../../commands/layers/create_sticker_video_layer_command";
import { DeleteLayerCommand } from "../../commands/layers/delete_layer_command";
import { IconClose, IconNext, IconPlus, IconTrash } from "../../helpers/icons";
import { readPicture } from "../../managers/picture_loader";
import { isSticker } from "../../helpers/sticker_helper";
import {
  addUploadedSticker,
  getSelectedCategory,
  removeUploadedSticker,
  setStickerFileMessage,
  setStickerMessage,
  uploadedCategoryId,
  uploadedCategoryLabel,
  type StickerCategory,
} from "../../managers/store_manager";
import { FireErrorMessageCommand } from "../../commands/fomeprint/fire_error_message_command";

class Stage2 extends KTUComponent {
  private pendingRemoveAssetPath: string | null = null;
  private isStickersMenuOpen = false;

  constructor(props: { binding?: string }) {
    const baseBinding = props.binding ?? "fomeprint.stage";
    super({
      binding: `${baseBinding},activeThingId,editorScene.layers,fomeprint.stickerMessage,fomeprint.stickerFileMessage`,
    });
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
    if (this.currentStage() !== 2) {
      return <div></div>;
    }

    const categories = this.getCategories();
    const selectedCategory = getSelectedCategory();
    const isUploadedCategorySelected =
      selectedCategory?.id === uploadedCategoryId;
    const activeStickerLayer = this.getActiveStickerLayer();
    const canDeleteActiveSticker = activeStickerLayer !== null;

    return (
      <div class="panel-container left-ui stage-panel">
        <div class="stage-actions stage2-actions">
          <button
            type="button"
            class="ui-square-action-button"
            aria-label="Stickers"
            onclick={() => this.toggleStickersMenu()}
          >
            {this.isStickersMenuOpen ? IconClose() : IconPlus()}
          </button>
          <button
            type="button"
            class="ui-square-action-button"
            aria-label="Delete sticker"
            onclick={() => this.deleteActiveStickerLayer()}
            disabled={!canDeleteActiveSticker}
          >
            {IconTrash()}
          </button>
          <button
            type="button"
            class="ui-square-action-button"
            aria-label="Next"
            onclick={() => this.goToThirdStage()}
          >
            {IconNext()}
          </button>
        </div>
        <div class={`stickers-menu ${this.isStickersMenuOpen ? "" : "hidden"}`}>
          <div class="stickers-menu-title-row">
            <div class="stickers-menu-header">Stickers</div>
            <button
              type="button"
              class="stickers-menu-close-button"
              aria-label="Close sticker store"
              onclick={() => this.toggleStickersMenu()}
            >
              {IconClose()}
            </button>
          </div>
          <div class="stickers-categories">
            {categories.map((category) => {
              const isSelected = category.id === selectedCategory?.id;
              return (
                <button
                  type="button"
                  class={`stickers-category-button ${isSelected ? "is-selected" : ""}`}
                  onclick={() => this.selectCategory(category.id)}
                >
                  {category.label}
                </button>
              );
            })}
          </div>
          <div class="stickers-grid">
            {(selectedCategory?.assets ?? []).map((assetPath, index) => {
              const ariaLabel = `${selectedCategory?.label ?? "Sticker"} ${index + 1}`;
              return (
                <div class="sticker-thumb-wrap">
                  <button
                    type="button"
                    class="sticker-thumb"
                    title={assetPath}
                    aria-label={ariaLabel}
                    onclick={() => this.createStickerLayer(assetPath)}
                  >
                    <img src={assetPath} alt="" />
                  </button>
                  {isUploadedCategorySelected && (
                    <button
                      type="button"
                      class="sticker-thumb-remove"
                      aria-label={`Remove ${ariaLabel}`}
                      title="Remove uploaded sticker"
                      onclick={(event) =>
                        this.promptRemoveUploadedSticker(assetPath, event)
                      }
                    >
                      x
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {selectedCategory && selectedCategory.assets.length === 0 && (
            <div class="stickers-menu-status">
              No assets in {selectedCategory.label}.
            </div>
          )}
          {this.isStickersMenuOpen && this.renderMessages()}
          <div class="stickers-upload-row">
            <label class="stickers-upload-label" for="sticker-upload-input">
              Upload sticker image
            </label>
            <input
              id="sticker-upload-input"
              type="file"
              accept="image/*"
              onchange={(event) => this.onStickerUploadChange(event)}
            />
          </div>
        </div>
        {/* The open menu covers this place. */}
        {!this.isStickersMenuOpen && this.renderMessages()}
        {this.pendingRemoveAssetPath && (
          <div class="stage2-confirm-overlay" role="dialog" aria-modal="true">
            <div class="stage2-confirm-modal">
              <div class="stage2-confirm-title">Remove uploaded sticker?</div>
              <div class="stage2-confirm-actions">
                <button
                  type="button"
                  class="stage2-confirm-button stage2-confirm-cancel"
                  onclick={() => this.cancelRemoveUploadedSticker()}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  class="stage2-confirm-button stage2-confirm-remove"
                  onclick={() => {
                    removeUploadedSticker(this.pendingRemoveAssetPath!);
                    this.pendingRemoveAssetPath = null;
                  }}
                >
                  Remove
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  private renderMessages(): Element | null {
    const messages = [
      this.bindingData["fomeprint.stickerFileMessage"],
      this.bindingData["fomeprint.stickerMessage"],
    ].filter(Boolean);
    if (messages.length === 0) {
      return null;
    }
    return (
      <div class="stage3-messages">
        {messages.map((message) => (
          <div class="stage3-status">
            <span
              class="stage3-status-dot stage3-status-warn"
              aria-hidden="true"
            ></span>
            <span class="stage3-status-text" role="status">
              {message}
            </span>
          </div>
        ))}
      </div>
    );
  }

  private toggleStickersMenu() {
    this.isStickersMenuOpen = !this.isStickersMenuOpen;
    setStickerMessage("");
    setStickerFileMessage("");
    this.reRender();
  }

  private selectCategory(categoryId: string) {
    if (
      categoryId ===
      DataStore.getInstance().getStore("fomeprint.store.selectedCategory")
    ) {
      return;
    }

    DataStore.getInstance().setStore(
      "fomeprint.store.selectedCategory",
      categoryId,
    );
  }

  private getCategories(): StickerCategory[] {
    const categories = DataStore.getInstance().getStore(
      "fomeprint.store.stickers.categories",
    );
    const uploadedCategory: StickerCategory = {
      id: uploadedCategoryId,
      label: uploadedCategoryLabel,
      assets: DataStore.getInstance().getStore(
        "fomeprint.store.uploadedAssets",
      ),
    };

    return [...categories, uploadedCategory];
  }

  private goToThirdStage() {
    executeCommand(new SetFomeprintStageCommand(3));
  }

  private createStickerLayer(assetPath: string) {
    if (!assetPath) {
      return;
    }

    executeCommand(new CreateStickerVideoLayerCommand(assetPath));
    setStickerFileMessage("");
  }

  private onStickerUploadChange(event: Event) {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!input || !file) {
      return;
    }

    // So that the same file can be chosen again.
    input.value = "";
    void this.addStickerFrom(file);
  }

  private async addStickerFrom(file: File): Promise<void> {
    // Without a kind it can still be a picture, such as HEIC on some computers.
    if (file.type && !file.type.startsWith("image/")) {
      this.refuseFile(
        "Selected file is not an image.",
        "This file isn't a picture. Please choose another one.",
      );
      return;
    }

    let picture: string;
    try {
      picture = await readPicture(file);
    } catch (error) {
      console.error("Could not read the picture:", error);
      this.refuseFile(
        "Could not read the selected image.",
        "This file can't be used as a sticker. Please choose another picture.",
      );
      return;
    }
    if (this.currentStage() !== 2) {
      return; // The guest didn't wait for it.
    }

    addUploadedSticker(picture);
    DataStore.getInstance().setStore(
      "fomeprint.store.selectedCategory",
      uploadedCategoryId,
    );
    this.createStickerLayer(picture);
  }

  private refuseFile(logMessage: string, guestMessage: string) {
    executeCommand(new FireErrorMessageCommand(logMessage));
    if (this.currentStage() === 2) {
      setStickerFileMessage(guestMessage);
    }
  }

  private promptRemoveUploadedSticker(assetPath: string, event: Event) {
    event.preventDefault();
    event.stopPropagation();

    this.pendingRemoveAssetPath = assetPath;
    this.reRender();
  }

  private cancelRemoveUploadedSticker() {
    if (!this.pendingRemoveAssetPath) {
      return;
    }

    this.pendingRemoveAssetPath = null;
    this.reRender();
  }

  private getActiveStickerLayer(): LayerState | null {
    const scene = DataStore.getInstance().getStore("editorScene") as
      | SceneState
      | undefined;
    if (!scene) {
      return null;
    }

    const activeThingId = Number(
      DataStore.getInstance().getStore("activeThingId"),
    );
    if (!Number.isFinite(activeThingId)) {
      return null;
    }

    const activeLayer = scene.layers.find(
      (layer) => layer.id === activeThingId,
    );
    if (!activeLayer) {
      return null;
    }

    return isSticker(activeLayer) ? activeLayer : null;
  }

  private deleteActiveStickerLayer() {
    const activeStickerLayer = this.getActiveStickerLayer();
    if (!activeStickerLayer) {
      return;
    }

    executeCommand(new DeleteLayerCommand(activeStickerLayer.id));
  }
}

export function Stage2Component(props: { binding?: string }): Element {
  return new Stage2(props);
}

customElements.define("stage-2-component", Stage2);
