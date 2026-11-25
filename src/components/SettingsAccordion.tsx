import React, { useState } from "react";
import { ChevronDown, Lock, Unlock } from "lucide-react";
import { SectionHelpPopover } from "./SectionHelpPopover";

export interface SettingsAccordionProps {
  id?: string;
  title: string;
  summary?: string;
  icon: React.ReactNode;
  defaultOpen?: boolean;
  sensitive?: boolean;
  locked?: boolean;
  helpTitle?: string;
  helpTips?: string[];
  headerExtra?: React.ReactNode;
  onToggleOpen?: (nextOpen: boolean) => void;
  children: React.ReactNode;
}

/**
 * Collapsible settings card optimized for mobile touch ergonomics and clean desktop hierarchy.
 */
export function SettingsAccordion({
  id,
  title,
  summary,
  icon,
  defaultOpen = false,
  sensitive = false,
  locked,
  helpTitle,
  helpTips,
  headerExtra,
  onToggleOpen,
  children,
}: SettingsAccordionProps) {
  const [open, setOpen] = useState(defaultOpen);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    onToggleOpen?.(next);
  };

  return (
    <section
      id={id}
      className={`bg-white rounded-2xl border transition-colors ${
        sensitive && locked === false
          ? "border-amber-300"
          : "border-[#DCE6D3]"
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-3 sm:px-4">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className="flex-1 min-w-0 flex items-center gap-3 text-right min-h-[44px]"
        >
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              sensitive
                ? locked === false
                  ? "bg-amber-100 text-amber-800"
                  : "bg-[#F7FBF4] text-[#002D1E]"
                : "bg-[#EAF6F3] text-[#002D1E]"
            }`}
          >
            {icon}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="text-sm font-bold text-[#002D1E] leading-5 truncate">
                {title}
              </h3>
              {sensitive && (
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                    locked === false ? "text-amber-700" : "text-[#6E7D66]"
                  }`}
                >
                  {locked === false ? <Unlock size={11} /> : <Lock size={11} />}
                  {locked === false ? "قفل باز" : "محافظت‌شده"}
                </span>
              )}
            </div>
            {summary && (
              <div className="text-[11px] text-[#6E7D66] mt-0.5 truncate">
                {summary}
              </div>
            )}
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {headerExtra}
          {helpTips && helpTips.length > 0 && (
            <SectionHelpPopover
              title={helpTitle || title}
              tips={helpTips}
              size="sm"
            />
          )}
          <button
            type="button"
            onClick={toggle}
            aria-label={open ? `بستن بخش ${title}` : `باز کردن بخش ${title}`}
            className="w-8 h-8 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] hover:bg-white flex items-center justify-center text-[#445140] transition"
          >
            <ChevronDown
              size={15}
              className={`transition-transform duration-200 ${
                open ? "rotate-180" : ""
              }`}
            />
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-[#DCE6D3]/80 px-3.5 py-3.5 sm:px-4 sm:py-4 space-y-3.5">
          {children}
        </div>
      )}
    </section>
  );
}
