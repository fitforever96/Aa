import { fieldOn } from "@/lib/field/on";

/**
 * Lets a page hear of Back before the app's router does, so it can ask first. A window calls its listeners in the
 * order in which they came. This one comes with the shell, which is loaded before the router starts to listen.
 * Unless a page holds on, it does nothing.
 */
let held: ((e: PopStateEvent) => void) | null = null;
if (typeof window !== "undefined" && fieldOn()) window.addEventListener("popstate", (e) => held?.(e));

export function holdBack(f: (e: PopStateEvent) => void): () => void {
  held = f;
  return () => {
    if (held === f) held = null;
  };
}
