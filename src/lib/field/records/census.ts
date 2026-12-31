/**
 * The Census address service refuses a normal request from a web page. It answers only a script that a page loads from
 * there. That script never runs inside the app: it gets a hidden frame of its own, with an origin nobody shares. From
 * there it can't read the app, its storage or its keys, and may only load from the Census. What it hands over is text.
 * It is read as plain data here, and only the four values the app needs are taken from it.
 */
export const CENSUS = "geocoding.geo.census.gov";
const LONGEST = 200_000;

interface Match {
  matchedAddress: string;
  coordinates: { x: number; y: number };
}

const quoted = (value: string) => JSON.stringify(value).replace(/[<\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** The page inside the frame. Its rules allow this one script and the Census, nothing else. */
export function censusPage(url: string, id: string, home: string): string {
  return `<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${id}' https://${CENSUS}"><script nonce="${id}">
const say=(found)=>parent.postMessage(JSON.stringify({id:${quoted(id)},found}),${quoted(home)});
window.answer=(found)=>say(found??null);
const s=document.createElement("script");s.src=${quoted(url)};s.onerror=()=>say(null);document.head.append(s);
</script>`;
}

/** Takes what the app needs out of the answer, or nothing at all. */
export function readCensus(text: unknown, id: string): { result: { addressMatches: Match[] } } | undefined {
  if (typeof text !== "string" || text.length > LONGEST) return;
  try {
    const { id: from, found } = JSON.parse(text) as { id?: unknown; found?: { result?: { addressMatches?: unknown } } | null };
    const matches = found?.result?.addressMatches;
    if (from !== id || !Array.isArray(matches) || matches.length > 50) return;
    return {
      result: {
        addressMatches: matches.map((m: Partial<Match>) => {
          const x = m?.coordinates?.x, y = m?.coordinates?.y;
          if (typeof m?.matchedAddress !== "string" || m.matchedAddress.length > 200 || typeof x !== "number" || typeof y !== "number") throw new Error("another form");
          return { matchedAddress: m.matchedAddress, coordinates: { x, y } };
        }),
      },
    };
  } catch {
    return;
  }
}

export function askCensus(address: string, signal: AbortSignal | undefined, time = 12_000): Promise<{ result: { addressMatches: Match[] } }> {
  const url = `https://${CENSUS}/geocoder/locations/onelineaddress?${new URLSearchParams({ address, benchmark: "Public_AR_Current", format: "jsonp", callback: "answer" })}`;
  const id = crypto.randomUUID().replace(/-/g, "");
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const frame = document.createElement("iframe");
    const done = (finish: () => void) => {
      clearTimeout(clock);
      window.removeEventListener("message", heard);
      signal?.removeEventListener("abort", stop);
      frame.remove();
      finish();
    };
    const heard = (e: MessageEvent) => {
      if (e.source !== frame.contentWindow || e.origin !== "null") return;
      const answer = readCensus(e.data, id);
      done(() => (answer ? resolve(answer) : reject(new Error("The Census gave no usable answer"))));
    };
    const stop = () => done(() => reject(signal?.reason));
    const clock = setTimeout(() => done(() => reject(new DOMException("Too slow", "TimeoutError"))), time);
    window.addEventListener("message", heard);
    signal?.addEventListener("abort", stop, { once: true });
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.style.cssText = "position:absolute;width:0;height:0;border:0;visibility:hidden";
    frame.srcdoc = censusPage(url, id, location.origin);
    document.body.append(frame);
  });
}
