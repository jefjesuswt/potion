import { afterAll, expect, test } from "bun:test";
import { setThemeMode } from "./appearance.ts";

const calls: boolean[] = [];
const store = new Map<string, string>();
const props = new Map<string, string>();
const root = {
  dataset: {} as Record<string, string>,
  style: {
    setProperty: (k: string, v: string) => props.set(k, v),
    getPropertyValue: (k: string) => props.get(k) ?? "",
  },
} as unknown as HTMLElement;

(globalThis as any).window = {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
  potionBridge: {
    set_theme: async (dark: boolean) => void calls.push(dark),
  },
};

afterAll(() => {
  delete (globalThis as any).window;
});

test("setThemeMode applies tokens and tells the native shell the resolved theme", () => {
  setThemeMode("dark", root);
  expect(root.dataset.theme).toBe("dark");
  expect(store.get("potion_theme")).toBe("dark");
  setThemeMode("light", root);
  expect(root.dataset.theme).toBe("light");
  expect(store.get("potion_theme")).toBe("light");
  expect(calls).toEqual([true, false]);
});
