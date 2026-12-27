import { type PretendWindow, PretendStorage } from "./pretend_browser";
import { afterEach, beforeEach, spyOn } from "bun:test";
import { DataStore } from "fra.ktu.red-component";
import { NewStateCommand } from "../../src/editor/commands/new_state_command";
import { startWithRememberedPaper } from "../../src/editor/helpers/paper_choice";
import { setupStore } from "../../src/editor/managers/store_manager";
import { executeCommand } from "../../src/ktu/helpers/commands_manager";

/** The app's own state and settings, on a pretend phone, without the screen. */
export class PretendApp {
  readonly window: PretendWindow = {
    localStorage: new PretendStorage(),
    innerWidth: 390,
    innerHeight: 844,
    devicePixelRatio: 3,
    document: { getElementById: () => null },
  };

  get storage(): PretendStorage {
    return this.window.localStorage;
  }

  get messages(): string[] {
    return this.get("fomeprint.errorMessages");
  }

  get(key: string) {
    return DataStore.getInstance().getStore(key);
  }

  /** Opens the page, or loads it again: only what was saved is still there. */
  load(): void {
    Reflect.set(DataStore, "_instance", undefined);
    startWithRememberedPaper();
    executeCommand(new NewStateCommand());
    setupStore();
  }
}

/** A new pretend phone for each test in the file; the app isn't loaded yet. */
export function pretendAppForEachTest(): () => PretendApp {
  let app: PretendApp;
  let restore: () => void;

  beforeEach(() => {
    app = new PretendApp();
    const windowBefore = Object.getOwnPropertyDescriptor(globalThis, "window");
    Object.defineProperty(globalThis, "window", {
      value: app.window,
      configurable: true,
    });
    const quiet = (["log", "error"] as const).map((method) =>
      spyOn(console, method).mockImplementation(() => {}),
    );
    restore = () => {
      quiet.forEach((spy) => spy.mockRestore());
      if (windowBefore) {
        Object.defineProperty(globalThis, "window", windowBefore);
      } else {
        Reflect.deleteProperty(globalThis, "window");
      }
    };
  });
  afterEach(() => restore());

  return () => app;
}
