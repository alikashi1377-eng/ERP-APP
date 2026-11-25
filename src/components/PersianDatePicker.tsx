import React, { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import {
  PERSIAN_MONTHS,
  PERSIAN_WEEKDAYS_SHORT,
  formatIsoAsJalali,
  isoToJalali,
  jalaliMonthLength,
  jalaliMonthStartWeekday,
  jalaliToIso,
  toPersianDigits,
  todayJalali,
} from "../utils/jalali";
import { isoDaysFromNow } from "../utils/financeLogic";

export interface PersianDatePickerProps {
  valueIso: string;
  onChangeIso: (iso: string) => void;
  ariaLabel?: string;
  disabled?: boolean;
  quickPresetMode?: "past" | "future";
  className?: string;
}

/**
 * انتخابگر تاریخ تمام‌شمسی (جلالی) بومی بدون وابستگی خارجی
 * خروجی را به‌صورت استاندارد ISO (YYYY-MM-DD) نگه می‌دارد تا تمام منطق سرور و مرتب‌سازی دقیق بماند.
 */
export function PersianDatePicker({
  valueIso,
  onChangeIso,
  ariaLabel = "انتخاب تاریخ شمسی",
  disabled = false,
  quickPresetMode = "future",
  className = "",
}: PersianDatePickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const today = useMemo(() => todayJalali(), []);
  const selected = useMemo(
    () => isoToJalali(valueIso) || today,
    [valueIso, today]
  );

  const [viewYear, setViewYear] = useState(selected.jy);
  const [viewMonth, setViewMonth] = useState(selected.jm);

  useEffect(() => {
    if (open) {
      setViewYear(selected.jy);
      setViewMonth(selected.jm);
    }
  }, [open, selected.jy, selected.jm]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const daysInMonth = jalaliMonthLength(viewYear, viewMonth);
  const startOffset = jalaliMonthStartWeekday(viewYear, viewMonth);

  const cells: Array<number | null> = [];
  for (let i = 0; i < startOffset; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);

  const stepMonth = (delta: number) => {
    let nextM = viewMonth + delta;
    let nextY = viewYear;
    if (nextM > 12) {
      nextM = 1;
      nextY += 1;
    } else if (nextM < 1) {
      nextM = 12;
      nextY -= 1;
    }
    setViewYear(nextY);
    setViewMonth(nextM);
  };

  const pickDay = (jd: number) => {
    onChangeIso(jalaliToIso(viewYear, viewMonth, jd));
    setOpen(false);
  };

  const quickButtons =
    quickPresetMode === "past"
      ? [
          { label: "امروز", offset: 0 },
          { label: "دیروز", offset: -1 },
          { label: "پریروز", offset: -2 },
        ]
      : [
          { label: "امروز", offset: 0 },
          { label: "۷ روز بعد", offset: 7 },
          { label: "۱ ماه بعد", offset: 30 },
        ];

  return (
    <div ref={rootRef} className={`relative w-full ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs bg-white text-[#002D1E] flex items-center justify-between gap-2 hover:border-[#3F7D4C] transition disabled:opacity-60"
      >
        <span className="tabular-nums font-medium truncate">
          {formatIsoAsJalali(valueIso, true)}
        </span>
        <Calendar size={14} className="text-[#3F7D4C] shrink-0" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="تقویم شمسی"
          className="absolute right-0 mt-1.5 z-50 w-72 bg-white border border-[#DCE6D3] rounded-2xl shadow-xl p-3 space-y-2.5"
        >
          {/* هدر انتخاب ماه و سال شمسی */}
          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => stepMonth(-1)}
              aria-label="ماه قبل"
              className="w-8 h-8 rounded-lg border border-[#DCE6D3] flex items-center justify-center text-[#002D1E] hover:bg-[#F7FBF4]"
            >
              <ChevronRight size={15} />
            </button>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="انتخاب ماه شمسی"
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="border border-[#DCE6D3] rounded-lg px-2 py-1 text-xs font-bold text-[#002D1E] bg-[#F7FBF4]"
              >
                {PERSIAN_MONTHS.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                aria-label="انتخاب سال شمسی"
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="border border-[#DCE6D3] rounded-lg px-2 py-1 text-xs font-bold text-[#002D1E] bg-[#F7FBF4] tabular-nums"
              >
                {Array.from({ length: 7 }, (_, i) => today.jy - 2 + i).map((y) => (
                  <option key={y} value={y}>
                    {toPersianDigits(y)}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => stepMonth(1)}
              aria-label="ماه بعد"
              className="w-8 h-8 rounded-lg border border-[#DCE6D3] flex items-center justify-center text-[#002D1E] hover:bg-[#F7FBF4]"
            >
              <ChevronLeft size={15} />
            </button>
          </div>

          {/* ردیف روزهای هفته */}
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-[#6E7D66]">
            {PERSIAN_WEEKDAYS_SHORT.map((d) => (
              <div key={d} className="py-0.5">
                {d}
              </div>
            ))}
          </div>

          {/* شبکه روزهای ماه */}
          <div className="grid grid-cols-7 gap-1 text-center text-xs tabular-nums">
            {cells.map((day, idx) => {
              if (!day) return <div key={`e-${idx}`} />;
              const isSelected =
                selected.jy === viewYear &&
                selected.jm === viewMonth &&
                selected.jd === day;
              const isToday =
                today.jy === viewYear &&
                today.jm === viewMonth &&
                today.jd === day;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => pickDay(day)}
                  className={`h-8 rounded-lg font-medium transition ${
                    isSelected
                      ? "bg-[#002D1E] text-white font-bold"
                      : isToday
                      ? "bg-[#EAF6F3] text-[#002D1E] border border-[#3F7D4C] font-bold"
                      : "text-[#002D1E] hover:bg-[#F7FBF4]"
                  }`}
                >
                  {toPersianDigits(day)}
                </button>
              );
            })}
          </div>

          {/* میانبرهای سریع تاریخ */}
          <div className="pt-2 border-t border-[#DCE6D3] flex items-center gap-1.5">
            {quickButtons.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => {
                  onChangeIso(isoDaysFromNow(q.offset));
                  setOpen(false);
                }}
                className="flex-1 py-1.5 rounded-lg bg-[#F7FBF4] hover:bg-[#EAF6F3] border border-[#DCE6D3] text-[11px] font-semibold text-[#002D1E] whitespace-nowrap"
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
