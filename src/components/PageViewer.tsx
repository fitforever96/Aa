"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, ZoomIn, ZoomOut } from "lucide-react";
import { useDialog } from "./dialog";

/** Full-screen pages, above everything else, exactly as the customer will see them. */
export function PageViewer({ pages, start = 0, title, onClose }: { pages: string[]; start?: number; title?: string; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const refs = useRef<(HTMLImageElement | null)[]>([]);
  const [zoom, setZoom] = useState(false);
  useDialog(true, onClose, root);
  useEffect(() => {
    if (start) refs.current[start]?.scrollIntoView({ block: "start" });
  }, [start]);
  const count = `${pages.length} ${pages.length === 1 ? "page" : "pages"}`;
  return createPortal(
    <div ref={root} tabIndex={-1} className="viewer-in fixed inset-0 z-[90] overflow-auto overscroll-contain bg-black/95 outline-none" role="dialog" aria-modal="true" aria-label={title ?? "Proposal pages"}>
      <div className="sticky left-0 top-0 z-10 flex w-full items-center gap-2 border-b border-white/10 bg-black/85 px-4 pb-2.5 backdrop-blur-md" style={{ paddingTop: "max(10px, env(safe-area-inset-top))" }}>
        <span className="min-w-0 flex-1">
          {title && <span className="block truncate text-[13.5px] font-semibold text-white">{title}</span>}
          <span className="hud-mono block text-[10px] uppercase text-white/60">{count}</span>
        </span>
        <button className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white" onClick={() => setZoom(!zoom)} aria-label={zoom ? "Fit to width" : "Zoom in"} aria-pressed={zoom}>
          {zoom ? <ZoomOut size={20} /> : <ZoomIn size={20} />}
        </button>
        <button className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white" onClick={onClose} aria-label="Close">
          <X size={20} />
        </button>
      </div>
      <div className="mx-auto space-y-3 px-3 pt-3" style={{ width: zoom ? "190%" : "100%", maxWidth: zoom ? 1500 : 700, paddingBottom: "max(32px, env(safe-area-inset-bottom))" }}>
        {pages.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={i} ref={(el) => void (refs.current[i] = el)} src={src} alt={`Page ${i + 1} of ${pages.length}`} className="doc-page block w-full scroll-mt-20 rounded-md bg-white shadow-2xl" style={{ animationDelay: `${i * 70}ms` }} />
        ))}
      </div>
    </div>,
    document.body,
  );
}
