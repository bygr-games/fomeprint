import { DataStore, EventDispatcher } from "fra.ktu.red-component";
import type { Application, Sprite } from "pixi.js";
import { getChosenPaper } from "../helpers/paper_choice";
import { getDotSizeOnScreen } from "../helpers/viewport_fit";
import { layOutPaper } from "../printing/paper_layout";

type RuntimeLayer = { id: number; mainSprite?: Sprite };

/**
 * Shows the picture on its paper, as large as the screen allows: with what stays white
 * around it, or dimmed where it is outside a round sticker. The box around what the
 * guest selected is drawn here and not by the component, as it isn't printed and would
 * get large dots too.
 */
export class PaperPreview {
  /** Covers the picture exactly; see the style sheet. */
  private readonly cover = document.createElement("div");
  private readonly box = document.createElement("div");

  constructor(private readonly container: HTMLElement) {
    this.cover.className = "picture-cover";
    this.box.className = "selection-box";
    this.box.hidden = true;
    this.cover.appendChild(this.box);
    container.appendChild(this.cover);

    this.fit();
    window.addEventListener("resize", this.fit);
    // The style sheet, which says how high the paper may be, can come after this.
    window.addEventListener("load", this.fit);

    const events = EventDispatcher.getInstance();
    events.addEventListener("fomeprint.paperSize", "update", this.fit);
    events.addEventListener("application", "update", () => {
      const { ticker }: Application =
        DataStore.getInstance().getStore("application");
      ticker.add(this.followSelection);
    });
  }

  private readonly fit = (): void => {
    const layout = layOutPaper(getChosenPaper());
    const { circle } = layout;
    // Of round paper, only the picture shows, and not the backing beside it.
    const shown = circle
      ? { width: layout.width, height: layout.height, left: 0, top: 0 }
      : {
          width: layout.labelWidth,
          height: layout.labelHeight,
          left: layout.left,
          top: layout.top,
        };
    const dot = getDotSizeOnScreen(shown.width, shown.height);

    const { classList, style } = this.container;
    classList.toggle("is-round", !!circle);
    // Below its own size, crisp would mean leaving dots out.
    classList.toggle("is-crisp", dot * (window.devicePixelRatio || 1) >= 1);
    style.width = `${shown.width * dot}px`;
    style.height = `${shown.height * dot}px`;
    style.setProperty("--picture-left", `${shown.left * dot}px`);
    style.setProperty("--picture-top", `${shown.top * dot}px`);
    style.setProperty("--picture-width", `${layout.width * dot}px`);
    style.setProperty("--picture-height", `${layout.height * dot}px`);
    if (circle) {
      style.setProperty("--circle-left", `${circle.left * dot}px`);
      style.setProperty("--circle-top", `${circle.top * dot}px`);
      style.setProperty("--circle-size", `${circle.size * dot}px`);
    }
  };

  private readonly followSelection = (): void => {
    const store = DataStore.getInstance();
    const id = store.getStore("fomeprint.selectedLayerId");
    const layers: RuntimeLayer[] =
      store.getStore("instances.editorScene.layers") ?? [];
    const sprite = layers.find((layer) => layer.id === id)?.mainSprite;
    this.box.hidden = !sprite || sprite.destroyed || !sprite.visible;
    if (this.box.hidden) {
      return;
    }

    const { x, y, width, height } = sprite!.getBounds();
    const { canvas }: Application = store.getStore("application");
    const { style } = this.box;
    style.left = `${(x / canvas.width) * 100}%`;
    style.top = `${(y / canvas.height) * 100}%`;
    style.width = `${(width / canvas.width) * 100}%`;
    style.height = `${(height / canvas.height) * 100}%`;
  };
}
