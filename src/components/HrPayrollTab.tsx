import React, { useEffect, useMemo, useState } from "react";
import {
  Banknote,
  Sliders,
  FileSpreadsheet,
  Printer,
  Pencil,
  X,
  ChevronDown,
  ChevronUp,
  Info,
  TrendingUp,
  TrendingDown,
  CheckCircle2,
  AlertTriangle,
  ArrowLeftRight,
  Wallet,
} from "lucide-react";
import { HrStateData } from "../utils/hrLogic";
import {
  PayrollSettings,
  DEFAULT_PAYROLL_SETTINGS,
  EmployeePayrollOverride,
  EmployeePayslipDraft,
  PayMode,
  computePayrollDrafts,
  resolvePayrollSettings,
} from "../utils/payrollLogic";
import { formatToman } from "../utils/financeLogic";
import { toEnglishDigits } from "../utils/botehLogic";
import { SectionHelpPopover } from "./SectionHelpPopover";
import { FormattedNumberInput } from "./FormattedNumberInput";

interface HrPayrollTabProps {
  hrData: HrStateData;
  brandName: string;
  canManage: boolean;
  context?: "hr" | "finance";
  onSyncPayrollToPnl?: (totalNetPayable: number, monthLabel: string) => void;
  onOpenInFinance?: () => void;
  onTotalChange?: (totalNetPayable: number) => void;
}

const STORAGE_KEY_SETTINGS = "boteh-hr-payroll-settings-v1";
const STORAGE_KEY_OVERRIDES = "boteh-hr-payroll-overrides-v1";

function loadSettings(): PayrollSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    return resolvePayrollSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return resolvePayrollSettings(null);
  }
}

function loadOverrides(): Record<string, EmployeePayrollOverride> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_OVERRIDES);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function HrPayrollTab({
  hrData,
  brandName,
  canManage,
  context = "hr",
  onSyncPayrollToPnl,
  onOpenInFinance,
  onTotalChange,
}: HrPayrollTabProps) {
  const [settings, setSettings] = useState<PayrollSettings>(loadSettings);
  const [overrides, setOverrides] =
    useState<Record<string, EmployeePayrollOverride>>(loadOverrides);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [selectedSlip, setSelectedSlip] = useState<EmployeePayslipDraft | null>(
    null
  );
  const [editingEmpId, setEditingEmpId] = useState<string | null>(null);
  const [ovDraft, setOvDraft] = useState<{
    payMode: PayMode;
    fixedMonthlySalary: string;
    hourlyRate: string;
    manualBonus: string;
    manualDeduction: string;
    note: string;
  }>({
    payMode: "fixed",
    fixedMonthlySalary: "",
    hourlyRate: "",
    manualBonus: "",
    manualDeduction: "",
    note: "",
  });

  const payroll = useMemo(
    () => computePayrollDrafts(hrData, settings, overrides),
    [hrData, settings, overrides]
  );

  useEffect(() => {
    onTotalChange?.(payroll.totalNetPayable);
  }, [payroll.totalNetPayable, onTotalChange]);

  const allExpanded =
    payroll.drafts.length > 0 &&
    payroll.drafts.every((d) => Boolean(expandedIds[d.employee.id]));

  const toggleAllExpanded = () => {
    if (allExpanded) {
      setExpandedIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const d of payroll.drafts) next[d.employee.id] = true;
      setExpandedIds(next);
    }
  };

  const toggleEmployee = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const updateSettings = (patch: Partial<PayrollSettings>) => {
    const next = resolvePayrollSettings({ ...settings, ...patch });
    setSettings(next);
    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const updateTier = (
    idx: number,
    patch: Partial<{ minScore: number; percent: number; label: string }>
  ) => {
    const nextTiers = settings.kpiTiers.map((t, i) =>
      i === idx ? { ...t, ...patch } : t
    );
    updateSettings({ kpiTiers: nextTiers });
  };

  const openOverrideEditor = (d: EmployeePayslipDraft) => {
    const cur = overrides[d.employee.id] || {};
    setEditingEmpId(d.employee.id);
    setOvDraft({
      payMode: cur.payMode || settings.defaultPayMode,
      fixedMonthlySalary: cur.fixedMonthlySalary
        ? String(cur.fixedMonthlySalary)
        : "",
      hourlyRate: cur.hourlyRate ? String(cur.hourlyRate) : "",
      manualBonus: cur.manualBonus ? String(cur.manualBonus) : "",
      manualDeduction: cur.manualDeduction ? String(cur.manualDeduction) : "",
      note: cur.note || "",
    });
  };

  const saveOverride = () => {
    if (!editingEmpId) return;
    const cleanNum = (s: string) => {
      const n = Number(toEnglishDigits(s).replace(/[^\d]/g, ""));
      return n > 0 ? n : undefined;
    };
    const next: Record<string, EmployeePayrollOverride> = {
      ...overrides,
      [editingEmpId]: {
        payMode: ovDraft.payMode,
        fixedMonthlySalary: cleanNum(ovDraft.fixedMonthlySalary),
        hourlyRate: cleanNum(ovDraft.hourlyRate),
        manualBonus: cleanNum(ovDraft.manualBonus),
        manualDeduction: cleanNum(ovDraft.manualDeduction),
        note: ovDraft.note.trim() || undefined,
      },
    };
    setOverrides(next);
    try {
      localStorage.setItem(STORAGE_KEY_OVERRIDES, JSON.stringify(next));
    } catch {
      // ignore
    }
    setEditingEmpId(null);
  };

  const exportCsv = () => {
    const headers = [
      "نام پرسنل",
      "سمت",
      "نوع قرارداد",
      "حقوق ثابت ماهانه",
      "ساعت ماهانه",
      "اضافه‌کاری (ساعت)",
      "امتیاز KPI",
      "حقوق پایه",
      "اضافه‌کاری (تومان)",
      "پاداش KPI و تشویقی",
      "کسورات انضباطی و دستی",
      "خالص پرداختی (تومان)",
    ];
    const rows = payroll.drafts.map((d) => [
      d.employee.name,
      d.employee.roleTitle,
      d.payMode === "fixed" ? "حقوق ثابت ماهانه" : "ساعتی",
      d.payMode === "fixed" ? d.fixedMonthlySalary : 0,
      d.monthlyHours,
      d.overtimeHours,
      d.kpiScore,
      d.basePay,
      d.overtimePay,
      d.kpiBonusAmount + d.manualBonus,
      d.disciplineDeduction + d.manualDeduction,
      d.netPayable,
    ]);
    const csv =
      "\uFEFF" +
      [headers, ...rows]
        .map((r) =>
          r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")
        )
        .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `payroll-${settings.monthLabel || "boteh"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const editingDraft = editingEmpId
    ? payroll.drafts.find((d) => d.employee.id === editingEmpId)
    : null;

  return (
    <div className="space-y-3">
      {/* هدر اصلی و خلاصه حقوق */}
      <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Banknote size={18} className="text-[#3F7D4C] shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-[#002D1E] truncate">
              محاسبه حقوق ثابت، اضافه‌کاری و پاداش عملکرد ({settings.monthLabel})
            </h2>
            <SectionHelpPopover
              title="فرمول محاسبه حقوق و KPI"
              size="sm"
              tips={[
                "برای هر نفر می‌توانید «حقوق ثابت ماهانه» یا «محاسبه ساعتی» تعیین کنید. در حالت حقوق ثابت، ساعات مازاد بر سقف ماهانه به‌صورت خودکار به‌عنوان اضافه‌کاری حساب می‌شود.",
                "عملکرد خوب (امتیاز KPI بالاتر، تکمیل چک‌لیست و تشویق) درصد بیشتری از سقف پاداش را باز می‌کند و عملکرد بد (تأخیر، غیبت، اخطار یا افت KPI زیر حد نصاب) طبق قوانین قابل تنظیم از حقوق کسر می‌شود.",
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setGuideOpen((v) => !v)}
              aria-expanded={guideOpen}
              className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                guideOpen
                  ? "bg-[#EAF6F3] border-[#3F7D4C] text-[#002D1E]"
                  : "bg-white border-[#DCE6D3] text-[#445140]"
              }`}
            >
              <Info size={13} />
              <span>تأثیر عملکرد روی حقوق</span>
              {guideOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                aria-expanded={settingsOpen}
                className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                  settingsOpen
                    ? "bg-[#002D1E] border-[#002D1E] text-white"
                    : "bg-[#F7FBF4] border-[#DCE6D3] text-[#002D1E]"
                }`}
              >
                <Sliders size={13} />
                <span>نرخ‌ها و قوانین</span>
                {settingsOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
            )}
            {context === "finance" && canManage && onSyncPayrollToPnl && (
              <button
                type="button"
                onClick={() =>
                  onSyncPayrollToPnl(payroll.totalNetPayable, settings.monthLabel)
                }
                className="h-9 px-3 rounded-xl bg-[#3F7D4C] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ArrowLeftRight size={13} />
                <span>ثبت در سود و زیان</span>
              </button>
            )}
            {context === "hr" && onOpenInFinance && (
              <button
                type="button"
                onClick={onOpenInFinance}
                className="h-9 px-3 rounded-xl bg-[#EAF6F3] border border-[#3F7D4C] text-[#002D1E] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Wallet size={13} className="text-[#3F7D4C]" />
                <span>مدیریت پرداخت در مالی</span>
              </button>
            )}
            <button
              type="button"
              onClick={exportCsv}
              className="h-9 px-3 rounded-xl bg-[#002D1E] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet size={13} />
              <span>خروجی اکسل</span>
            </button>
          </div>
        </div>

        {/* آکاردئون توضیح شفاف تأثیر عملکرد خوب و بد روی حقوق */}
        {guideOpen && (
          <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-3.5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[#002D1E]">
                نحوهٔ اثرگذاری عملکرد خوب و بد بر حقوق (کاملاً قابل تنظیم)
              </div>
              {canManage && !settingsOpen && (
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="text-[11px] font-semibold text-[#3F7D4C] underline whitespace-nowrap"
                >
                  تغییر این قوانین در تنظیمات
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* ستون عملکرد خوب */}
              <div className="rounded-xl bg-white border border-[#DCE6D3] p-3 space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-[#3F7D4C]">
                  <TrendingUp size={14} className="shrink-0" />
                  <span>عملکرد خوب ← افزایش حقوق و پاداش KPI</span>
                </div>
                <p className="text-[11px] text-[#445140] leading-5">
                  امتیاز پایه هر فرد <b>۷۵</b> است. تکمیل چک‌لیست شب (تا +۱۲ امتیاز)، انجام
                  وظایف روزانه (تا +۱۰) و ثبت تشویق در پرونده امتیاز KPI را تا <b>۱۰۰</b> بالا
                  می‌برد و سهم پاداش ماهانه (سقف{" "}
                  <b className="tabular-nums">{formatToman(settings.kpiMaxBonus)} ت</b>) را
                  پلکانی آزاد می‌کند:
                </p>
                <div className="divide-y divide-[#DCE6D3]/70 text-[11px] tabular-nums">
                  {settings.kpiTiers.map((tier, idx) => (
                    <div
                      key={idx}
                      className="py-1.5 flex items-center justify-between gap-2"
                    >
                      <span className="text-[#002D1E] font-medium">
                        {tier.label} (امتیاز {tier.minScore} به بالا)
                      </span>
                      <span className="font-bold text-[#3F7D4C]">
                        {tier.percent}٪ ({formatToman((settings.kpiMaxBonus * tier.percent) / 100)} ت)
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* ستون عملکرد بد */}
              <div className="rounded-xl bg-white border border-[#DCE6D3] p-3 space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-red-600">
                  <TrendingDown size={14} className="shrink-0" />
                  <span>عملکرد بد ← کاهش امتیاز، حذف پاداش یا کسر حقوق</span>
                </div>
                <ul className="space-y-1.5 text-[11px] text-[#445140] leading-5 pr-4 list-disc">
                  <li>
                    <b>تذکر تأخیر:</b> علاوه بر کسر ۳ امتیاز KPI، بابت هر مورد{" "}
                    <b className="tabular-nums text-red-600">
                      {formatToman(settings.delayPenaltyPerNotice)} تومان
                    </b>{" "}
                    کسر می‌شود.
                  </li>
                  <li>
                    <b>اخطار غیبت:</b> علاوه بر کسر امتیاز، بابت هر مورد{" "}
                    <b className="tabular-nums text-red-600">
                      {formatToman(settings.absencePenaltyPerWarning)} تومان
                    </b>{" "}
                    کسر می‌شود.
                  </li>
                  <li>
                    <b>اثر اخطار انضباطی بر پاداش:</b>{" "}
                    {settings.blockKpiBonusOnWarning ? (
                      <span className="text-red-600 font-semibold">
                        فعال — در صورت ثبت اخطار، پاداش KPI ماه معلق می‌شود.
                      </span>
                    ) : (
                      <span className="text-[#3F7D4C] font-semibold">
                        غیرفعال — پاداش فقط بر اساس عدد KPI محاسبه می‌شود.
                      </span>
                    )}
                  </li>
                  <li>
                    <b>افت KPI زیر {settings.lowKpiThreshold}:</b> پاداش KPI صفر می‌شود
                    {settings.lowKpiPenalty > 0
                      ? ` و مبلغ ${formatToman(settings.lowKpiPenalty)} تومان جریمه عملکرد ضعیف کسر می‌گردد.`
                      : " (جریمه نقدی اضافه روی ۰ تومان تنظیم شده است)."}
                  </li>
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* آکاردئون تنظیمات حقوق ثابت، ساعتی و قوانین عملکرد */}
        {settingsOpen && canManage && (
          <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-3.5 space-y-4 text-xs">
            <div className="space-y-2.5">
              <div className="font-bold text-[#002D1E]">
                ۱. پایه حقوق ثابت و نرخ ساعتی پیش‌فرض
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div>
                  <label className="text-[11px] text-[#6E7D66] block mb-1">
                    روش محاسبه پیش‌فرض پرسنل
                  </label>
                  <select
                    aria-label="روش محاسبه پیش‌فرض حقوق"
                    value={settings.defaultPayMode}
                    onChange={(e) =>
                      updateSettings({ defaultPayMode: e.target.value as PayMode })
                    }
                    className="w-full border border-[#DCE6D3] rounded-xl px-2.5 py-2 bg-white text-xs font-semibold text-[#002D1E]"
                  >
                    <option value="fixed">حقوق ثابت ماهانه + اضافه‌کاری</option>
                    <option value="hourly">محاسبه ساعتی بر اساس شیفت</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-[#6E7D66] block mb-1">
                    حقوق ثابت ماهانه پیش‌فرض
                  </label>
                  <FormattedNumberInput
                    ariaLabel="حقوق ثابت ماهانه پیش‌فرض"
                    value={settings.defaultFixedMonthlySalary}
                    onChangeValue={(v) =>
                      updateSettings({ defaultFixedMonthlySalary: Number(v) || 0 })
                    }
                    placeholder="14,500,000"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#6E7D66] block mb-1">
                    نرخ پایه ساعتی (حالت ساعتی)
                  </label>
                  <FormattedNumberInput
                    ariaLabel="نرخ پایه ساعتی"
                    value={settings.baseHourlyRate}
                    onChangeValue={(v) =>
                      updateSettings({ baseHourlyRate: Number(v) || 0 })
                    }
                    placeholder="95,000"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      سقف ساعت عادی
                    </label>
                    <input
                      inputMode="numeric"
                      value={settings.standardMonthlyHours}
                      onChange={(e) =>
                        updateSettings({
                          standardMonthlyHours: Math.max(
                            40,
                            Number(toEnglishDigits(e.target.value).replace(/[^\d]/g, "")) || 176
                          ),
                        })
                      }
                      className="w-full border border-[#DCE6D3] rounded-xl px-2.5 py-2 bg-white text-xs tabular-nums text-center"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      ضریب اضافه‌کاری
                    </label>
                    <input
                      inputMode="decimal"
                      value={settings.overtimeMultiplier}
                      onChange={(e) =>
                        updateSettings({
                          overtimeMultiplier: Math.max(
                            1,
                            Number(toEnglishDigits(e.target.value)) || 1.4
                          ),
                        })
                      }
                      className="w-full border border-[#DCE6D3] rounded-xl px-2.5 py-2 bg-white text-xs tabular-nums text-center"
                    />
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] text-[#6E7D66] block mb-1">
                    عنوان ماه فیش حقوقی
                  </label>
                  <input
                    value={settings.monthLabel}
                    onChange={(e) => updateSettings({ monthLabel: e.target.value })}
                    className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#6E7D66] block mb-1">
                    سقف پاداش KPI ماهانه (عملکرد عالی)
                  </label>
                  <FormattedNumberInput
                    ariaLabel="سقف پاداش KPI ماهانه"
                    value={settings.kpiMaxBonus}
                    onChangeValue={(v) =>
                      updateSettings({ kpiMaxBonus: Number(v) || 0 })
                    }
                    placeholder="3,500,000"
                  />
                </div>
              </div>
            </div>

            {/* ۲. تنظیم پله‌های پاداش عملکرد خوب */}
            <div className="pt-3 border-t border-[#DCE6D3] space-y-2">
              <div className="font-bold text-[#002D1E]">
                ۲. پله‌های پاداش عملکرد خوب (KPI)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {settings.kpiTiers.map((tier, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl bg-white border border-[#DCE6D3] p-2.5 space-y-1.5"
                  >
                    <div className="text-[11px] font-bold text-[#002D1E] truncate">
                      {tier.label}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className="text-[10px] text-[#6E7D66]">حداقل KPI</label>
                        <input
                          inputMode="numeric"
                          aria-label={`حداقل امتیاز ${tier.label}`}
                          value={tier.minScore}
                          onChange={(e) =>
                            updateTier(idx, {
                              minScore: Math.min(
                                100,
                                Number(toEnglishDigits(e.target.value).replace(/[^\d]/g, "")) || 0
                              ),
                            })
                          }
                          className="mt-0.5 w-full border border-[#DCE6D3] rounded-lg px-2 py-1 text-xs tabular-nums text-center"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-[#6E7D66]">درصد پاداش</label>
                        <input
                          inputMode="numeric"
                          aria-label={`درصد پاداش ${tier.label}`}
                          value={tier.percent}
                          onChange={(e) =>
                            updateTier(idx, {
                              percent: Math.min(
                                150,
                                Number(toEnglishDigits(e.target.value).replace(/[^\d]/g, "")) || 0
                              ),
                            })
                          }
                          className="mt-0.5 w-full border border-[#DCE6D3] rounded-lg px-2 py-1 text-xs tabular-nums text-center"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* ۳. تنظیم جرایم عملکرد بد و انضباطی */}
            <div className="pt-3 border-t border-[#DCE6D3] space-y-2.5">
              <div className="font-bold text-[#002D1E]">
                ۳. قوانین عملکرد ضعیف، تأخیر و غیبت
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div>
                  <label className="text-[11px] text-[#6E7D66] block mb-1">
                    کسر بابت هر تذکر تأخیر
                  </label>
                  <FormattedNumberInput
                    ariaLabel="جریمه هر تذکر تأخیر"
                    value={settings.delayPenaltyPerNotice}
                    onChangeValue={(v) =>
                      updateSettings({ delayPenaltyPerNotice: Number(v) || 0 })
                    }
                    placeholder="250,000"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#6E7D66] block mb-1">
                    کسر بابت هر اخطار غیبت
                  </label>
                  <FormattedNumberInput
                    ariaLabel="جریمه هر اخطار غیبت"
                    value={settings.absencePenaltyPerWarning}
                    onChangeValue={(v) =>
                      updateSettings({ absencePenaltyPerWarning: Number(v) || 0 })
                    }
                    placeholder="900,000"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#6E7D66] block mb-1">
                    مرز امتیاز عملکرد ضعیف (زیر این عدد)
                  </label>
                  <input
                    inputMode="numeric"
                    aria-label="مرز امتیاز عملکرد ضعیف"
                    value={settings.lowKpiThreshold}
                    onChange={(e) =>
                      updateSettings({
                        lowKpiThreshold: Math.min(
                          90,
                          Number(toEnglishDigits(e.target.value).replace(/[^\d]/g, "")) || 0
                        ),
                      })
                    }
                    className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 bg-white text-xs tabular-nums text-center"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#6E7D66] block mb-1">
                    جریمه نقدی عملکرد ضعیف (۰ = بدون کسر)
                  </label>
                  <FormattedNumberInput
                    ariaLabel="جریمه نقدی عملکرد ضعیف"
                    value={settings.lowKpiPenalty}
                    onChangeValue={(v) =>
                      updateSettings({ lowKpiPenalty: Number(v) || 0 })
                    }
                    placeholder="500,000"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-[#002D1E] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={settings.blockKpiBonusOnWarning}
                  onChange={(e) =>
                    updateSettings({ blockKpiBonusOnWarning: e.target.checked })
                  }
                  className="rounded border-[#DCE6D3] accent-[#002D1E]"
                />
                <span>
                  در صورت ثبت اخطار انضباطی برای فرد در ماه جاری، پاداش KPI به‌طور خودکار تعلیق شود
                </span>
              </label>
            </div>
          </div>
        )}

        {/* کارت‌های جمع کل حقوق */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-3">
            <div className="text-[11px] text-[#6E7D66]">جمع خالص پرداختی ماه</div>
            <div className="text-sm sm:text-base font-bold text-[#002D1E] tabular-nums mt-1">
              {formatToman(payroll.totalNetPayable)} ت
            </div>
            <div className="text-[10px] text-[#6E7D66] mt-0.5 tabular-nums">
              حقوق پایه/ثابت: {formatToman(payroll.totalBasePay)} ت
            </div>
          </div>
          <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-3">
            <div className="text-[11px] text-[#6E7D66]">جمع اضافه‌کاری</div>
            <div className="text-sm sm:text-base font-bold text-[#002D1E] tabular-nums mt-1">
              {formatToman(payroll.totalOvertimePay)} ت
            </div>
          </div>
          <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-3">
            <div className="text-[11px] text-[#6E7D66]">جمع پاداش KPI و تشویقی</div>
            <div className="text-sm sm:text-base font-bold text-[#3F7D4C] tabular-nums mt-1">
              +{formatToman(payroll.totalKpiBonus)} ت
            </div>
          </div>
          <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-3">
            <div className="text-[11px] text-[#6E7D66]">جمع کسورات و جرایم</div>
            <div className="text-sm sm:text-base font-bold text-orange-700 tabular-nums mt-1">
              {formatToman(payroll.totalDeductions)} ت
            </div>
          </div>
        </div>
      </div>

      {/* لیست آکاردئونی پرسنل (دسکتاپ و موبایل یکپارچه، خوانا و مرتب) */}
      <div className="bg-white border border-[#DCE6D3] rounded-2xl overflow-hidden">
        <div className="px-4 py-2.5 bg-[#F7FBF4] border-b border-[#DCE6D3] flex items-center justify-between gap-2">
          <div className="text-xs font-bold text-[#002D1E]">
            فیش حقوقی پرسنل ({payroll.drafts.length} نفر — روی نام هر فرد بزنید)
          </div>
          <button
            type="button"
            onClick={toggleAllExpanded}
            className="text-[11px] font-semibold text-[#3F7D4C] hover:text-[#002D1E] whitespace-nowrap"
          >
            {allExpanded ? "بستن همه" : "باز کردن همه"}
          </button>
        </div>

        <div className="divide-y divide-[#DCE6D3]">
          {payroll.drafts.map((d) => {
            const isOpen = Boolean(expandedIds[d.employee.id]);
            const totalBonus = d.kpiBonusAmount + d.manualBonus;
            const totalDeduction = d.disciplineDeduction + d.manualDeduction;
            return (
              <div key={d.employee.id}>
                {/* ردیف خلاصه آکاردئون */}
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleEmployee(d.employee.id)}
                  className="w-full text-right px-3.5 sm:px-4 py-3 hover:bg-[#F7FBF4]/70 transition flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-xs sm:text-sm font-bold text-[#002D1E]">
                        {d.employee.name}
                      </span>
                      <span className="text-[#6E7D66] text-xs" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[11px] text-[#6E7D66] truncate">
                        {d.employee.roleTitle}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#6E7D66] tabular-nums">
                      <span>
                        {d.payMode === "fixed"
                          ? `حقوق ثابت: ${formatToman(d.fixedMonthlySalary)} ت`
                          : `ساعتی: ${formatToman(d.hourlyRate)} ت`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        KPI:{" "}
                        <b
                          className={
                            d.kpiScore >= 85
                              ? "text-[#3F7D4C]"
                              : d.kpiScore < settings.lowKpiThreshold
                              ? "text-red-600"
                              : "text-[#002D1E]"
                          }
                        >
                          {d.kpiScore}/۱۰۰
                        </b>
                      </span>
                      {d.overtimeHours > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>+{d.overtimeHours} ساعت اضافه</span>
                        </>
                      )}
                      {totalDeduction > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-red-600">
                            کسورات: {formatToman(totalDeduction)} ت
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="text-left tabular-nums">
                      <div className="text-xs sm:text-sm font-bold text-[#002D1E]">
                        {formatToman(d.netPayable)} ت
                      </div>
                      <div className="text-[10px] text-[#3F7D4C]">
                        {totalBonus > 0 ? `+${formatToman(totalBonus)} پاداش` : "خالص ماه"}
                      </div>
                    </div>
                    <span className="w-7 h-7 rounded-lg bg-[#F7FBF4] border border-[#DCE6D3] flex items-center justify-center text-[#445140]">
                      {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </span>
                  </div>
                </button>

                {/* جزئیات بازشده هر فرد */}
                {isOpen && (
                  <div className="px-3.5 sm:px-4 pb-4 pt-1 bg-[#F7FBF4]/50 border-t border-[#DCE6D3]/60 space-y-3">
                    {/* ردیف ۴ بخش حقوقی */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs tabular-nums">
                      <div className="rounded-xl bg-white border border-[#DCE6D3] p-2.5">
                        <div className="text-[10px] text-[#6E7D66]">
                          {d.payMode === "fixed"
                            ? "حقوق ثابت ماهانه"
                            : `پایه ساعتی (${d.regularHours} ساعت)`}
                        </div>
                        <div className="font-bold text-[#002D1E] mt-1">
                          {formatToman(d.basePay)} ت
                        </div>
                        <div className="text-[10px] text-[#6E7D66] mt-0.5">
                          کارکرد ماهانه: {d.monthlyHours} ساعت ({d.weeklyHours} س/هفته)
                        </div>
                      </div>

                      <div className="rounded-xl bg-white border border-[#DCE6D3] p-2.5">
                        <div className="text-[10px] text-[#6E7D66]">
                          اضافه‌کاری ({d.overtimeHours} ساعت)
                        </div>
                        <div className="font-bold text-[#002D1E] mt-1">
                          +{formatToman(d.overtimePay)} ت
                        </div>
                        <div className="text-[10px] text-[#6E7D66] mt-0.5">
                          نرخ پایه ساعت: {formatToman(d.hourlyRate)} ت × {settings.overtimeMultiplier}
                        </div>
                      </div>

                      <div className="rounded-xl bg-white border border-[#DCE6D3] p-2.5">
                        <div className="text-[10px] text-[#6E7D66]">
                          پاداش عملکرد KPI و تشویقی
                        </div>
                        <div className="font-bold text-[#3F7D4C] mt-1">
                          +{formatToman(totalBonus)} ت
                        </div>
                        <div className="text-[10px] text-[#6E7D66] mt-0.5">
                          {d.kpiTierLabel}
                          {d.manualBonus > 0 ? ` + ${formatToman(d.manualBonus)} دستی` : ""}
                        </div>
                      </div>

                      <div className="rounded-xl bg-white border border-[#DCE6D3] p-2.5">
                        <div className="text-[10px] text-[#6E7D66]">
                          کسورات انضباطی و مساعده
                        </div>
                        <div
                          className={`font-bold mt-1 ${
                            totalDeduction > 0 ? "text-red-600" : "text-[#3F7D4C]"
                          }`}
                        >
                          {totalDeduction > 0 ? `-${formatToman(totalDeduction)} ت` : "۰ تومان"}
                        </div>
                        <div className="text-[10px] text-[#6E7D66] mt-0.5">
                          {d.delayCount} تأخیر · {d.absenceCount} غیبت
                          {d.lowKpiPenaltyAmount > 0 ? " · کسر KPI پایین" : ""}
                          {d.manualDeduction > 0 ? ` · ${formatToman(d.manualDeduction)} مساعده` : ""}
                        </div>
                      </div>
                    </div>

                    {/* توضیح شفاف اثر عملکرد روی این شخص */}
                    <div
                      className={`rounded-xl border px-3 py-2 text-[11px] flex items-start gap-2 ${
                        d.disciplineDeduction > 0 || d.kpiBonusPercent === 0
                          ? "bg-amber-50 border-amber-200 text-amber-950"
                          : "bg-white border-[#DCE6D3] text-[#445140]"
                      }`}
                    >
                      {d.disciplineDeduction > 0 || d.kpiBonusPercent === 0 ? (
                        <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-700" />
                      ) : (
                        <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-[#3F7D4C]" />
                      )}
                      <div className="min-w-0 leading-5">
                        <span className="font-bold">تأثیر عملکرد این ماه: </span>
                        <span>{d.performanceImpactNote}</span>
                        {d.note && (
                          <span className="block text-[#6E7D66] mt-0.5">
                            یادداشت مدیر: {d.note}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* دکمه‌های عملیات فرد */}
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => openOverrideEditor(d)}
                          className="h-9 px-3.5 rounded-xl border border-[#DCE6D3] bg-white text-[#002D1E] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Pencil size={13} />
                          <span>تنظیم حقوق ثابت / پورسانت فرد</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedSlip(d)}
                        className="h-9 px-4 rounded-xl bg-[#002D1E] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Printer size={13} />
                        <span>مشاهده و چاپ فیش حقوقی</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* مودال پیش‌نمایش و چاپ فیش حقوقی */}
      {selectedSlip && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setSelectedSlip(null)}
        >
          <div
            role="dialog"
            aria-label="پیش‌نویس فیش حقوقی"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#DCE6D3] rounded-2xl p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#DCE6D3] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#002D1E]">
                  پیش‌نویس فیش حقوقی — {brandName}
                </h3>
                <div className="text-[11px] text-[#6E7D66]">
                  {selectedSlip.employee.name} · {selectedSlip.employee.roleTitle} ·{" "}
                  {settings.monthLabel}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSlip(null)}
                aria-label="بستن"
                className="p-1.5 rounded-lg border border-[#DCE6D3]"
              >
                <X size={14} />
              </button>
            </div>

            <div className="space-y-2 text-xs tabular-nums">
              <div className="flex justify-between py-1 border-b border-[#DCE6D3]/60">
                <span className="text-[#6E7D66]">
                  {selectedSlip.payMode === "fixed"
                    ? "حقوق ثابت ماهانه"
                    : `کارکرد عادی (${selectedSlip.regularHours} ساعت × ${formatToman(selectedSlip.hourlyRate)})`}
                </span>
                <span className="font-semibold text-[#002D1E]">
                  {formatToman(selectedSlip.basePay)} ت
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#DCE6D3]/60">
                <span className="text-[#6E7D66]">
                  اضافه‌کاری ({selectedSlip.overtimeHours} ساعت × ضریب {settings.overtimeMultiplier})
                </span>
                <span className="font-semibold text-[#002D1E]">
                  {formatToman(selectedSlip.overtimePay)} ت
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#DCE6D3]/60">
                <span className="text-[#6E7D66]">
                  پاداش KPI (امتیاز {selectedSlip.kpiScore} — {selectedSlip.kpiTierLabel})
                </span>
                <span className="font-semibold text-[#3F7D4C]">
                  +{formatToman(selectedSlip.kpiBonusAmount)} ت
                </span>
              </div>
              {selectedSlip.manualBonus > 0 && (
                <div className="flex justify-between py-1 border-b border-[#DCE6D3]/60">
                  <span className="text-[#6E7D66]">پورسانت / پاداش موردی</span>
                  <span className="font-semibold text-[#3F7D4C]">
                    +{formatToman(selectedSlip.manualBonus)} ت
                  </span>
                </div>
              )}
              {(selectedSlip.disciplineDeduction > 0 ||
                selectedSlip.manualDeduction > 0) && (
                <div className="flex justify-between py-1 border-b border-[#DCE6D3]/60">
                  <span className="text-[#6E7D66]">
                    کسورات ({selectedSlip.delayCount} تأخیر، {selectedSlip.absenceCount} غیبت
                    {selectedSlip.lowKpiPenaltyAmount > 0 ? "، عملکرد ضعیف" : ""}
                    {selectedSlip.manualDeduction > 0 ? "، مساعده" : ""})
                  </span>
                  <span className="font-semibold text-red-600">
                    -{formatToman(selectedSlip.disciplineDeduction + selectedSlip.manualDeduction)} ت
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-2 text-sm font-bold text-[#002D1E]">
                <span>خالص قابل پرداخت</span>
                <span>{formatToman(selectedSlip.netPayable)} تومان</span>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2.5 rounded-xl bg-[#002D1E] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Printer size={14} />
                <span>چاپ فیش</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedSlip(null)}
                className="px-4 py-2.5 rounded-xl border border-[#DCE6D3] text-xs font-semibold"
              >
                بستن
              </button>
            </div>
          </div>
        </div>
      )}

      {/* مودال تنظیم دستی حقوق ثابت / نرخ ساعتی / پورسانت یک پرسنل */}
      {editingEmpId && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setEditingEmpId(null)}
        >
          <div
            role="dialog"
            aria-label="تنظیم دستی حقوق پرسنل"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#DCE6D3] rounded-2xl p-4 shadow-xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[#DCE6D3] pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-[#002D1E]">
                  تنظیم حقوق {editingDraft?.employee.name}
                </h3>
                <div className="text-[11px] text-[#6E7D66]">
                  {editingDraft?.employee.roleTitle}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingEmpId(null)}
                aria-label="بستن"
                className="p-1.5 rounded-lg border border-[#DCE6D3]"
              >
                <X size={13} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] text-[#6E7D66] block mb-1">
                  نوع قرارداد پرداخت این فرد
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOvDraft({ ...ovDraft, payMode: "fixed" })}
                    className={`py-2 rounded-xl border text-xs font-semibold ${
                      ovDraft.payMode === "fixed"
                        ? "bg-[#002D1E] text-white border-[#002D1E]"
                        : "bg-[#F7FBF4] text-[#445140] border-[#DCE6D3]"
                    }`}
                  >
                    حقوق ثابت ماهانه
                  </button>
                  <button
                    type="button"
                    onClick={() => setOvDraft({ ...ovDraft, payMode: "hourly" })}
                    className={`py-2 rounded-xl border text-xs font-semibold ${
                      ovDraft.payMode === "hourly"
                        ? "bg-[#002D1E] text-white border-[#002D1E]"
                        : "bg-[#F7FBF4] text-[#445140] border-[#DCE6D3]"
                    }`}
                  >
                    محاسبه ساعتی
                  </button>
                </div>
              </div>

              {ovDraft.payMode === "fixed" ? (
                <div>
                  <label className="text-[11px] text-[#6E7D66] block mb-1">
                    حقوق ثابت ماهانه اختصاصی (خالی = پیش‌فرض{" "}
                    {formatToman(settings.defaultFixedMonthlySalary)} ت)
                  </label>
                  <FormattedNumberInput
                    ariaLabel="حقوق ثابت ماهانه اختصاصی"
                    value={ovDraft.fixedMonthlySalary}
                    onChangeValue={(v) =>
                      setOvDraft({ ...ovDraft, fixedMonthlySalary: v })
                    }
                    placeholder={formatToman(settings.defaultFixedMonthlySalary)}
                  />
                </div>
              ) : (
                <div>
                  <label className="text-[11px] text-[#6E7D66] block mb-1">
                    نرخ ساعتی اختصاصی (خالی = پیش‌فرض{" "}
                    {formatToman(settings.baseHourlyRate)} ت)
                  </label>
                  <FormattedNumberInput
                    ariaLabel="نرخ ساعتی اختصاصی"
                    value={ovDraft.hourlyRate}
                    onChangeValue={(v) =>
                      setOvDraft({ ...ovDraft, hourlyRate: v })
                    }
                    placeholder={formatToman(settings.baseHourlyRate)}
                  />
                </div>
              )}

              <div>
                <label className="text-[11px] text-[#6E7D66] block mb-1">
                  پورسانت یا پاداش موردی این ماه
                </label>
                <FormattedNumberInput
                  ariaLabel="پورسانت یا پاداش موردی"
                  value={ovDraft.manualBonus}
                  onChangeValue={(v) =>
                    setOvDraft({ ...ovDraft, manualBonus: v })
                  }
                  placeholder="مثلاً 1,000,000"
                />
              </div>

              <div>
                <label className="text-[11px] text-[#6E7D66] block mb-1">
                  مساعده یا کسر دستی
                </label>
                <FormattedNumberInput
                  ariaLabel="مساعده یا کسر دستی"
                  value={ovDraft.manualDeduction}
                  onChangeValue={(v) =>
                    setOvDraft({ ...ovDraft, manualDeduction: v })
                  }
                  placeholder="مثلاً 2,000,000"
                />
              </div>

              <div>
                <label className="text-[11px] text-[#6E7D66] block mb-1">
                  توضیح (اختیاری)
                </label>
                <input
                  value={ovDraft.note}
                  onChange={(e) => setOvDraft({ ...ovDraft, note: e.target.value })}
                  placeholder="مثلاً مساعده میانه ماه یا پاداش فروش ویژه…"
                  className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={saveOverride}
                className="flex-1 py-2.5 rounded-xl bg-[#002D1E] text-white text-xs font-semibold"
              >
                ذخیره تنظیمات فرد
              </button>
              <button
                type="button"
                onClick={() => setEditingEmpId(null)}
                className="px-4 py-2.5 rounded-xl border border-[#DCE6D3] text-xs font-semibold"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
