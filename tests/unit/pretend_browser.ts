// The few things of a browser that the camera's settings use, without a
// browser. Import this before anything of the app: its components need
// HTMLElement as soon as they are loaded.

Object.assign(globalThis, {
  HTMLElement: globalThis.HTMLElement ?? class {},
  customElements: globalThis.customElements ?? { define() {} },
});

/** A localStorage that can be full. */
export class PretendStorage {
  private readonly items = new Map<string, string>();
  /** How many characters fit, keys included. */
  capacity = Infinity;

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    let size = key.length + value.length;
    for (const [otherKey, otherValue] of this.items) {
      if (otherKey !== key) size += otherKey.length + otherValue.length;
    }
    if (size > this.capacity) {
      throw new DOMException("The storage is full.", "QuotaExceededError");
    }
    this.items.set(key, value);
  }
}

export type PretendWindow = {
  localStorage: PretendStorage;
  innerWidth: number;
  innerHeight: number;
  devicePixelRatio: number;
  document: { getElementById(id: string): null };
};
