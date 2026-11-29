import React from "react";
import {
  Package,
  ShoppingCart,
  BarChart3,
  Users,
  Settings2,
  FileCode,
  RefreshCw,
  Sun,
  Moon,
  LogOut,
  Building2,
  UsersRound,
  Plus,
  Wallet,
} from "lucide-react";
import { PWAInstallButton } from "./PWAInstallButton";

export interface DesktopSidebarProps {
  brandName: string;
  tagline?: string;
  logoUrl: string;
  identity: any;
  roleLabel: string;
  isCEO: boolean;
  isBranch: boolean;
  locationsMap: Record<string, string>;
  viewLocation: string;
  onChangeViewLocation: (loc: string) => void;
  tabs: Array<{ id: string; label: string }>;
  activeTab: string;
  onSelectTab: (id: string) => void;
  totalItemsCount: number;
  lowStockCount: number;
  pendingOrdersCount: number;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onRefresh: () => void;
  onLogout: () => void;
  showHrDepartment: boolean;
  showFinanceDepartment?: boolean;
  onGoDepartment: (dept: "portal" | "hr" | "finance") => void;
  onQuickNewOrder: () => void;
}

const TAB_ICONS: Record<string, React.ReactNode> = {
  inventory: <Package size={16} />,
  orders: <ShoppingCart size={16} />,
  reports: <BarChart3 size={16} />,
  users: <Users size={16} />,
  settings: <Settings2 size={16} />,
  liara: <FileCode size={16} />,
};

/**
 * Desktop-only (lg+) RTL right-hand sidebar providing a spacious executive workspace
 * without changing the mobile layout.
 */
export function DesktopSidebar({
  brandName,
  tagline,
  logoUrl,
  identity,
  roleLabel,
  isCEO,
  isBranch,
  locationsMap,
  viewLocation,
  onChangeViewLocation,
  tabs,
  activeTab,
  onSelectTab,
  totalItemsCount,
  lowStockCount,
  pendingOrdersCount,
  darkMode,
  onToggleDarkMode,
  onRefresh,
  onLogout,
  showHrDepartment,
  showFinanceDepartment = true,
  onGoDepartment,
  onQuickNewOrder,
}: DesktopSidebarProps) {
  return (
    <aside
      aria-label="منوی پیشخوان دسکتاپ"
      className="hidden lg:flex flex-col w-64 xl:w-72 shrink-0 sticky top-4 self-start max-h-[calc(100vh-2rem)] bg-white border border-[#DCE6D3] rounded-2xl shadow-xs overflow-hidden"
    >
      {/* بخش برند و پروفایل */}
      <div className="p-4 border-b border-[#DCE6D3] space-y-3">
        <div className="flex items-center gap-2.5">
          <img
            src={logoUrl}
            alt={`لوگوی ${brandName}`}
            className="boteh-logo-img w-10 h-10 object-contain rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-1 shrink-0"
          />
          <div className="min-w-0">
            <div
              className="text-xl text-[#002D1E] leading-tight truncate"
              style={{ fontFamily: "Lalezar, Vazirmatn, sans-serif" }}
            >
              {brandName}
            </div>
            <div className="text-[11px] text-[#6E7D66] truncate">
              {tagline || "پیشخوان انبار و سفارش"}
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] px-3 py-2">
          <div className="text-xs font-bold text-[#002D1E] truncate">
            {identity?.name}
          </div>
          <div className="text-[11px] text-[#6E7D66] truncate mt-0.5">
            {roleLabel}
            {isCEO ? "" : ` · ${locationsMap[identity?.location] || ""}`}
          </div>
        </div>

        {/* انتخاب شعبه فعال برای مدیرعامل مستقیم در سایدبار */}
        {isCEO && (
          <div>
            <label className="block text-[11px] font-medium text-[#6E7D66] mb-1">
              شعبه فعال
            </label>
            <select
              aria-label="انتخاب شعبه فعال"
              value={viewLocation}
              onChange={(e) => onChangeViewLocation(e.target.value)}
              className="w-full border border-[#DCE6D3] rounded-xl px-2.5 py-2 text-xs font-semibold text-[#002D1E] bg-white"
            >
              {Object.entries(locationsMap).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* دکمه دسترسی سریع ثبت سفارش برای شعب */}
        {isBranch && (
          <button
            type="button"
            onClick={onQuickNewOrder}
            className="w-full flex items-center justify-center gap-1.5 bg-[#002D1E] hover:opacity-95 text-white rounded-xl py-2.5 text-xs font-semibold transition"
          >
            <Plus size={14} />
            <span>ثبت سفارش از مرکزی</span>
          </button>
        )}
      </div>

      {/* منوی ناوبری عمودی تب‌ها */}
      <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
        {tabs.map((t) => {
          const isActive = activeTab === t.id;
          const badgeCount =
            t.id === "inventory"
              ? lowStockCount
              : t.id === "orders"
              ? pendingOrdersCount
              : 0;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTab(t.id)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                isActive
                  ? "bg-[#002D1E] text-white"
                  : "text-[#445140] hover:bg-[#F7FBF4] hover:text-[#002D1E]"
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="shrink-0 opacity-90">
                  {TAB_ICONS[t.id] || <Package size={16} />}
                </span>
                <span className="truncate">{t.label}</span>
              </span>
              {badgeCount > 0 && (
                <span
                  className={`min-w-[20px] h-5 px-1.5 rounded-full inline-flex items-center justify-center text-[10px] font-bold tabular-nums shrink-0 ${
                    isActive
                      ? "bg-orange-500 text-white"
                      : "bg-orange-600 text-white"
                  }`}
                >
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* خلاصه آماری لحظه‌ای و ابزارهای سریع */}
      <div className="p-3 border-t border-[#DCE6D3] space-y-2.5 bg-[#F7FBF4]/60">
        <div className="grid grid-cols-3 gap-1.5 text-center">
          <div className="rounded-xl bg-white border border-[#DCE6D3] py-1.5 px-1">
            <div className="text-[10px] text-[#6E7D66]">کل اقلام</div>
            <div className="text-xs font-bold text-[#002D1E] tabular-nums mt-0.5">
              {totalItemsCount}
            </div>
          </div>
          <div className="rounded-xl bg-white border border-[#DCE6D3] py-1.5 px-1">
            <div className="text-[10px] text-[#6E7D66]">کمبود</div>
            <div
              className={`text-xs font-bold tabular-nums mt-0.5 ${
                lowStockCount > 0 ? "text-orange-700" : "text-[#002D1E]"
              }`}
            >
              {lowStockCount}
            </div>
          </div>
          <div className="rounded-xl bg-white border border-[#DCE6D3] py-1.5 px-1">
            <div className="text-[10px] text-[#6E7D66]">سفارش باز</div>
            <div className="text-xs font-bold text-[#002D1E] tabular-nums mt-0.5">
              {pendingOrdersCount}
            </div>
          </div>
        </div>

        {(showHrDepartment || showFinanceDepartment) && (
          <div className="grid grid-cols-3 gap-1">
            {showHrDepartment && (
              <button
                type="button"
                onClick={() => onGoDepartment("hr")}
                className="flex items-center justify-center gap-1 rounded-xl bg-white border border-[#DCE6D3] hover:bg-[#EAF6F3] text-[#002D1E] py-2 px-1 text-[11px] font-semibold transition whitespace-nowrap"
              >
                <UsersRound size={12} className="text-[#3F7D4C]" />
                <span>پرسنل</span>
              </button>
            )}
            {showFinanceDepartment && (
              <button
                type="button"
                onClick={() => onGoDepartment("finance")}
                className="flex items-center justify-center gap-1 rounded-xl bg-white border border-[#DCE6D3] hover:bg-[#EAF6F3] text-[#002D1E] py-2 px-1 text-[11px] font-semibold transition whitespace-nowrap"
              >
                <Wallet size={12} className="text-[#3F7D4C]" />
                <span>مالی</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onGoDepartment("portal")}
              className="flex items-center justify-center gap-1 rounded-xl bg-white border border-[#DCE6D3] hover:bg-[#EAF6F3] text-[#445140] py-2 px-1 text-[11px] font-semibold transition whitespace-nowrap"
            >
              <Building2 size={12} />
              <span>پیشخوان</span>
            </button>
          </div>
        )}

        <PWAInstallButton compact className="w-full" />

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onRefresh}
            aria-label="به‌روزرسانی اطلاعات"
            title="به‌روزرسانی"
            className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl bg-white border border-[#DCE6D3] hover:bg-[#EAF6F3] text-[#002D1E] text-[11px] font-medium transition"
          >
            <RefreshCw size={13} />
            <span>بروزرسانی</span>
          </button>
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? "تغییر به حالت روز" : "تغییر به حالت شب"}
            title={darkMode ? "حالت روز" : "حالت شب"}
            className="p-2 rounded-xl bg-white border border-[#DCE6D3] hover:bg-[#EAF6F3] text-[#002D1E] transition"
          >
            {darkMode ? <Sun size={14} className="text-amber-400" /> : <Moon size={14} />}
          </button>
          <button
            type="button"
            onClick={onLogout}
            aria-label="خروج از حساب"
            title="خروج از حساب"
            className="p-2 rounded-xl bg-white border border-[#DCE6D3] hover:bg-red-50 text-red-600 transition"
          >
            <LogOut size={14} />
          </button>
        </div>
      </div>
    </aside>
  );
}
