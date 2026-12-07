import { describe, expect, it } from "vitest";
import { createAndroidAdapter, createFakeAdapter } from "@fitness/platform";

describe("platform", () => {
  it("Fake-Adapter antwortet", async () => {
    expect(await createFakeAdapter("x").ping()).toBe("x");
  });
  it("Android-Adapter: JSON-RPC ping über die Brücke", async () => {
    const bridge = {
      onmessage: null as ((e: { data: string }) => void) | null,
      postMessage(m: string) {
        const { id, method } = JSON.parse(m) as { id: number; method: string };
        queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ id, result: `pong:${method}` }) }));
      },
    };
    expect(await createAndroidAdapter(bridge).ping()).toBe("pong:ping");
  });
  it("Android-Adapter: Fehlerantwort wird zur Ausnahme", async () => {
    const bridge = {
      onmessage: null as ((e: { data: string }) => void) | null,
      postMessage(m: string) {
        const { id } = JSON.parse(m) as { id: number };
        queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ id, error: "kaputt" }) }));
      },
    };
    await expect(createAndroidAdapter(bridge).ping()).rejects.toThrow("kaputt");
  });
});
