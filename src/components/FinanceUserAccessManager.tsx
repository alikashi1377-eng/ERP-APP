import React, { useMemo, useState } from "react";
import {
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Wallet,
  Receipt,
  CalendarClock,
  TrendingUp,
  Banknote,
  Check,
  RotateCcw,
  Lock,
  Trash2,
  Building2,
  Search,
} from "lucide-react";
import {
  CustomFinanceAccess,
  getDefaultCustomFinanceAccess,
  getFinancePermissions,
} from "../utils/financeLogic";
import { SectionHelpPopover } from "./SectionHelpPopover";

export interface AccessManageableUser {
  id: string;
  code: string;
  name: string;
  role: string;
  roleLabel?: string;
  location: string;
  locationLabel?: string;
  active?: boolean;
  financeAccess?: CustomFinanceAccess | null;
}

interface FinanceUserAccessManagerProps {
  users: AccessManageableUser[];
  locationsMap: Record<string, string>;
  onSaveUserAccess: (
    userId: string,
    access: CustomFinanceAccess | null
  ) => Promise<void>;
}

const SECTION_ITEMS: Array<{
  key: keyof CustomFinanceAccess["tabs"];
  label: string;
  desc: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}> = [
  {
    key: "closing",
    label: "بستن صندوق شب",
    desc: "ثبت و مشاهده گزارش فروش کارتخوان، نقدی و تنخواه پایان شیفت",
    icon: Wallet,
  },
  {
    key: "invoices",
    label: "فاکتور و تأمین‌کنندگان",
    desc: "ثبت فاکتور خرید، بدهی تأمین‌کنندگان و اتصال به انبار",
    icon: Receipt,
  },
  {
    key: "checks",
    label: "تقویم چک‌های صیادی",
    desc: "مشاهده و پیگیری سررسید چک‌های پرداختی و دریافتی صیاد",
    icon: CalendarClock,
  },
  {
    key: "pnl",
    label: "سود و زیان و پرت پنهان",
    desc: "تحلیل حاشیه سود، هزینه‌های ثابت و مقایسه مصرف انبار با فروش",
    icon: TrendingUp,
  },
  {
    key: "payroll",
    label: "حقوق و دستمزد پرسنل",
    desc: "مشاهده و مدیریت حقوق ثابت، اضافه‌کاری، پاداش KPI و فیش حقوقی",
    icon: Banknote,
  },
];

const QUICK_PRESETS: Array<{
  id: string;
  label: string;
  build: () => CustomFinanceAccess;
}> = [
  {
    id: "cashier_basic",
    label: "فقط صندوق شب",
    build: () => ({
      enabled: true,
      tabs: {
        closing: true,
        invoices: false,
        checks: false,
        pnl: false,
        payroll: false,
      },
      scope: "own",
      canEditAndLock: false,
      canDelete: false,
    }),
  },
  {
    id: "branch_ops",
    label: "سرپرست شعبه (صندوق + فاکتور)",
    build: () => ({
      enabled: true,
      tabs: {
        closing: true,
        invoices: true,
        checks: false,
        pnl: false,
        payroll: false,
      },
      scope: "own",
      canEditAndLock: true,
      canDelete: false,
    }),
  },
  {
    id: "accountant_full",
    label: "حسابدار کامل (همه شعب)",
    build: () => ({
      enabled: true,
      tabs: {
        closing: true,
        invoices: true,
        checks: true,
        pnl: true,
        payroll: true,
      },
      scope: "all",
      canEditAndLock: true,
      canDelete: false,
    }),
  },
  {
    id: "no_access",
    label: "قطع کامل دسترسی مالی",
    build: () => ({
      enabled: true,
      tabs: {
        closing: false,
        invoices: false,
        checks: false,
        pnl: false,
        payroll: false,
      },
      scope: "own",
      canEditAndLock: false,
      canDelete: false,
    }),
  },
];

export function FinanceUserAccessManager({
  users,
  locationsMap,
  onSaveUserAccess,
}: FinanceUserAccessManagerProps) {
  const [search, setSearch] = useState("");
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, CustomFinanceAccess>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState("");

  const manageableUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (users || [])
      .filter((u) => u.role !== "ceo")
      .filter((u) => {
        if (!q) return true;
        return (
          u.name.toLowerCase().includes(q) ||
          u.code.toLowerCase().includes(q) ||
          (u.roleLabel || u.role).toLowerCase().includes(q)
        );
      });
  }, [users, search]);

  const getEffectiveDraft = (u: AccessManageableUser): CustomFinanceAccess => {
    if (drafts[u.id]) return drafts[u.id];
    if (u.financeAccess?.enabled) {
      return {
        ...u.financeAccess,
        tabs: { ...u.financeAccess.tabs },
      };
    }
    return {
      ...getDefaultCustomFinanceAccess(u.role),
      enabled: true,
    };
  };

  const updateDraft = (
    u: AccessManageableUser,
    updater: (cur: CustomFinanceAccess) => CustomFinanceAccess
  ) => {
    const current = getEffectiveDraft(u);
    setDrafts((prev) => ({
      ...prev,
      [u.id]: updater(current),
    }));
  };

  const handleSave = async (u: AccessManageableUser) => {
    const next = { ...getEffectiveDraft(u), enabled: true };
    setSavingId(u.id);
    setStatusMsg("");
    try {
      await onSaveUserAccess(u.id, next);
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[u.id];
        return copy;
      });
      setStatusMsg(`دسترسی اختصاصی «${u.name}» ذخیره و فوراً اعمال شد.`);
    } finally {
      setSavingId(null);
    }
  };

  const handleResetToDefault = async (u: AccessManageableUser) => {
    setSavingId(u.id);
    setStatusMsg("");
    try {
      await onSaveUserAccess(u.id, null);
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[u.id];
        return copy;
      });
      setStatusMsg(`دسترسی «${u.name}» به حالت پیش‌فرض سمت (${u.roleLabel || u.role}) برگشت.`);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-3">
      {/* هدر */}
      <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck size={18} className="text-[#3F7D4C] shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-[#002D1E] truncate">
              مدیریت دسترسی افراد در بخش مالی و حقوق
            </h2>
            <SectionHelpPopover
              title="تعیین دقیق دسترسی هر فرد"
              size="sm"
              tips={[
                "روی نام هر صندوقدار، حسابدار، سرپرست شعبه یا کارمند بزنید و دقیقاً بخش‌هایی که مجاز به دیدن یا ثبت آن‌هاست را روشن یا خاموش کنید.",
                "هر تغییر بلافاصله در سمت سرور هم اعمال می‌شود؛ بنابراین فرد فقط بخش‌های مجاز خود را می‌بیند و به سایر اطلاعات مالی یا حقوق دیگران دسترسی ندارد.",
              ]}
            />
          </div>

          <div className="relative w-full sm:w-64">
            <Search
              size={14}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6E7D66]"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی نام، کد یا سمت..."
              className="w-full h-9 pr-8 pl-3 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] text-xs text-[#002D1E] focus:bg-white focus:outline-none focus:border-[#002D1E]"
            />
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-xl bg-[#EAF6F3] border border-[#3F7D4C] px-3 py-2 text-xs font-semibold text-[#002D1E] flex items-center gap-2">
            <Check size={14} className="text-[#3F7D4C] shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}
      </div>

      {/* لیست آکاردئونی افراد */}
      <div className="bg-white border border-[#DCE6D3] rounded-2xl overflow-hidden">
        <div className="px-4 py-2.5 bg-[#F7FBF4] border-b border-[#DCE6D3] flex items-center justify-between text-xs">
          <span className="font-bold text-[#002D1E]">
            کاربران سامانه ({manageableUsers.length} نفر — روی نام هر فرد بزنید)
          </span>
          <span className="text-[11px] text-[#6E7D66] hidden sm:inline">
            مدیرعامل همیشه دسترسی کامل دارد
          </span>
        </div>

        {manageableUsers.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6E7D66]">
            کاربری با این مشخصات یافت نشد. از بخش «کاربران» می‌توانید صندوقدار، حسابدار یا پرسنل جدید تعریف کنید.
          </div>
        ) : (
          <div className="divide-y divide-[#DCE6D3]">
            {manageableUsers.map((u) => {
              const isOpen = expandedUserId === u.id;
              const livePerms = getFinancePermissions(u.role, u.financeAccess);
              const draft = getEffectiveDraft(u);
              const hasUnsaved = Boolean(drafts[u.id]);
              const isCustomized = Boolean(u.financeAccess?.enabled);
              const locLabel =
                u.location === "all"
                  ? "همه شعب"
                  : locationsMap[u.location] || u.locationLabel || u.location;

              const activeSectionNames = SECTION_ITEMS.filter((s) =>
                livePerms.allowedTabs.includes(s.key)
              ).map((s) => s.label);

              return (
                <div key={u.id}>
                  {/* ردیف خلاصه آکاردئون */}
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setExpandedUserId(isOpen ? null : u.id)}
                    className="w-full text-right px-3.5 sm:px-4 py-3 hover:bg-[#F7FBF4]/70 transition flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-xs sm:text-sm font-bold text-[#002D1E]">
                          {u.name}
                        </span>
                        <span className="text-[11px] text-[#6E7D66] tabular-nums">
                          کد {u.code}
                        </span>
                        <span className="text-[#DCE6D3]" aria-hidden="true">
                          |
                        </span>
                        <span className="text-[11px] font-medium text-[#445140]">
                          {u.roleLabel || u.role} · {locLabel}
                        </span>
                        {isCustomized && (
                          <span className="text-[10px] font-bold text-[#3F7D4C]">
                            · دسترسی سفارشی
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-[11px] text-[#6E7D66] truncate">
                        {activeSectionNames.length > 0 ? (
                          <>
                            بخش‌های مجاز:{" "}
                            <span className="text-[#002D1E] font-medium">
                              {activeSectionNames.join("، ")}
                            </span>
                            {livePerms.canViewAllBranches ? " (همه شعب)" : " (شعبه خودش)"}
                          </>
                        ) : (
                          <span className="text-orange-700 font-medium">
                            بدون دسترسی به بخش مالی و حقوق
                          </span>
                        )}
                      </div>
                    </div>

                    <span className="w-8 h-8 rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] flex items-center justify-center text-[#002D1E] shrink-0">
                      {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </span>
                  </button>

                  {/* پنل تنظیم دسترسی فرد */}
                  {isOpen && (
                    <div className="px-3.5 sm:px-4 pb-4 pt-3 bg-[#F7FBF4]/60 border-t border-[#DCE6D3]/70 space-y-3.5">
                      {/* الگوهای سریع آماده */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-[#6E7D66] ml-1">
                          الگوی آماده:
                        </span>
                        {QUICK_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => updateDraft(u, () => preset.build())}
                            className="px-2.5 py-1 rounded-lg border border-[#DCE6D3] bg-white hover:bg-[#EAF6F3] text-[11px] font-semibold text-[#002D1E] transition"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      {/* انتخاب ۵ بخش قابل مشاهده */}
                      <div className="space-y-2">
                        <div className="text-xs font-bold text-[#002D1E]">
                          ۱. کدام بخش‌ها برای این فرد قابل مشاهده باشد؟
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {SECTION_ITEMS.map((sec) => {
                            const Icon = sec.icon;
                            const checked = Boolean(draft.tabs[sec.key]);
                            return (
                              <button
                                key={sec.key}
                                type="button"
                                role="switch"
                                aria-checked={checked}
                                onClick={() =>
                                  updateDraft(u, (cur) => ({
                                    ...cur,
                                    enabled: true,
                                    tabs: {
                                      ...cur.tabs,
                                      [sec.key]: !cur.tabs[sec.key],
                                    },
                                  }))
                                }
                                className={`text-right rounded-xl border p-3 transition flex items-start justify-between gap-2.5 ${
                                  checked
                                    ? "bg-white border-[#3F7D4C] shadow-2xs"
                                    : "bg-white/60 border-[#DCE6D3] opacity-75 hover:opacity-100"
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#002D1E]">
                                    <Icon
                                      size={14}
                                      className={
                                        checked ? "text-[#3F7D4C]" : "text-[#6E7D66]"
                                      }
                                    />
                                    <span>{sec.label}</span>
                                  </div>
                                  <div className="text-[10px] text-[#6E7D66] leading-4 mt-1">
                                    {sec.desc}
                                  </div>
                                </div>
                                <span
                                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${
                                    checked
                                      ? "bg-[#3F7D4C] border-[#3F7D4C] text-white"
                                      : "bg-white border-[#DCE6D3]"
                                  }`}
                                >
                                  {checked && <Check size={12} />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* محدوده شعبه و سطح اختیارات */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
                        {/* محدوده شعب */}
                        <div className="rounded-xl bg-white border border-[#DCE6D3] p-3 space-y-2">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-[#002D1E]">
                            <Building2 size={14} className="text-[#3F7D4C]" />
                            <span>۲. محدوده شعب مجاز</span>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft(u, (cur) => ({
                                  ...cur,
                                  enabled: true,
                                  scope: "own",
                                }))
                              }
                              className={`py-2 px-2.5 rounded-xl border text-xs font-semibold transition ${
                                draft.scope === "own"
                                  ? "bg-[#002D1E] text-white border-[#002D1E]"
                                  : "bg-[#F7FBF4] text-[#445140] border-[#DCE6D3]"
                              }`}
                            >
                              فقط شعبه خودش ({locLabel})
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft(u, (cur) => ({
                                  ...cur,
                                  enabled: true,
                                  scope: "all",
                                }))
                              }
                              className={`py-2 px-2.5 rounded-xl border text-xs font-semibold transition ${
                                draft.scope === "all"
                                  ? "bg-[#002D1E] text-white border-[#002D1E]"
                                  : "bg-[#F7FBF4] text-[#445140] border-[#DCE6D3]"
                              }`}
                            >
                              مشاهده و گزارش همه شعب
                            </button>
                          </div>
                        </div>

                        {/* سطح اختیارات تغییر و حذف */}
                        <div className="rounded-xl bg-white border border-[#DCE6D3] p-3 space-y-2">
                          <div className="text-xs font-bold text-[#002D1E]">
                            ۳. سطح اختیارات ویرایش، قفل و حذف
                          </div>
                          <div className="space-y-2">
                            <label className="flex items-center justify-between gap-2 text-xs text-[#002D1E] cursor-pointer">
                              <span className="flex items-center gap-1.5">
                                <Lock size={13} className="text-[#3F7D4C]" />
                                <span>تأیید و قفل صندوق، ثبت پرداخت فاکتور و مدیریت چک</span>
                              </span>
                              <input
                                type="checkbox"
                                checked={draft.canEditAndLock}
                                onChange={(e) =>
                                  updateDraft(u, (cur) => ({
                                    ...cur,
                                    enabled: true,
                                    canEditAndLock: e.target.checked,
                                  }))
                                }
                                className="w-4 h-4 accent-[#002D1E]"
                              />
                            </label>
                            <label className="flex items-center justify-between gap-2 text-xs text-[#002D1E] cursor-pointer">
                              <span className="flex items-center gap-1.5">
                                <Trash2 size={13} className="text-red-600" />
                                <span>اجازه حذف اسناد باز (صندوق‌های قفل‌شده فقط توسط مدیرعامل)</span>
                              </span>
                              <input
                                type="checkbox"
                                checked={draft.canDelete}
                                onChange={(e) =>
                                  updateDraft(u, (cur) => ({
                                    ...cur,
                                    enabled: true,
                                    canDelete: e.target.checked,
                                  }))
                                }
                                className="w-4 h-4 accent-[#002D1E]"
                              />
                            </label>
                          </div>
                        </div>
                      </div>

                      {/* دکمه‌های ذخیره و بازنشانی */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DCE6D3]">
                        {isCustomized ? (
                          <button
                            type="button"
                            disabled={savingId === u.id}
                            onClick={() => handleResetToDefault(u)}
                            className="h-9 px-3 rounded-xl border border-[#DCE6D3] bg-white text-xs font-semibold text-[#445140] hover:text-[#002D1E] inline-flex items-center gap-1.5"
                          >
                            <RotateCcw size={13} />
                            <span>بازگشت به پیش‌فرض سمت</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#6E7D66]">
                            در حال استفاده از دسترسی پیش‌فرض سمت ({u.roleLabel || u.role})
                          </span>
                        )}

                        <button
                          type="button"
                          disabled={savingId === u.id}
                          onClick={() => handleSave(u)}
                          className="h-9 px-4 rounded-xl bg-[#002D1E] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Check size={14} />
                          <span>
                            {savingId === u.id
                              ? "در حال ذخیره..."
                              : hasUnsaved
                              ? "ذخیره دسترسی اختصاصی"
                              : "ثبت و فعال‌سازی دسترسی"}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
