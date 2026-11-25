import React from "react";
import { toEnglishDigits } from "../utils/botehLogic";
import { formatNumericInputDisplay, formatTomanHint } from "../utils/jalali";

export interface FormattedNumberInputProps {
  value: string | number;
  onChangeValue: (rawDigits: string) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  id?: string;
  disabled?: boolean;
  showHint?: boolean;
  suffix?: string;
}

/**
 * ورودی عدد مالی با جداکننده سه‌رقمی خودکار حین تایپ، پشتیبانی از کیبورد فارسی و انگلیسی،
 * و نمایش راهنمای خوانا به حروف (مثلاً «۳۵ میلیون تومان») برای جلوگیری از خطای صفر.
 */
export function FormattedNumberInput({
  value,
  onChangeValue,
  placeholder,
  className = "",
  ariaLabel,
  id,
  disabled = false,
  showHint = true,
  suffix = "تومان",
}: FormattedNumberInputProps) {
  const digits = toEnglishDigits(String(value ?? "")).replace(/[^\d]/g, "");
  const display = formatNumericInputDisplay(digits);
  const numericValue = digits ? Number(digits) : 0;
  const hint = showHint && numericValue >= 1000 ? formatTomanHint(numericValue) : "";

  return (
    <div className="w-full">
      <div className="relative">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          dir="ltr"
          disabled={disabled}
          aria-label={ariaLabel}
          value={display}
          onChange={(e) => {
            const clean = toEnglishDigits(e.target.value).replace(/[^\d]/g, "");
            onChangeValue(clean);
          }}
          placeholder={placeholder}
          className={`w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs tabular-nums text-left bg-white disabled:opacity-60 ${
            suffix ? "pl-12" : ""
          } ${className}`}
        />
        {suffix && (
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-[#6E7D66] select-none">
            {suffix}
          </span>
        )}
      </div>
      {hint && (
        <div className="text-[10px] text-[#3F7D4C] mt-0.5 pr-1 leading-tight">
          {hint}
        </div>
      )}
    </div>
  );
}
