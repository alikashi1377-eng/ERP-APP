import React, { useState } from "react";
import { Download, Smartphone, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export function PWAInstallButton({
  compact = false,
  className = "",
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // وقتی اپ به‌صورت نصب‌شده (Standalone) اجرا شده، دکمه نصب مخفی می‌شود
  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        aria-label="نصب اپلیکیشن روی دستگاه"
        title="نصب اپلیکیشن (حالت آفلاین موبایل و دسکتاپ)"
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#3F7D4C] hover:opacity-95 text-white text-xs font-semibold transition whitespace-nowrap shrink-0 ${
          compact ? "px-2.5 py-2" : "px-3 py-2"
        } ${className}`}
      >
        <Download size={13} className="shrink-0" />
        <span>{compact ? "نصب اپ" : "نصب اپلیکیشن (آفلاین)"}</span>
      </button>
    );
  }

  // راهنمای نصب برای آیفون (iOS Safari) یا مرورگرهایی که هنوز ایونت نصب را ارسال نکرده‌اند
  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          aria-label="راهنمای نصب روی آیفون"
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-white border border-[#DCE6D3] hover:bg-[#F7FBF4] text-[#002D1E] text-xs font-semibold transition whitespace-nowrap shrink-0 ${
            compact ? "px-2.5 py-2" : "px-3 py-2"
          } ${className}`}
        >
          <Smartphone size={13} className="text-[#3F7D4C] shrink-0" />
          <span>نصب روی گوشی</span>
        </button>

        {showGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            onClick={() => setShowGuide(false)}
          >
            <div
              role="dialog"
              aria-label="راهنمای نصب اپلیکیشن روی آیفون"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl bg-white border border-[#DCE6D3] p-5 shadow-xl space-y-3 text-right"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#002D1E]">
                  نصب نسخه آفلاین روی آیفون (iOS)
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="بستن"
                  className="p-1.5 rounded-lg border border-[#DCE6D3] text-[#445140]"
                >
                  <X size={14} />
                </button>
              </div>
              <ol className="text-xs text-[#445140] space-y-2 leading-6 list-decimal pr-4">
                <li>
                  در نوار پایین مرورگر سافاری روی دکمه <b>Share</b> (مربع با فلش رو به بالا) بزنید.
                </li>
                <li>
                  صفحه را کمی به پایین بکشید و گزینه <b>Add to Home Screen</b> را انتخاب کنید.
                </li>
                <li>
                  گزینه <b>Add</b> را بزنید تا آیکون سامانه با پشتیبانی کامل آفلاین به صفحه اصلی گوشی اضافه شود.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full rounded-xl bg-[#002D1E] text-white py-2.5 text-xs font-semibold"
              >
                متوجه شدم
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
