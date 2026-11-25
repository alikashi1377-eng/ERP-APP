import React, { useMemo } from "react";
import {
  Building2,
  UsersRound,
  Wallet,
  AlertTriangle,
  ShoppingCart,
  Trash2,
  Calendar,
  Clock,
  ChevronLeft,
  CalendarClock,
  TrendingUp,
} from "lucide-react";
import { InventoryItem, OrderRecord, WasteEntry } from "../utils/botehLogic";
import {
  HrStateData,
  DAYS_OF_WEEK,
  getCurrentPersianDayKey,
} from "../utils/hrLogic";
import {
  CustomFinanceAccess,
  FinanceStateData,
  classifyChecks,
  computeClosingTotals,
  computeBranchVarianceAnalysis,
  formatToman,
  getFinancePermissions,
} from "../utils/financeLogic";
import { classifyExpiryStatus } from "../utils/inventoryIntelligence";
import { PWAInstallButton } from "./PWAInstallButton";

export interface ExecutiveDashboardProps {
  brandName: string;
  identity: {
    name: string;
    role: string;
    location: string;
    financeAccess?: CustomFinanceAccess | null;
  };
  inventory: InventoryItem[];
  orders: OrderRecord[];
  wasteLog: WasteEntry[];
  hrData: HrStateData;
  financeData: FinanceStateData;
  locationsMap: Record<string, string>;
  showHrDepartment: boolean;
  showFinanceDepartment: boolean;
  onEnterInventory: (targetTab?: string) => void;
  onEnterHr: (targetTab?: string) => void;
  onEnterFinance: (
    targetTab?: "closing" | "invoices" | "checks" | "pnl" | "payroll"
  ) => void;
}

/**
 * صفحه اول و داشبورد یکپارچه مدیرعامل (Executive View)
 * نمایش خلاصه صبحگاهی وضعیت کل شعب بدون نیاز به سر زدن به تک‌تک بخش‌ها،
 * همراه با کارت‌های ورود سریع به ۳ دپارتمان اصلی (انبار، منابع انسانی، مالی).
 */
export function ExecutiveDashboard({
  brandName,
  identity,
  inventory,
  orders,
  wasteLog,
  hrData,
  financeData,
  locationsMap,
  showHrDepartment,
  showFinanceDepartment,
  onEnterInventory,
  onEnterHr,
  onEnterFinance,
}: ExecutiveDashboardProps) {
  const financePerms = useMemo(
    () => getFinancePermissions(identity.role, identity.financeAccess),
    [identity.role, identity.financeAccess]
  );
  const canShowFinance = showFinanceDepartment && financePerms.canAccessFinance;
  const canSeeChecksAlert =
    canShowFinance && financePerms.allowedTabs.includes("checks");
  const canSeePnlAlert =
    canShowFinance && financePerms.allowedTabs.includes("pnl");
  const isExecutive =
    identity.role === "ceo" ||
    identity.role === "branch_manager" ||
    identity.role === "accountant";

  const summary = useMemo(() => {
    const lowStock = (inventory || []).filter(
      (i) => Number(i.quantity) <= Number(i.minThreshold)
    );
    const expiringSoon = (inventory || []).filter((i) =>
      classifyExpiryStatus(i.expiresAt).isAlert
    );
    const pendingOrders = (orders || []).filter(
      (o) => o.status === "در انتظار بررسی" || o.status === "در حال بارگیری"
    );

    const sevenDaysAgo = Date.now() - 7 * 86400000;
    const recentWaste = (wasteLog || []).filter(
      (w) => !w.atMs || w.atMs >= sevenDaysAgo
    );
    const recentWasteValue = recentWaste.reduce(
      (acc, w) => acc + (Number(w.quantity) || 0) * (Number(w.unitPrice) || 120000),
      0
    );

    // حضور شیفت امروز
    const todayKey = getCurrentPersianDayKey();
    const todayLabel =
      DAYS_OF_WEEK.find((d) => d.key === todayKey)?.label || "امروز";
    const activeEmps = (hrData.employees || []).filter((e) => e.active !== false);
    let onShiftCount = 0;
    for (const emp of activeEmps) {
      const shift = (hrData.schedule?.[emp.id]?.[todayKey]?.shift || "off")
        .trim()
        .toLowerCase();
      if (shift && shift !== "off" && shift !== "مرخصی") {
        onShiftCount += 1;
      }
    }

    // وضعیت مالی و چک‌ها
    const checkStats = classifyChecks(financeData.checks || []);
    const recentSales = (financeData.closings || [])
      .slice(0, 7)
      .reduce((acc, c) => acc + computeClosingTotals(c).actualTotal, 0);
    const pnl = computeBranchVarianceAnalysis({
      location: "all",
      closings: financeData.closings || [],
      orders,
      wasteLog,
      invoices: financeData.invoices || [],
      inventory,
      targetCogsPercent: financeData.targetCogsPercent,
      maxWastePercent: financeData.maxWastePercent,
    });

    // لیست هشدارهای عملیاتی واقعی برای تصمیم‌گیری سریع صبحگاهی
    const urgentActions: Array<{
      id: string;
      tone: "red" | "orange" | "amber";
      title: string;
      meta: string;
      actionLabel: string;
      onClick: () => void;
    }> = [];

    if (expiringSoon.length > 0) {
      urgentActions.push({
        id: "fefo",
        tone: "red",
        title: `${expiringSoon.length} قلم کالا در آستانه انقضا (۲۴ تا ۴۸ ساعت)`,
        meta: expiringSoon
          .slice(0, 3)
          .map((i) => i.name)
          .join("، "),
        actionLabel: "مشاهده در انبار",
        onClick: () => onEnterInventory("inventory"),
      });
    }

    if (checkStats.overdueCount + checkStats.dueSoonCount > 0 && canSeeChecksAlert) {
      urgentActions.push({
        id: "checks",
        tone: checkStats.overdueCount > 0 ? "red" : "orange",
        title: `${checkStats.overdueCount + checkStats.dueSoonCount} فقره چک با سررسید نزدیک یا گذشته`,
        meta: `مبلغ پرداختی نزدیک: ${formatToman(checkStats.dueSoonPayableAmount)} تومان`,
        actionLabel: "تقویم چک‌ها",
        onClick: () => onEnterFinance("checks"),
      });
    }

    if (pendingOrders.length > 0) {
      urgentActions.push({
        id: "orders",
        tone: "amber",
        title: `${pendingOrders.length} سفارش شعبه منتظر بررسی یا ارسال مرکزی`,
        meta: pendingOrders
          .slice(0, 2)
          .map((o) => o.sourceLabel || locationsMap[o.sourceLocation] || o.sourceLocation)
          .join("، "),
        actionLabel: "رسیدگی به سفارش‌ها",
        onClick: () => onEnterInventory("orders"),
      });
    }

    if (pnl.anomalyLevel === "alert" && canSeePnlAlert) {
      urgentActions.push({
        id: "pnl",
        tone: "red",
        title: "هشدار انحراف مصرف انبار یا پرت پنهان در شعب",
        meta: pnl.anomalyReasons[0] || `نسبت مصرف: ${pnl.actualCogsPercent}٪`,
        actionLabel: "تحلیل سود و زیان",
        onClick: () => onEnterFinance("pnl"),
      });
    }

    return {
      lowStockCount: lowStock.length,
      expiringCount: expiringSoon.length,
      pendingOrdersCount: pendingOrders.length,
      recentWasteCount: recentWaste.length,
      recentWasteValue,
      todayLabel,
      activeEmpsCount: activeEmps.length,
      onShiftCount,
      offCount: Math.max(0, activeEmps.length - onShiftCount),
      urgentChecksCount: checkStats.overdueCount + checkStats.dueSoonCount,
      recentSales,
      pnl,
      urgentActions,
    };
  }, [
    inventory,
    orders,
    wasteLog,
    hrData,
    financeData,
    locationsMap,
    canSeeChecksAlert,
    canSeePnlAlert,
    onEnterInventory,
    onEnterFinance,
  ]);

  return (
    <div className="py-3 lg:py-5 space-y-5">
      {/* ردیف عنوان و دکمه نصب PWA */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base sm:text-xl font-bold text-[#002D1E]">
            پیشخوان یکپارچه مدیریت {brandName}
          </h1>
          <p className="text-xs text-[#6E7D66] mt-0.5">
            {isExecutive
              ? `خلاصه لحظه‌ای وضعیت انبار، شیفت امروز (${summary.todayLabel}) و مالی شعب`
              : "لطفاً دپارتمان کاری مورد نظر خود را برای ورود انتخاب کنید"}
          </p>
        </div>
        <PWAInstallButton />
      </div>

      {/* داشبورد خلاصه صبحگاهی مدیرعامل و سرپرستان */}
      {isExecutive && (
        <section aria-label="خلاصه مدیریتی وضعیت شعب" className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {/* ۱. اقلام بحرانی و انقضا */}
            <button
              type="button"
              onClick={() => onEnterInventory("inventory")}
              className="text-right bg-white hover:bg-[#F7FBF4] border border-[#DCE6D3] rounded-2xl p-3.5 transition flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between text-[11px] text-[#6E7D66]">
                <span>اقلام بحرانی و انقضا</span>
                <AlertTriangle
                  size={15}
                  className={
                    summary.lowStockCount + summary.expiringCount > 0
                      ? "text-orange-600"
                      : "text-[#3F7D4C]"
                  }
                />
              </div>
              <div>
                <div className="text-lg font-bold text-[#002D1E] tabular-nums">
                  {summary.lowStockCount}{" "}
                  <span className="text-xs font-medium text-[#6E7D66]">کمبود</span>
                </div>
                <div className="text-[11px] text-[#6E7D66] tabular-nums mt-0.5">
                  {summary.expiringCount > 0
                    ? `${summary.expiringCount} قلم انقضای نزدیک`
                    : "بدون هشدار انقضا"}
                </div>
              </div>
            </button>

            {/* ۲. سفارش‌های منتظر ارسال */}
            <button
              type="button"
              onClick={() => onEnterInventory("orders")}
              className="text-right bg-white hover:bg-[#F7FBF4] border border-[#DCE6D3] rounded-2xl p-3.5 transition flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between text-[11px] text-[#6E7D66]">
                <span>سفارش منتظر ارسال</span>
                <ShoppingCart size={15} className="text-[#3F7D4C]" />
              </div>
              <div>
                <div className="text-lg font-bold text-[#002D1E] tabular-nums">
                  {summary.pendingOrdersCount}{" "}
                  <span className="text-xs font-medium text-[#6E7D66]">سفارش</span>
                </div>
                <div className="text-[11px] text-[#6E7D66] mt-0.5">
                  {summary.pendingOrdersCount > 0
                    ? "آماده بررسی و بارگیری"
                    : "همه سفارش‌ها ارسال شده"}
                </div>
              </div>
            </button>

            {/* ۳. ضایعات هفته */}
            <button
              type="button"
              onClick={() => onEnterInventory("reports")}
              className="text-right bg-white hover:bg-[#F7FBF4] border border-[#DCE6D3] rounded-2xl p-3.5 transition flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between text-[11px] text-[#6E7D66]">
                <span>ضایعات ۷ روز اخیر</span>
                <Trash2 size={15} className="text-orange-600" />
              </div>
              <div>
                <div className="text-lg font-bold text-[#002D1E] tabular-nums">
                  {summary.recentWasteCount}{" "}
                  <span className="text-xs font-medium text-[#6E7D66]">مورد</span>
                </div>
                <div className="text-[11px] text-[#6E7D66] tabular-nums mt-0.5 truncate">
                  {summary.recentWasteValue > 0
                    ? `برآورد: ${formatToman(summary.recentWasteValue)} ت`
                    : "بدون ضایعات ثبت‌شده"}
                </div>
              </div>
            </button>

            {/* ۴. وضعیت حضور شیفت امروز */}
            {showHrDepartment && (
              <button
                type="button"
                onClick={() => onEnterHr("schedule")}
                className="text-right bg-white hover:bg-[#F7FBF4] border border-[#DCE6D3] rounded-2xl p-3.5 transition flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between text-[11px] text-[#6E7D66]">
                  <span>شیفت امروز ({summary.todayLabel})</span>
                  <Calendar size={15} className="text-[#3F7D4C]" />
                </div>
                <div>
                  <div className="text-lg font-bold text-[#002D1E] tabular-nums">
                    {summary.onShiftCount}{" "}
                    <span className="text-xs font-medium text-[#6E7D66]">
                      از {summary.activeEmpsCount} نفر
                    </span>
                  </div>
                  <div className="text-[11px] text-[#6E7D66] tabular-nums mt-0.5">
                    {summary.offCount} نفر مرخصی
                  </div>
                </div>
              </button>
            )}

            {/* ۵. فروش اخیر و چک‌های سررسید */}
            {canShowFinance && (
              <button
                type="button"
                onClick={() =>
                  onEnterFinance(
                    canSeeChecksAlert && summary.urgentChecksCount > 0
                      ? "checks"
                      : "closing"
                  )
                }
                className="col-span-2 sm:col-span-1 text-right bg-white hover:bg-[#F7FBF4] border border-[#DCE6D3] rounded-2xl p-3.5 transition flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between text-[11px] text-[#6E7D66]">
                  <span>
                    {canSeeChecksAlert ? "فروش و چک‌های نزدیک" : "فروش ثبت‌شده شعبه"}
                  </span>
                  <CalendarClock
                    size={15}
                    className={
                      canSeeChecksAlert && summary.urgentChecksCount > 0
                        ? "text-orange-600"
                        : "text-[#3F7D4C]"
                    }
                  />
                </div>
                <div>
                  <div className="text-base font-bold text-[#002D1E] tabular-nums truncate">
                    {formatToman(summary.recentSales)} ت
                  </div>
                  <div className="text-[11px] text-[#6E7D66] tabular-nums mt-0.5">
                    {canSeeChecksAlert && summary.urgentChecksCount > 0
                      ? `${summary.urgentChecksCount} چک تا ۷ روز آینده`
                      : canSeePnlAlert
                      ? `Food Cost: ${summary.pnl.actualCogsPercent}٪`
                      : "گزارش بستن صندوق شب"}
                  </div>
                </div>
              </button>
            )}
          </div>

          {/* نوار اقدام‌های فوری امروز (فقط در صورت وجود هشدار واقعی) */}
          {summary.urgentActions.length > 0 && (
            <div className="bg-white border border-[#DCE6D3] rounded-2xl overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F7FBF4] border-b border-[#DCE6D3] flex items-center justify-between text-xs font-bold text-[#002D1E]">
                <span className="flex items-center gap-1.5">
                  <Clock size={14} className="text-orange-600" />
                  <span>موارد نیازمند توجه امروز ({summary.urgentActions.length})</span>
                </span>
              </div>
              <div className="divide-y divide-[#DCE6D3]">
                {summary.urgentActions.map((item) => (
                  <div
                    key={item.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#002D1E]">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-[#6E7D66] truncate mt-0.5">
                        {item.meta}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={item.onClick}
                      className="px-3 py-1.5 rounded-xl bg-[#F7FBF4] hover:bg-[#EAF6F3] border border-[#DCE6D3] text-[#002D1E] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <span>{item.actionLabel}</span>
                      <ChevronLeft size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* کارت‌های ورود به ۳ دپارتمان اصلی */}
      <section aria-label="دپارتمان‌های سامانه" className="space-y-2.5">
        <div className="text-xs font-bold text-[#6E7D66]">انتخاب دپارتمان کاری</div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {/* دپارتمان ۱: انبار و سفارشات مرکزی */}
          <button
            type="button"
            onClick={() => onEnterInventory("inventory")}
            className="group text-right bg-white hover:bg-[#F7FBF4] border border-[#DCE6D3] hover:border-[#002D1E] rounded-2xl p-5 transition shadow-2xs flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="w-11 h-11 rounded-xl bg-[#002D1E] text-white flex items-center justify-center">
                  <Building2 size={22} />
                </div>
                {(summary.lowStockCount > 0 || summary.pendingOrdersCount > 0) && (
                  <span className="text-xs font-bold text-orange-700 tabular-nums">
                    {summary.lowStockCount + summary.pendingOrdersCount} اعلان فعال
                  </span>
                )}
              </div>
              <div>
                <h2 className="text-base font-bold text-[#002D1E]">
                  انبار و سفارشات مرکزی
                </h2>
                <p className="text-xs text-[#445140] mt-1 leading-6">
                  موجودی شعب، کنترل تاریخ انقضا (FEFO)، پیشنهاد خودکار سفارش، انبارگردانی آفلاین و ضایعات
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-[#DCE6D3] text-xs font-bold text-[#3F7D4C]">
              <span>ورود به دپارتمان انبار</span>
              <span>←</span>
            </div>
          </button>

          {/* دپارتمان ۲: منابع انسانی، KPI و حقوق */}
          {showHrDepartment && (
            <button
              type="button"
              onClick={() => onEnterHr("schedule")}
              className="group text-right bg-white hover:bg-[#F7FBF4] border border-[#DCE6D3] hover:border-[#002D1E] rounded-2xl p-5 transition shadow-2xs flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-11 h-11 rounded-xl bg-[#3F7D4C] text-white flex items-center justify-center">
                    <UsersRound size={22} />
                  </div>
                  <span className="text-xs font-semibold text-[#6E7D66] tabular-nums">
                    {summary.activeEmpsCount} پرسنل فعال
                  </span>
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#002D1E]">
                    منابع انسانی، KPI و حقوق
                  </h2>
                  <p className="text-xs text-[#445140] mt-1 leading-6">
                    برنامه شیفت و وظایف، چک‌لیست شب، پرونده عملکرد، کارنامه KPI و محاسبه فیش حقوقی و پاداش
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-[#DCE6D3] text-xs font-bold text-[#3F7D4C]">
                <span>ورود به دپارتمان منابع انسانی</span>
                <span>←</span>
              </div>
            </button>
          )}

          {/* دپارتمان ۳: مالی، بستن صندوق و سود و زیان */}
          {canShowFinance && (() => {
            const closingOnly =
              financePerms.allowedTabs.length === 1 &&
              financePerms.allowedTabs[0] === "closing";
            return (
              <button
                type="button"
                onClick={() => onEnterFinance(financePerms.allowedTabs[0] || "closing")}
                className="group text-right bg-white hover:bg-[#F7FBF4] border border-[#DCE6D3] hover:border-[#002D1E] rounded-2xl p-5 transition shadow-2xs flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-11 h-11 rounded-xl bg-[#002D1E] text-white flex items-center justify-center">
                      <Wallet size={22} />
                    </div>
                    {canSeeChecksAlert && summary.urgentChecksCount > 0 ? (
                      <span className="text-xs font-bold text-orange-700 tabular-nums">
                        {summary.urgentChecksCount} چک نزدیک
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-[#3F7D4C] inline-flex items-center gap-1">
                        <TrendingUp size={13} />
                        <span>
                          {closingOnly ? "بستن صندوق شب" : "مالی و حقوق"}
                        </span>
                      </span>
                    )}
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[#002D1E]">
                      {closingOnly
                        ? "بستن صندوق پایان شب"
                        : "مالی، صندوق، حقوق و سود و زیان"}
                    </h2>
                    <p className="text-xs text-[#445140] mt-1 leading-6">
                      {closingOnly
                        ? "ثبت آمار کارتخوان، نقدی، کارت‌به‌کارت، سفارش آنلاین، تنخواه و مغایرت صندوق شعبه"
                        : "بستن صندوق شب، فاکتور تأمین‌کنندگان، چک‌های صیادی، حقوق و دستمزد و سود و زیان شعب"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-[#DCE6D3] text-xs font-bold text-[#3F7D4C]">
                  <span>
                    {closingOnly ? "ثبت گزارش صندوق شب" : "ورود به دپارتمان مالی"}
                  </span>
                  <span>←</span>
                </div>
              </button>
            );
          })()}
        </div>
      </section>
    </div>
  );
}
