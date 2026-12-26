import { DataStore } from "fra.ktu.red-component";
import { executeCommand } from "../../ktu/helpers/commands_manager";
import { FireErrorMessageCommand } from "../commands/fomeprint/fire_error_message_command";
import { UpdateEditorSceneSizeForAspectRatioCommand } from "../commands/fomeprint/update_editor_scene_size_for_aspect_ratio_command";
import { PAPER_SIZES, type PaperSizeOption } from "./paper_helper";

const PAPER_SIZE_STORAGE_KEY = "fomeprint.paperSize";

const findPaper = (value: string | null): PaperSizeOption | undefined =>
  PAPER_SIZES.find((paperSize) => paperSize.value === value);

/** The paper last chosen on this phone, or else the default. */
function readRememberedPaper(): PaperSizeOption {
  let value: string | null = null;
  try {
    value = window.localStorage.getItem(PAPER_SIZE_STORAGE_KEY);
  } catch (error) {
    console.error("[paper] failed to read the paper size", error);
  }
  return findPaper(value) ?? PAPER_SIZES.find(({ isDefault }) => isDefault)!;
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

  try {
    window.localStorage.setItem(PAPER_SIZE_STORAGE_KEY, selected.value);
  } catch (error) {
    console.error("[paper] failed to save the paper size", error);
    executeCommand(
      new FireErrorMessageCommand(
        "Could not save the paper size to local storage.",
      ),
    );
  }
}

/** Whether the paper menu shows this paper as the chosen one. */
export function isPaperSelected(value: string): boolean {
  return value === DataStore.getInstance().getStore("fomeprint.paperSize");
}
