"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, Image as ImageIcon } from "lucide-react";
import { useKeyboardInset } from "@/components/dialog";

/** Conversation column plus a dock that sits above the keyboard on iPhone. */
export function ChatBody({ children, dock }: { children: React.ReactNode; dock: React.ReactNode }) {
  const dockRef = useRef<HTMLDivElement>(null);
  const [dockH, setDockH] = useState(140);
  const inset = useKeyboardInset();
  useEffect(() => {
    const el = dockRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setDockH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <>
      <main className="px-safe mx-auto max-w-3xl pt-4" style={{ paddingBottom: dockH + 24 }}>
        {children}
      </main>
      <div ref={dockRef} className="dock-fade fixed inset-x-0 bottom-0 z-40 lg:left-[232px]" style={inset ? { transform: `translateY(-${inset}px)` } : undefined}>
        {dock}
      </div>
    </>
  );
}

/** Small idle reactor: the same language as the build sequence, at rest. */
export function EngineEmblem() {
  return (
    <div className="hud-in relative h-28 w-28">
      <svg viewBox="0 0 120 120" className="absolute inset-0 h-full w-full overflow-visible">
        <g className="hud-r1" style={{ transformOrigin: "60px 60px" }}>
          <circle cx="60" cy="60" r="56" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="0.6" />
          {Array.from({ length: 36 }, (_, i) => {
            const a = (i / 36) * Math.PI * 2;
            const long = i % 3 === 0;
            return <line key={i} x1={60 + Math.cos(a) * (long ? 50 : 52.5)} y1={60 + Math.sin(a) * (long ? 50 : 52.5)} x2={60 + Math.cos(a) * 56} y2={60 + Math.sin(a) * 56} stroke={long ? "rgba(255,51,85,0.75)" : "rgba(255,255,255,0.22)"} strokeWidth={long ? 1 : 0.5} />;
          })}
        </g>
        <g className="hud-r2" style={{ transformOrigin: "60px 60px" }}>
          <circle cx="60" cy="60" r="42" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="1" strokeDasharray="26 8 3 8" />
        </g>
        <g className="hud-r4" style={{ transformOrigin: "60px 60px" }}>
          <circle cx="60" cy="60" r="33" fill="none" stroke="#E4002B" strokeWidth="2" strokeLinecap="round" strokeDasharray="14 38" />
        </g>
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="engine-core h-9 w-9 rounded-full bg-red" />
      </div>
    </div>
  );
}

export function UserBubble({ text, attachments, previews }: { text: string; attachments: { name: string; kind: "image" | "pdf" | "text" }[]; previews?: (string | undefined)[] }) {
  return (
    <div className="msg-user flex justify-end">
      <div className="max-w-[86%]">
        {attachments.length > 0 && (
          <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
            {attachments.map((a, i) =>
              previews?.[i] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={a.name + i} src={previews[i]} alt={a.name} className="h-16 w-16 rounded-xl border border-white/10 object-cover" />
              ) : (
                <span key={a.name + i} className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-surface2 px-2 py-1 text-[12px] text-ink2">
                  {a.kind === "image" ? <ImageIcon size={13} /> : <FileText size={13} />}
                  <span className="max-w-[160px] truncate">{a.name}</span>
                </span>
              ),
            )}
          </div>
        )}
        <div className="whitespace-pre-wrap rounded-[20px] rounded-br-md bg-red/90 px-4 py-2.5 text-[15px] leading-relaxed text-white shadow-lg shadow-red/10">{text}</div>
      </div>
    </div>
  );
}
