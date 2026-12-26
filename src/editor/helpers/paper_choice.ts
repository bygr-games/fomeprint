import { DataStore } from "fra.ktu.red-component";
import { executeCommand } from "../../ktu/helpers/commands_manager";
import { UpdateEditorSceneSizeForAspectRatioCommand } from "../commands/fomeprint/update_editor_scene_size_for_aspect_ratio_command";
import { PAPER_SIZES, type PaperSizeOption } from "./paper_helper";
import { readSaved, save } from "./saved_data";

const PAPER_SIZE_STORAGE_KEY = "fomeprint.paperSize";

const findPaper = (value: string | null): PaperSizeOption | undefined =>
  PAPER_SIZES.find((paperSize) => paperSize.value === value);

/** The paper last chosen on this phone, or else the default. */
function readRememberedPaper(): PaperSizeOption {
  return (
    findPaper(readSaved(PAPER_SIZE_STORAGE_KEY)) ??
    PAPER_SIZES.find(({ isDefault }) => isDefault)!
  );
}

/** Goes before the first scene, which gets the shape of this paper. */
export function startWithRememberedPaper(): void {
  const paper = readRememberedPaper();
  DataStore.getInstance().setStore("fomeprint.paperSize", paper.value);
  DataStore.getInstance().setStore(
    "fomeprint.paperAspectRatio",
    paper.aspectRatio,
  );
}

export function choosePaper(value: string): void {
  const selected = findPaper(value);
  if (!selected) {
    return;
  }

  DataStore.getInstance().setStore("fomeprint.paperSize", selected.value);

  executeCommand(
    new UpdateEditorSceneSizeForAspectRatioCommand(selected.aspectRatio),
  );

  save(
    PAPER_SIZE_STORAGE_KEY,
    selected.value,
    "Could not save the paper size to local storage.",
  );
}

/** Whether the paper menu shows this paper as the chosen one. */
export function isPaperSelected(value: string): boolean {
  return value === DataStore.getInstance().getStore("fomeprint.paperSize");
}
