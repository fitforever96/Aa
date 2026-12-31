import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A stand-in for the PDF library: only where its helper starts from is of interest here. */
const lib = { version: "9.9.9", GlobalWorkerOptions: { workerSrc: "" } };
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => lib);

const load = async () => (vi.resetModules(), (await import("@/lib/pdf/reader")).loadPdfjs);
let asked: string[];
const answer = (how: () => Promise<Response> | Response) => vi.stubGlobal("fetch", vi.fn(async (url: string) => (asked.push(url), how())));
/** What the browser does with a worker that starts from memory. */
const workers = (how: "runs" | "fails" | "is silent" | "is refused") =>
  vi.stubGlobal(
    "Worker",
    class {
      onmessage?: () => void;
      onerror?: () => void;
      terminate = vi.fn();
      constructor() {
        if (how === "is refused") throw new Error("SecurityError");
        if (how !== "is silent") setTimeout(() => (how === "runs" ? this.onmessage : this.onerror)?.());
      }
    },
  );

describe("the helper that reads PDFs", () => {
  beforeEach(() => {
    asked = [];
    lib.GlobalWorkerOptions.workerSrc = "";
    URL.createObjectURL = vi.fn(() => "blob:made-here");
    URL.revokeObjectURL = vi.fn();
    workers("runs");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("starts from memory, so that no change of version can hold it back", async () => {
    answer(() => new Response("the helper"));
    await (await load())();
    expect(asked).toEqual([expect.stringMatching(/\/pdf\.worker\.9\.9\.9\.min\.mjs$/)]);
    expect(lib.GlobalWorkerOptions.workerSrc).toBe("blob:made-here");
    const file = vi.mocked(URL.createObjectURL).mock.calls.at(-1)![0] as Blob;
    expect([file.type, file.size]).toEqual(["text/javascript", 10]);
  });

  it("starts from its address when the page can't get the file", async () => {
    for (const how of [() => new Response("", { status: 404 }), () => Promise.reject(new TypeError("Failed to fetch"))]) {
      answer(how);
      await (await load())();
      expect(lib.GlobalWorkerOptions.workerSrc).toMatch(/\/pdf\.worker\.9\.9\.9\.min\.mjs$/);
    }
  });

  it("starts from its address where the browser forbids a start from memory", async () => {
    answer(() => new Response("the helper"));
    for (const how of ["fails", "is refused"] as const) {
      workers(how);
      await (await load())();
      expect(lib.GlobalWorkerOptions.workerSrc, how).toMatch(/\/pdf\.worker\.9\.9\.9\.min\.mjs$/);
    }
    expect(asked).toEqual([]);
    vi.useFakeTimers();
    workers("is silent");
    const get = await load(), wait = get();
    await vi.advanceTimersByTimeAsync(3_100);
    await wait;
    expect(lib.GlobalWorkerOptions.workerSrc).toMatch(/\/pdf\.worker\.9\.9\.9\.min\.mjs$/);
    vi.useRealTimers();
  });

  it("is loaded once, however many pages ask for it", async () => {
    answer(() => new Response("the helper"));
    const get = await load();
    await Promise.all([get(), get(), get()]);
    expect(asked).toHaveLength(1);
  });
});
