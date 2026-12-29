/**
 * A connection can go silent without breaking: no error comes, and the wait would never end.
 * After this long without a sign of life it counts as dropped, and the app asks again by itself.
 */
const SILENT_MS = 120_000;

/** Fetch for answers that arrive bit by bit. Everything counts as a sign of life, also what an AI sends while it only thinks. */
export const patient: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  if (!res.body || !res.headers.get("content-type")?.includes("event-stream")) return res;
  const from = res.body.getReader();
  const body = new ReadableStream<Uint8Array>({
    async pull(to) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const silence = new Promise<never>((_, drop) => {
        timer = setTimeout(() => drop(new TypeError("network: the connection went silent")), SILENT_MS);
      });
      try {
        const { done, value } = await Promise.race([from.read(), silence]);
        if (done) to.close();
        else to.enqueue(value);
      } catch (e) {
        void from.cancel().catch(() => {});
        to.error(e);
      } finally {
        clearTimeout(timer);
      }
    },
    cancel: (why) => from.cancel(why),
  });
  return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
};
