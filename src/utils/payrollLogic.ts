/**
 * ماژول اتصال شیفت و کارنامه KPI به محاسبهٔ حقوق ثابت/ساعتی، اضافه‌کاری و پاداش/کسورات عملکرد پرسنل
 * پشتیبانی کامل از حقوق ثابت ماهانه + نرخ ساعتی + پله‌های قابل تنظیم پاداش و جریمه عملکرد.
 */

import { toEnglishDigits } from "./botehLogic";
import {
  DAYS_OF_WEEK,
  HrEmployee,
  HrStateData,
  computeEmployeeKpiList,
} from "./hrLogic";

export type PayMode = "fixed" | "hourly";

export interface KpiBonusTier {
  minScore: number; // حداقل امتیاز KPI از ۰ تا ۱۰۰
  percent: number; // درصد از سقف پاداش KPI
  label: string;
}

export const DEFAULT_KPI_TIERS: KpiBonusTier[] = [
  { minScore: 92, percent: 100, label: "ستاره برتر" },
  { minScore: 85, percent: 75, label: "عملکرد عالی" },
  { minScore: 78, percent: 45, label: "عملکرد خوب" },
  { minScore: 65, percent: 20, label: "پایه منظم" },
];

export interface PayrollSettings {
  defaultPayMode: PayMode; // fixed: حقوق ثابت ماهانه | hourly: ساعتی
  defaultFixedMonthlySalary: number; // حقوق ثابت ماهانه پیش‌فرض (تومان)
  baseHourlyRate: number; // نرخ پایه هر ساعت کار در حالت ساعتی (تومان)
  standardMonthlyHours: number; // سقف ساعت کار عادی ماهانه (پیش‌فرض ۱۷۶ ساعت)
  overtimeMultiplier: number; // ضریب اضافه‌کاری (پیش‌فرض ۱.۴)
  weeksPerMonth: number; // ضریب تبدیل برنامه هفتگی به ماه (پیش‌فرض ۴.۳)
  kpiMaxBonus: number; // سقف پاداش عملکرد KPI ماهانه (تومان)
  kpiTiers: KpiBonusTier[]; // پله‌های قابل تنظیم پاداش KPI
  blockKpiBonusOnWarning: boolean; // حذف پاداش KPI در صورت داشتن اخطار انضباطی
  lowKpiThreshold: number; // امتیاز مرز عملکرد ضعیف (پیش‌فرض ۶۵)
  lowKpiPenalty: number; // جریمه کسر حقوق برای عملکرد ضعیف زیر حد نصاب (۰ = بدون جریمه نقدی)
  delayPenaltyPerNotice: number; // کسر بابت هر مورد تذکر تأخیر (تومان)
  absencePenaltyPerWarning: number; // کسر بابت هر مورد اخطار غیبت (تومان)
  monthLabel: string;
}

export const DEFAULT_PAYROLL_SETTINGS: PayrollSettings = {
  defaultPayMode: "fixed",
  defaultFixedMonthlySalary: 14500000,
  baseHourlyRate: 95000,
  standardMonthlyHours: 176,
  overtimeMultiplier: 1.4,
  weeksPerMonth: 4.3,
  kpiMaxBonus: 3500000,
  kpiTiers: DEFAULT_KPI_TIERS,
  blockKpiBonusOnWarning: true,
  lowKpiThreshold: 65,
  lowKpiPenalty: 500000,
  delayPenaltyPerNotice: 250000,
  absencePenaltyPerWarning: 900000,
  monthLabel: (() => {
    try {
      return new Date().toLocaleDateString("fa-IR", {
        month: "long",
        year: "numeric",
      });
    } catch {
      return "ماه جاری";
    }
  })(),
};

export function resolvePayrollSettings(
  raw?: Partial<PayrollSettings> | null
): PayrollSettings {
  if (!raw || typeof raw !== "object") {
    return {
      ...DEFAULT_PAYROLL_SETTINGS,
      kpiTiers: DEFAULT_KPI_TIERS.map((t) => ({ ...t })),
    };
  }
  const tiers =
    Array.isArray(raw.kpiTiers) && raw.kpiTiers.length >= 2
      ? raw.kpiTiers
          .map((t) => ({
            minScore: Math.max(0, Math.min(100, Number(t.minScore) || 0)),
            percent: Math.max(0, Math.min(200, Number(t.percent) || 0)),
            label: String(t.label || "پله عملکرد"),
          }))
          .sort((a, b) => b.minScore - a.minScore)
      : DEFAULT_KPI_TIERS.map((t) => ({ ...t }));

  return {
    ...DEFAULT_PAYROLL_SETTINGS,
    ...raw,
    defaultPayMode: raw.defaultPayMode === "hourly" ? "hourly" : "fixed",
    defaultFixedMonthlySalary: Math.max(
      0,
      Number(raw.defaultFixedMonthlySalary ?? DEFAULT_PAYROLL_SETTINGS.defaultFixedMonthlySalary)
    ),
    baseHourlyRate: Math.max(
      0,
      Number(raw.baseHourlyRate ?? DEFAULT_PAYROLL_SETTINGS.baseHourlyRate)
    ),
    standardMonthlyHours: Math.max(
      1,
      Number(raw.standardMonthlyHours ?? DEFAULT_PAYROLL_SETTINGS.standardMonthlyHours)
    ),
    overtimeMultiplier: Math.max(
      1,
      Number(raw.overtimeMultiplier ?? DEFAULT_PAYROLL_SETTINGS.overtimeMultiplier)
    ),
    weeksPerMonth: Math.max(
      1,
      Number(raw.weeksPerMonth ?? DEFAULT_PAYROLL_SETTINGS.weeksPerMonth)
    ),
    kpiMaxBonus: Math.max(
      0,
      Number(raw.kpiMaxBonus ?? DEFAULT_PAYROLL_SETTINGS.kpiMaxBonus)
    ),
    blockKpiBonusOnWarning:
      raw.blockKpiBonusOnWarning !== undefined
        ? Boolean(raw.blockKpiBonusOnWarning)
        : DEFAULT_PAYROLL_SETTINGS.blockKpiBonusOnWarning,
    lowKpiThreshold: Math.max(
      0,
      Math.min(95, Number(raw.lowKpiThreshold ?? DEFAULT_PAYROLL_SETTINGS.lowKpiThreshold))
    ),
    lowKpiPenalty: Math.max(
      0,
      Number(raw.lowKpiPenalty ?? DEFAULT_PAYROLL_SETTINGS.lowKpiPenalty)
    ),
    delayPenaltyPerNotice: Math.max(
      0,
      Number(raw.delayPenaltyPerNotice ?? DEFAULT_PAYROLL_SETTINGS.delayPenaltyPerNotice)
    ),
    absencePenaltyPerWarning: Math.max(
      0,
      Number(raw.absencePenaltyPerWarning ?? DEFAULT_PAYROLL_SETTINGS.absencePenaltyPerWarning)
    ),
    kpiTiers: tiers,
    monthLabel: raw.monthLabel || DEFAULT_PAYROLL_SETTINGS.monthLabel,
  };
}

export interface EmployeePayrollOverride {
  payMode?: PayMode;
  fixedMonthlySalary?: number;
  hourlyRate?: number;
  manualBonus?: number;
  manualDeduction?: number;
  note?: string;
}

export interface EmployeePayslipDraft {
  employee: HrEmployee;
  payMode: PayMode;
  fixedMonthlySalary: number;
  weeklyHours: number;
  monthlyHours: number;
  regularHours: number;
  overtimeHours: number;
  hourlyRate: number;
  basePay: number;
  overtimePay: number;
  kpiScore: number;
  kpiTierLabel: string;
  kpiBonusPercent: number;
  kpiBonusAmount: number;
  lowKpiPenaltyAmount: number;
  rewardsCount: number;
  noticesCount: number;
  warningsCount: number;
  delayCount: number;
  absenceCount: number;
  disciplineDeduction: number;
  manualBonus: number;
  manualDeduction: number;
  netPayable: number;
  performanceImpactNote: string;
  note?: string;
}

function parseClockToken(token: string): number | null {
  const clean = toEnglishDigits(token).replace(/[^\d:.]/g, "").trim();
  if (!clean) return null;
  const parts = clean.split(":");
  const h = Number(parts[0]);
  const m = parts[1] ? Number(parts[1]) : 0;
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h + m / 60;
}

/**
 * استخراج مدت زمان یک شیفت به ساعت (پشتیبانی کامل از اعداد فارسی، نیم‌ساعت و شیفت‌های شبانه مثل ۱۶-۱)
 */
export function parseShiftDurationHours(rawShift?: string): number {
  const s = toEnglishDigits(String(rawShift || "")).trim().toLowerCase();
  if (!s || s === "off" || s === "مرخصی" || s === "-") return 0;

  const parts = s
    .split(/[-–—]|تا/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return 8;

  const start = parseClockToken(parts[0]);
  const end = parseClockToken(parts[1]);
  if (start === null || end === null) return 8;

  let diff = end - start;
  if (diff <= 0) {
    diff += 24;
  }
  return Math.max(0, Math.min(18, Number(diff.toFixed(2))));
}

/**
 * محاسبهٔ ضریب پاداش KPI بر اساس امتیاز کارنامه (۰ تا ۱۰۰) و پله‌های قابل تنظیم مدیر
 */
export function resolveKpiBonusTier(
  kpiScore: number,
  warningsCount: number,
  settings: Pick<
    PayrollSettings,
    "kpiTiers" | "blockKpiBonusOnWarning" | "lowKpiThreshold"
  > = DEFAULT_PAYROLL_SETTINGS
): { percent: number; label: string; isLowPerformance: boolean } {
  const threshold = Number(settings.lowKpiThreshold ?? 65);
  const isLowPerformance = kpiScore < threshold;

  if (settings.blockKpiBonusOnWarning && warningsCount > 0) {
    return {
      percent: 0,
      label: "تعلیق پاداش (بابت اخطار انضباطی)",
      isLowPerformance,
    };
  }
  if (isLowPerformance) {
    return {
      percent: 0,
      label: `زیر حد نصاب (${threshold}) — بدون پاداش`,
      isLowPerformance: true,
    };
  }

  const sortedTiers = [...(settings.kpiTiers || DEFAULT_KPI_TIERS)].sort(
    (a, b) => b.minScore - a.minScore
  );
  for (const tier of sortedTiers) {
    if (kpiScore >= tier.minScore) {
      return {
        percent: tier.percent,
        label: `${tier.label} (${tier.percent}٪ سقف پاداش)`,
        isLowPerformance: false,
      };
    }
  }
  return {
    percent: 0,
    label: "بدون پاداش عملکرد",
    isLowPerformance: false,
  };
}

/**
 * محاسبهٔ پیش‌نویس فیش حقوقی کل پرسنل فعال با پشتیبانی از حقوق ثابت ماهانه + ساعتی + قوانین قابل تنظیم عملکرد
 */
export function computePayrollDrafts(
  hr: HrStateData,
  rawSettings: PayrollSettings = DEFAULT_PAYROLL_SETTINGS,
  overrides: Record<string, EmployeePayrollOverride> = {}
): {
  drafts: EmployeePayslipDraft[];
  totalBasePay: number;
  totalOvertimePay: number;
  totalKpiBonus: number;
  totalDeductions: number;
  totalNetPayable: number;
} {
  const settings = resolvePayrollSettings(rawSettings);
  const kpiList = computeEmployeeKpiList(hr);
  const kpiByEmp = new Map(kpiList.map((k) => [k.employee.id, k]));

  const drafts: EmployeePayslipDraft[] = [];

  for (const emp of (hr.employees || []).filter((e) => e.active !== false)) {
    const empSched = hr.schedule?.[emp.id] || ({} as Record<string, any>);
    let weeklyHours = 0;
    for (const d of DAYS_OF_WEEK) {
      weeklyHours += parseShiftDurationHours(empSched[d.key]?.shift);
    }
    weeklyHours = Number(weeklyHours.toFixed(1));
    const monthlyHours = Number((weeklyHours * settings.weeksPerMonth).toFixed(1));
    const regularHours = Math.min(monthlyHours, settings.standardMonthlyHours);
    const overtimeHours = Number(
      Math.max(0, monthlyHours - settings.standardMonthlyHours).toFixed(1)
    );

    const ov = overrides[emp.id] || {};
    const payMode: PayMode = ov.payMode || settings.defaultPayMode || "fixed";
    const fixedMonthlySalary = Math.max(
      0,
      Number(ov.fixedMonthlySalary) || settings.defaultFixedMonthlySalary
    );

    // در حالت حقوق ثابت، نرخ هر ساعت اضافه‌کاری از تقسیم حقوق ثابت بر سقف ساعت عادی (یا نرخ ساعتی دستی فرد) به دست می‌آید
    const hourlyRate =
      payMode === "fixed"
        ? Math.max(
            0,
            Number(ov.hourlyRate) ||
              Math.round(fixedMonthlySalary / Math.max(1, settings.standardMonthlyHours))
          )
        : Math.max(0, Number(ov.hourlyRate) || settings.baseHourlyRate);

    const basePay =
      payMode === "fixed"
        ? Math.round(fixedMonthlySalary)
        : Math.round(regularHours * hourlyRate);

    const overtimePay = Math.round(
      overtimeHours * hourlyRate * settings.overtimeMultiplier
    );

    const kpi = kpiByEmp.get(emp.id);
    const kpiScore = kpi?.totalScore ?? 75;
    const rewardsCount = kpi?.rewardsCount ?? 0;
    const noticesCount = kpi?.noticesCount ?? 0;
    const warningsCount = kpi?.warningsCount ?? 0;

    const tier = resolveKpiBonusTier(kpiScore, warningsCount, settings);
    const kpiBonusAmount = Math.round((settings.kpiMaxBonus * tier.percent) / 100);
    const lowKpiPenaltyAmount = tier.isLowPerformance ? settings.lowKpiPenalty : 0;

    // استخراج موارد تأخیر و غیبت از پروندهٔ رفتاری
    const empLogs = (hr.behaviorLogs || []).filter(
      (l) => l.employeeId === emp.id || l.employeeName === emp.name
    );
    let delayCount = 0;
    let absenceCount = 0;
    for (const l of empLogs) {
      const txt = `${l.category || ""} ${l.note || ""}`;
      if (l.kind === "notice" && txt.includes("تأخیر")) {
        delayCount += 1;
      } else if (l.kind === "warning" && txt.includes("غیبت")) {
        absenceCount += 1;
      }
    }

    const disciplineDeduction =
      delayCount * settings.delayPenaltyPerNotice +
      absenceCount * settings.absencePenaltyPerWarning +
      lowKpiPenaltyAmount;

    const manualBonus = Math.max(0, Number(ov.manualBonus) || 0);
    const manualDeduction = Math.max(0, Number(ov.manualDeduction) || 0);

    const netPayable = Math.max(
      0,
      basePay +
        overtimePay +
        kpiBonusAmount +
        manualBonus -
        disciplineDeduction -
        manualDeduction
    );

    // توضیح شفاف اثر عملکرد برای نمایش در آکاردئون هر شخص
    const impactParts: string[] = [];
    if (kpiBonusAmount > 0) {
      impactParts.push(`عملکرد خوب (امتیاز ${kpiScore}): +${tier.percent}٪ سقف پاداش`);
    } else if (warningsCount > 0 && settings.blockKpiBonusOnWarning) {
      impactParts.push(`حذف پاداش KPI به دلیل ثبت ${warningsCount} اخطار انضباطی`);
    } else if (tier.isLowPerformance) {
      impactParts.push(
        lowKpiPenaltyAmount > 0
          ? `عملکرد زیر حد نصاب (${kpiScore} از ${settings.lowKpiThreshold}): حذف پاداش + کسر عملکرد ضعیف`
          : `عملکرد زیر حد نصاب (${kpiScore} از ${settings.lowKpiThreshold}): حذف پاداش KPI`
      );
    }
    if (delayCount > 0) impactParts.push(`${delayCount} مورد تأخیر`);
    if (absenceCount > 0) impactParts.push(`${absenceCount} مورد غیبت`);

    drafts.push({
      employee: emp,
      payMode,
      fixedMonthlySalary,
      weeklyHours,
      monthlyHours,
      regularHours,
      overtimeHours,
      hourlyRate,
      basePay,
      overtimePay,
      kpiScore,
      kpiTierLabel: tier.label,
      kpiBonusPercent: tier.percent,
      kpiBonusAmount,
      lowKpiPenaltyAmount,
      rewardsCount,
      noticesCount,
      warningsCount,
      delayCount,
      absenceCount,
      disciplineDeduction,
      manualBonus,
      manualDeduction,
      netPayable,
      performanceImpactNote:
        impactParts.length > 0
          ? impactParts.join(" · ")
          : "عملکرد استاندارد بدون کسر انضباطی",
      note: ov.note,
    });
  }

  drafts.sort((a, b) => b.netPayable - a.netPayable);

  return {
    drafts,
    totalBasePay: drafts.reduce((a, d) => a + d.basePay, 0),
    totalOvertimePay: drafts.reduce((a, d) => a + d.overtimePay, 0),
    totalKpiBonus: drafts.reduce((a, d) => a + d.kpiBonusAmount + d.manualBonus, 0),
    totalDeductions: drafts.reduce(
      (a, d) => a + d.disciplineDeduction + d.manualDeduction,
      0
    ),
    totalNetPayable: drafts.reduce((a, d) => a + d.netPayable, 0),
  };
}
