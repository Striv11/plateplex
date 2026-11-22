import swSource from "../public/sw.js?raw";
import manifestSource from "../public/manifest.webmanifest?raw";
import indexHtml from "../index.html?raw";
const iconFiles = import.meta.glob("../public/*.svg", { query: "?raw" });
import { describe, expect, it } from "vitest";

describe("PWA assets", () => {
  const manifest = JSON.parse(manifestSource);

  it("manifest is installable", () => {
    expect(manifest.name).toBeTruthy();
    expect(manifest.short_name).toBeTruthy();
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("./");
    expect(manifest.icons.length).toBeGreaterThan(0);
    for (const icon of manifest.icons)
      expect(Object.keys(iconFiles)).toContain(`../public/${icon.src}`);
  });

  it("index.html links the manifest", () => {
    expect(indexHtml).toContain('rel="manifest" href="./manifest.webmanifest"');
  });

  type Handler = (e: unknown) => void;
  function load() {
    const handlers: Record<string, Handler> = {};
    const store = new Map<string, string>();
    const cacheObj = {
      addAll: async (urls: string[]) =>
        urls.forEach((u) => store.set(u, "shell")),
      put: async (req: { url: string }, res: { body: string }) =>
        void store.set(req.url, res.body),
    };
    const caches = {
      open: async () => cacheObj,
      keys: async () => ["old", "plateplex-v1"],
      delete: async (k: string) => void store.set(`deleted:${k}`, "1"),
      match: async (req: string | { url: string }) => {
        const k = typeof req === "string" ? req : req.url;
        return store.get(k);
      },
    };
    const self = {
      location: { origin: "https://x.test" },
      addEventListener: (n: string, h: Handler) => (handlers[n] = h),
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    };
    new Function("self", "caches", "URL", "fetch", swSource)(
      self,
      caches,
      URL,
      async () => {
        throw new Error("offline");
      },
    );
    return { handlers, store };
  }

  it("precaches the shell on install and drops old caches on activate", async () => {
    const { handlers, store } = load();
    let p: Promise<unknown> = Promise.resolve();
    handlers.install!({ waitUntil: (x: Promise<unknown>) => (p = x) });
    await p;
    expect(store.get("./")).toBe("shell");
    handlers.activate!({ waitUntil: (x: Promise<unknown>) => (p = x) });
    await p;
    expect(store.get("deleted:old")).toBe("1");
    expect(store.has("deleted:plateplex-v1")).toBe(false);
  });

  it("serves cached content offline and ignores non-GET and cross-origin", async () => {
    const { handlers, store } = load();
    store.set("https://x.test/assets/a.js", "cached-js");
    store.set("./", "shell");
    let out: Promise<unknown> | undefined;
    const fire = (request: object) => {
      out = undefined;
      handlers.fetch!({
        request,
        respondWith: (x: Promise<unknown>) => (out = x),
      });
    };
    fire({
      method: "GET",
      url: "https://x.test/assets/a.js",
      mode: "same-origin",
    });
    expect(await out).toBe("cached-js");
    fire({ method: "GET", url: "https://x.test/", mode: "navigate" });
    expect(await out).toBe("shell");
    fire({
      method: "POST",
      url: "https://x.test/assets/a.js",
      mode: "same-origin",
    });
    expect(out).toBeUndefined();
    fire({
      method: "GET",
      url: "https://other.test/a.js",
      mode: "same-origin",
    });
    expect(out).toBeUndefined();
  });
});
