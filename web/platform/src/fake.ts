import type { PlatformAdapter } from "./adapter.ts";
import { createFakePausenTimer } from "./pausentimer.ts";

export function createFakeAdapter(antwort = "fake-pong"): PlatformAdapter {
  return { name: "fake", ping: () => Promise.resolve(antwort), pausenTimer: createFakePausenTimer() };
}
