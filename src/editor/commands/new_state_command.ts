import {
  BackgroundLayer,
  CameraLayer,
  DataStore,
  getStartingName,
  BnwShader,
  BayerDitheringShader,
  AdjustmentShader,
  PosterizeShader,
} from "fra.ktu.red-component";
import { type ICommand } from "./icommand";
import {
  clearCommands,
  clearRedo,
  executeCommand,
} from "../../ktu/helpers/commands_manager";
import { type SceneState } from "fra.ktu.red-component";
import {
  syncLayerBoundingBoxesByActiveThingId,
  touchThingsById,
} from "../helpers/active_helper";
import { refreshAvailableCameras } from "../managers/camera_manager";
import { getChosenPaper } from "../helpers/paper_choice";
import { layOutPaper } from "../printing/paper_layout";
import { FireErrorMessageCommand } from "./fomeprint/fire_error_message_command";
import { readSaved, readSavedNumber } from "../helpers/saved_data";
import {
  ADJUSTMENT_LIMITS,
  PIXEL_SIZE_LIMITS,
  THRESHOLD_LIMITS,
} from "../helpers/setting_limits";

const ADJUSTMENT_BRIGHTNESS_STORAGE_KEY = "fomeprint.adjustment.brightness";
const ADJUSTMENT_CONTRAST_STORAGE_KEY = "fomeprint.adjustment.contrast";
const BAYER_PIXEL_SIZE_STORAGE_KEY = "fomeprint.bayer.pixelSize";
const POSTERIZE_THRESHOLD_STORAGE_KEY = "fomeprint.posterize.threshold";
const DITHER_THRESHOLD_MODE_STORAGE_KEY = "fomeprint.ditherThreshold.mode";

function readStoredDitherThresholdMode(): "dither" | "threshold" {
  const value = readSaved(DITHER_THRESHOLD_MODE_STORAGE_KEY);
  return value === "threshold" ? "threshold" : "dither";
}

export class NewStateCommand implements ICommand {
  historyLabel = "NewStateCommand";
  undoable?: boolean | undefined = false;
  payload?: SceneState;

  constructor(payload?: SceneState) {
    this.payload = payload;
  }
  execute(): void {
    executeCommand(new FireErrorMessageCommand("Welcome to Fomeprint!"));
    refreshAvailableCameras();

    DataStore.getInstance().setStore("fomeprint.errorMessages", []);

    const adjustmentShader = AdjustmentShader.getDefaultState("editorScene");
    adjustmentShader.contrast =
      readSavedNumber(ADJUSTMENT_CONTRAST_STORAGE_KEY, ADJUSTMENT_LIMITS) ?? 3;
    adjustmentShader.brightness =
      readSavedNumber(ADJUSTMENT_BRIGHTNESS_STORAGE_KEY, ADJUSTMENT_LIMITS) ?? 3;

    const cameraLayer = CameraLayer.getDefaultState("editorScene");
    cameraLayer.hFlip = true;
    cameraLayer.fillCanvas = true;

    console.log(
      "NewStateCommand: creating new state with camera layer",
      cameraLayer,
    );

    const bnwShader = BnwShader.getDefaultState("editorScene");

    const ditheringShader = BayerDitheringShader.getDefaultState("editorScene");
    ditheringShader.pixelSize =
      readSavedNumber(BAYER_PIXEL_SIZE_STORAGE_KEY, PIXEL_SIZE_LIMITS) ?? 3;
    ditheringShader.levels = 2;
    ditheringShader.matrixSize = 32;

    const posterizeShader = PosterizeShader.getDefaultState("editorScene");
    posterizeShader.levels = 2;
    posterizeShader.threshold =
      readSavedNumber(POSTERIZE_THRESHOLD_STORAGE_KEY, THRESHOLD_LIMITS) ?? 0.5;

    const ditherThresholdMode = readStoredDitherThresholdMode();
    const isDitherMode = ditherThresholdMode === "dither";
    ditheringShader.visible = isDitherMode;
    posterizeShader.visible = !isDitherMode;

    // The chosen paper stays, also for a scene that was made for other paper.
    const { width, height } = layOutPaper(getChosenPaper());

    const state: SceneState = {
      name: getStartingName(),
      width,
      height,
      duration: 1,
      layers: [
        BackgroundLayer.getDefaultState("editorScene", "white"),
        cameraLayer,
      ],
      shaders: [adjustmentShader, bnwShader, ditheringShader, posterizeShader],
      modulators: [],
      signals: [],
      assets: {},
      counter: 0,
    };
    clearCommands();
    clearRedo();
    DataStore.getInstance().setStore(
      "fomeprint.adjustmentShaderId",
      adjustmentShader.id,
    );
    DataStore.getInstance().setStore(
      "fomeprint.bayerDitheringShaderId",
      ditheringShader.id,
    );
    DataStore.getInstance().setStore(
      "fomeprint.posterizeShaderId",
      posterizeShader.id,
    );
    DataStore.getInstance().setStore("fomeprint.bnwShaderId", bnwShader.id);
    console.log("Camera layer ID:", cameraLayer.id);
    DataStore.getInstance().setStore("fomeprint.cameraLayerId", cameraLayer.id);
    DataStore.getInstance().setStore("fomeprint.videoLayerId", null);
    DataStore.getInstance().setStore("fomeprint.photographedLayerId", null);
    DataStore.getInstance().setStore("fomeprint.photoMessage", "");
    DataStore.getInstance().setStore("fomeprint.stickerMessage", "");
    DataStore.getInstance().setStore("fomeprint.stickerFileMessage", "");
    DataStore.getInstance().setStore("fomeprint.printMessage", "");

    DataStore.getInstance().setStore(
      "fomeprint.shaderIds",
      state.shaders
        .map((shader) => "editorScene.shaders.!" + shader.id)
        .join(","),
    );
    const activeThingId = DataStore.getInstance().getStore("activeThingId");
    DataStore.getInstance().setStore("activeThingId", null);
    touchThingsById(activeThingId);
    DataStore.getInstance().setStore(
      "editorScene",
      this.payload ? { ...this.payload, width, height } : state,
    );
    syncLayerBoundingBoxesByActiveThingId(null);
    DataStore.getInstance().setStore("fomeprint.stage", 1);
  }
  revert(): void {}
}
