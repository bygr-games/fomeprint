// The part of Bun's test runner that these tests use, so that they are
// type-checked without another package.
declare module "bun:test" {
  type Test = (name: string, run: () => void | Promise<void>) => void;

  export const test: Test & {
    /** Expected to fail: the run breaks as soon as the test passes. */
    failing: Test;
  };
  export const describe: (name: string, define: () => void) => void;

  type Matchers = {
    toBe(expected: unknown): void;
    toEqual(expected: unknown): void;
    toBeGreaterThanOrEqual(expected: number): void;
    toBeLessThanOrEqual(expected: number): void;
  };
  export const expect: (actual: unknown) => Matchers;
}

interface Uint8Array {
  toHex(): string;
}
