import { DataStore, type LayerState } from "fra.ktu.red-component";
import { Assets, Texture, type Application } from "pixi.js";

/** After this long a picture counts as one that will never come. */
const LONGEST_LOAD_MS = 10_000;

/**
 * Loads a picture; a layer that is made for it afterwards has it before anything is
 * drawn again. Throws if it can't be loaded, or takes too long.
 */
export async function loadPicture(address: string): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("The picture took too long to load.")),
      LONGEST_LOAD_MS,
    );
  });
  try {
    if (!(await Promise.race([Assets.load(address), tooLong]))) {
      throw new Error("The picture is of an unknown kind.");
    }
  } finally {
    clearTimeout(timer);
  }
}

type PictureLayerState = LayerState & { imageHash?: string };
type RuntimeLayer = { id: number; mainSprite?: { texture?: Texture } };

/**
 * The layers of which the picture isn't there yet. The component doesn't tell: until
 * then, it has an empty sprite.
 */
export function getLayersWithoutPicture(): PictureLayerState[] {
  const store = DataStore.getInstance();
  const layers: PictureLayerState[] = store.getStore("editorScene.layers");
  const runtimeLayers: RuntimeLayer[] =
    store.getStore("instances.editorScene.layers") ?? [];
  return layers.filter(({ id, type, imageHash }) => {
    if (type !== "video" || !imageHash) {
      return false;
    }
    const sprite = runtimeLayers.find((layer) => layer.id === id)?.mainSprite;
    return !sprite?.texture || sprite.texture === Texture.EMPTY;
  });
}

/** Waits for the pictures of all layers, and gives the layers that didn't get one. */
export async function waitForPictures(): Promise<PictureLayerState[]> {
  const assets = DataStore.getInstance().getStore("editorScene.assets");
  await Promise.all(
    getLayersWithoutPicture().map(({ imageHash }) =>
      // The component loads it too; this is only to know when that is done.
      loadPicture(assets[imageHash!]).catch((error) =>
        console.error("Could not load a picture:", error),
      ),
    ),
  );
  // The component gets the picture at the same time, and then puts it in its layer.
  await new Promise((resolve) => setTimeout(resolve, 0));
  return getLayersWithoutPicture();
}

/** Draws now what would be drawn at the next frame, so that the canvas can be read. */
export function drawNow(): void {
  const application: Application | undefined =
    DataStore.getInstance().getStore("application");
  application?.ticker.update();
}
