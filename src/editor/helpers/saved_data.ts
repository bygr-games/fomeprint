import { executeCommand } from "../../ktu/helpers/commands_manager";
import { FireErrorMessageCommand } from "../commands/fomeprint/fire_error_message_command";

// What is remembered on this phone. A browser can block its storage: then it throws,
// or isn't there, and the app works without remembering.

const isStorageFull = (error: unknown): boolean =>
  error instanceof DOMException &&
  // The second is Firefox's own name for it.
  ["QuotaExceededError", "NS_ERROR_DOM_QUOTA_REACHED"].includes(error.name);

/** What was saved under this key, or null; it can be anything. */
export function readSaved(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch (error) {
    console.error(`[saved data] failed to read ${key}`, error);
    return null;
  }
}

/** Ignores a number that the settings can't have. */
export function readSavedNumber(
  key: string,
  { min, max }: { min: number; max: number },
): number | null {
  const parsed = Number(readSaved(key) || NaN);
  return parsed >= min && parsed <= max ? parsed : null;
}

/** Returns false when the storage is full, and puts the message, if any, in the log. */
export function save(
  key: string,
  value: string,
  messageWhenFull?: string,
): boolean {
  try {
    window.localStorage.setItem(key, value);
  } catch (error) {
    console.error(`[saved data] failed to save ${key}`, error);
    if (isStorageFull(error)) {
      if (messageWhenFull) {
        executeCommand(new FireErrorMessageCommand(messageWhenFull));
      }
      return false;
    }
  }
  return true;
}
