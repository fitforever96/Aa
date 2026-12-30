"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** The real pages of the customer PDF: one large, the others a tap away. */
export function Paper({ pages, current, failed, onOpen }: { pages: string[]; /** False while a newer version is being made. */ current: boolean; failed: boolean; onOpen: (page: number) => void }) {
  const [at, setAt] = useState(0);
  const page = Math.min(at, Math.max(0, pages.length - 1));
  useEffect(() => setAt(page), [page]);
  if (!pages.length) return failed ? null : <div role="status" aria-label="The PDF is being made" className="psx-paper doc-skeleton relative aspect-[8.5/11] !bg-surface2" />;
  return (
    <div>
      <button type="button" className="psx-paper" onClick={() => onOpen(page)} aria-label={`Open page ${page + 1}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={pages[page]} alt={`Page ${page + 1}`} className={clsx("block w-full transition-opacity duration-300", !current && "opacity-40")} />
      </button>
      {pages.length > 1 && (
        <div className="psx-pager" role="group" aria-label="Pages">
          <button type="button" className="psx-icon" disabled={page === 0} onClick={() => setAt(page - 1)} aria-label="Previous page">
            <ChevronLeft size={17} />
          </button>
          <div className="psx-thumbs">
            {pages.map((src, i) => (
              <button key={i} type="button" aria-current={i === page ? "true" : undefined} onClick={() => setAt(i)} aria-label={`Show page ${i + 1}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" />
              </button>
            ))}
          </div>
          <button type="button" className="psx-icon" disabled={page === pages.length - 1} onClick={() => setAt(page + 1)} aria-label="Next page">
            <ChevronRight size={17} />
          </button>
          <span className="psx-dim num text-[12px]" aria-live="polite">
            Page {page + 1} of {pages.length}
          </span>
        </div>
      )}
    </div>
  );
}
