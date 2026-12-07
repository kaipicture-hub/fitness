import type { PlatformAdapter } from "./adapter.ts";

export function createFakeAdapter(antwort = "fake-pong"): PlatformAdapter {
  return { name: "fake", ping: () => Promise.resolve(antwort) };
}
