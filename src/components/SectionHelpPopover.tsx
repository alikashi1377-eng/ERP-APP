import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { HelpCircle, X } from "lucide-react";

export interface SectionHelpPopoverProps {
  title: string;
  tips: string[];
  size?: "sm" | "md";
  className?: string;
}

/**
 * Minimal click-triggered help popover safe for both desktop and narrow mobile viewports (RTL).
 * Automatically clamps inside viewport edges and closes on outside click or Escape.
 */
export function SectionHelpPopover({
  title,
  tips,
  size = "md",
  className = "",
}: SectionHelpPopoverProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  const computePosition = () => {
    const btn = btnRef.current;
    if (!btn || typeof window === "undefined") return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const popWidth = Math.min(288, vw - margin * 2);
    // Align popover left edge with button left edge in RTL, clamped within viewport
    let left = rect.left;
    if (left + popWidth > vw - margin) {
      left = vw - margin - popWidth;
    }
    if (left < margin) {
      left = margin;
    }
    const estimatedHeight = popRef.current?.offsetHeight || 180;
    let top = rect.bottom + 8;
    if (top + estimatedHeight > vh - margin && rect.top - estimatedHeight - 8 > margin) {
      top = rect.top - estimatedHeight - 8;
    }
    setPos({ top, left, width: popWidth });
  };

  useLayoutEffect(() => {
    if (!open) return;
    computePosition();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        rootRef.current?.contains(target) ||
        popRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const handleViewportChange = () => computePosition();

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown, { passive: true });
    document.addEventListener("keydown", handleKey);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [open]);

  const btnDims = size === "sm" ? "w-7 h-7 rounded-lg" : "w-8 h-8 rounded-xl";

  return (
    <div ref={rootRef} className={`relative inline-flex items-center shrink-0 ${className}`}>
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={`راهنمای ${title}`}
        aria-expanded={open}
        title={`راهنمای ${title}`}
        className={`${btnDims} border flex items-center justify-center transition ${
          open
            ? "bg-[#002D1E] text-white border-[#002D1E]"
            : "bg-[#F7FBF4] text-[#002D1E] border-[#DCE6D3] hover:bg-white"
        }`}
      >
        <HelpCircle size={size === "sm" ? 14 : 15} />
      </button>

      {open && (
        <div
          ref={popRef}
          role="dialog"
          aria-label={`راهنمای ${title}`}
          onClick={(e) => e.stopPropagation()}
          style={
            pos
              ? {
                  position: "fixed",
                  top: pos.top,
                  left: pos.left,
                  width: pos.width,
                  zIndex: 80,
                }
              : {
                  position: "fixed",
                  top: 72,
                  left: 12,
                  width: 272,
                  zIndex: 80,
                }
          }
          className="bg-white border border-[#DCE6D3] rounded-2xl shadow-xl p-3 text-right"
        >
          <div className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-[#DCE6D3]">
            <span className="text-xs font-bold text-[#002D1E] flex items-center gap-1.5 min-w-0">
              <HelpCircle size={13} className="text-[#3F7D4C] shrink-0" />
              <span className="truncate">{title}</span>
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="بستن راهنما"
              className="w-6 h-6 rounded-lg border border-[#DCE6D3] flex items-center justify-center text-gray-500 hover:bg-gray-50 shrink-0"
            >
              <X size={12} />
            </button>
          </div>
          <ul className="space-y-1.5 text-[11px] text-[#445140] leading-5">
            {tips.map((tip, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#3F7D4C] mt-1.5 shrink-0" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
