/**
 * ماژول منطق دپارتمان «مالی، بستن صندوق و سود و زیان شعب»
 * بومی‌سازی‌شده برای کسب‌وکارهای ایران:
 * - بستن صندوق شب (کارتخوان، کارت‌به‌کارت، نقد، آنلاین، تنخواه، تعداد رسید، قفل تأیید سرپرست)
 * - فاکتور خرید (رسمی/ارزش افزوده ۱۰٪، پرداخت‌های مرحله‌ای، اتصال مستقیم به موجودی و قیمت انبار)
 * - تقویم چک‌های صیادی (شناسه ۱۶ رقمی صیاد، وضعیت ثبت صیادی، بانک‌های ایران، وضعیت پاس/برگشتی)
 * - هزینه‌های ثابت ماهانه و محاسبه سود ناخالص و سود خالص عملیاتی + کشف پرت پنهان
 * - ماتریس دسترسی امن نقش‌ها (مدیرعامل، مسئول مالی/حسابدار، سرپرست شعبه، صندوقدار، کارمند)
 */

import { InventoryItem, OrderRecord, WasteEntry, toEnglishDigits } from "./botehLogic";
import { formatIsoAsJalali } from "./jalali";

export interface PosClosingEntry {
  id: string;
  dateIso: string; // YYYY-MM-DD
  dateLabel: string; // تاریخ شمسی نمایشی
  location: string;
  posSales: number; // فروش کارتخوان (تومان)
  cardToCardSales?: number; // واریز کارت‌به‌کارت مستقیم (تومان)
  cashSales: number; // فروش نقدی (تومان)
  onlineSales: number; // فروش آنلاین / اسنپ‌فود / تپسی‌فود (تومان)
  pettyCash: number; // هزینه تنخواه روزانه از صندوق (تومان)
  expectedTotal: number; // جمع فروش ثبت‌شده در نرم‌افزار صندوق (تومان)
  receiptCount?: number; // تعداد فاکتور/رسید روز برای محاسبه میانگین سبد خرید
  note?: string;
  recordedBy: string;
  createdAtMs: number;
  locked?: boolean; // قفل و تأییدشده توسط سرپرست/حسابدار/مدیرعامل
  lockedBy?: string;
  lockedAtLabel?: string;
}

export type InvoiceCategory =
  | "لبنیات و شیر"
  | "میوه و صیفی"
  | "خشکبار و مغزیجات"
  | "مواد اولیه و طعم‌دهنده"
  | "بسته‌بندی و ظروف"
  | "تجهیزات و تعمیرات"
  | "سایر";

export const INVOICE_CATEGORIES: InvoiceCategory[] = [
  "لبنیات و شیر",
  "میوه و صیفی",
  "خشکبار و مغزیجات",
  "مواد اولیه و طعم‌دهنده",
  "بسته‌بندی و ظروف",
  "تجهیزات و تعمیرات",
  "سایر",
];

export type PaymentMethodType = "card" | "sheba" | "cash" | "check";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethodType, string> = {
  card: "کارت‌به‌کارت",
  sheba: "پایا / شبا",
  cash: "نقدی / صندوق",
  check: "چک صیادی",
};

export interface InvoicePayment {
  id: string;
  amount: number;
  method: PaymentMethodType;
  dateIso: string;
  dateLabel: string;
  refCode?: string;
  recordedBy: string;
}

export interface InvoiceLinkedItem {
  itemId: string;
  itemName: string;
  quantity: number;
  unit: string;
  unitPrice: number;
}

export interface SupplierInvoice {
  id: string;
  supplierName: string;
  category: InvoiceCategory;
  invoiceNumber?: string;
  dateIso?: string;
  dateLabel: string;
  dueDateIso?: string; // YYYY-MM-DD
  totalAmount: number;
  paidAmount: number;
  isOfficial?: boolean; // فاکتور رسمی دارای ارزش افزوده
  vatPercent?: number; // درصد ارزش افزوده (در ایران پیش‌فرض ۱۰٪)
  paymentMethod?: "cash" | "credit" | "check";
  linkedItems?: InvoiceLinkedItem[]; // اقلام انبار متصل‌شده به این فاکتور
  syncedToInventory?: boolean; // آیا موجودی و قیمت انبار با این فاکتور به‌روزرسانی شده است؟
  payments?: InvoicePayment[]; // تاریخچه پرداخت‌های مرحله‌ای
  location: string;
  note?: string;
  recordedBy: string;
  createdAtMs: number;
}

export type CheckStatus = "pending" | "cleared" | "bounced";
export type CheckType = "payable" | "receivable";
export type SayyadStatus = "unregistered" | "registered" | "confirmed";

export const SAYYAD_STATUS_LABELS: Record<SayyadStatus, string> = {
  unregistered: "ثبت‌نشده در صیاد",
  registered: "ثبت‌شده در سامانه صیاد",
  confirmed: "تأییدشده توسط گیرنده",
};

export const IRANIAN_BANKS: readonly string[] = [
  "بانک ملت",
  "بانک ملی ایران",
  "بانک سامان",
  "بانک پاسارگاد",
  "بانک صادرات",
  "بانک تجارت",
  "بانک سپه",
  "بانک پارسیان",
  "بانک کشاورزی",
  "بانک رفاه کارگران",
  "بانک اقتصاد نوین",
  "بانک شهر",
  "بانک سینا",
  "بلوبانک (سامان)",
  "سایر بانک‌ها",
];

export interface CheckRecord {
  id: string;
  type: CheckType; // payable: پرداختی (چک ما به تأمین‌کننده) | receivable: دریافتی
  payee: string; // در وجه / صادرکننده
  bankName: string;
  checkNumber: string; // شماره سریال چک
  sayyadId?: string; // شناسه صیادی ۱۶ رقمی
  sayyadStatus?: SayyadStatus;
  location?: string; // شعبه مرتبط یا all
  linkedInvoiceId?: string;
  amount: number;
  dueDateIso: string; // YYYY-MM-DD
  dueDateLabel: string;
  status: CheckStatus;
  note?: string;
  createdAtMs: number;
}

export type FixedExpenseCategory =
  | "اجاره"
  | "آب و برق و گاز"
  | "حقوق و بیمه"
  | "تبلیغات و پیک"
  | "تعمیرات و نگهداری"
  | "سایر";

export const FIXED_EXPENSE_CATEGORIES: FixedExpenseCategory[] = [
  "اجاره",
  "آب و برق و گاز",
  "حقوق و بیمه",
  "تبلیغات و پیک",
  "تعمیرات و نگهداری",
  "سایر",
];

export interface FixedExpenseItem {
  id: string;
  title: string;
  category: FixedExpenseCategory;
  amount: number;
  location: string;
  dueDayOfMonth?: number; // روز پرداخت در ماه شمسی (۱ تا ۳۰)
  paidThisMonth: boolean;
  note?: string;
}

export interface FinanceStateData {
  closings: PosClosingEntry[];
  invoices: SupplierInvoice[];
  checks: CheckRecord[];
  fixedExpenses: FixedExpenseItem[];
  targetCogsPercent: number; // نسبت هدف بهای تمام‌شده مواد اولیه به فروش (پیش‌فرض ۳۴٪ برای جلاتو)
  maxWastePercent: number; // سقف مجاز ضایعات نسبت به فروش (پیش‌فرض ۳٪)
}

export type FinanceTabKey = "closing" | "invoices" | "checks" | "pnl" | "payroll";

export interface CustomFinanceAccess {
  enabled: boolean;
  tabs: {
    closing: boolean;
    invoices: boolean;
    checks: boolean;
    pnl: boolean;
    payroll: boolean;
  };
  scope: "own" | "all";
  canEditAndLock: boolean;
  canDelete: boolean;
}

export interface FinanceRolePermissions {
  role: string;
  isCustomized: boolean;
  canAccessFinance: boolean;
  canAccessPayroll: boolean;
  canViewAllBranches: boolean;
  allowedTabs: FinanceTabKey[];
  canCreateClosing: boolean;
  canLockClosing: boolean;
  canUnlockOrDeleteLockedClosing: boolean;
  canDeleteUnlockedClosing: boolean;
  canManageInvoices: boolean;
  canDeleteInvoices: boolean;
  canManageChecks: boolean;
  canManageFixedExpenses: boolean;
  canEditPnlTargets: boolean;
  accessSummary: string;
}

export function getDefaultCustomFinanceAccess(role?: string): CustomFinanceAccess {
  switch (role) {
    case "ceo":
      return {
        enabled: false,
        tabs: { closing: true, invoices: true, checks: true, pnl: true, payroll: true },
        scope: "all",
        canEditAndLock: true,
        canDelete: true,
      };
    case "accountant":
      return {
        enabled: false,
        tabs: { closing: true, invoices: true, checks: true, pnl: true, payroll: true },
        scope: "all",
        canEditAndLock: true,
        canDelete: true,
      };
    case "branch_manager":
      return {
        enabled: false,
        tabs: { closing: true, invoices: true, checks: true, pnl: true, payroll: true },
        scope: "own",
        canEditAndLock: true,
        canDelete: false,
      };
    case "cashier":
      return {
        enabled: false,
        tabs: { closing: true, invoices: false, checks: false, pnl: false, payroll: false },
        scope: "own",
        canEditAndLock: false,
        canDelete: false,
      };
    default:
      return {
        enabled: false,
        tabs: { closing: false, invoices: false, checks: false, pnl: false, payroll: false },
        scope: "own",
        canEditAndLock: false,
        canDelete: false,
      };
  }
}

export function sanitizeCustomFinanceAccess(
  raw: unknown
): CustomFinanceAccess | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (obj.enabled !== true) return null;
  const tabsRaw = (obj.tabs && typeof obj.tabs === "object"
    ? obj.tabs
    : {}) as Record<string, unknown>;
  return {
    enabled: true,
    tabs: {
      closing: Boolean(tabsRaw.closing),
      invoices: Boolean(tabsRaw.invoices),
      checks: Boolean(tabsRaw.checks),
      pnl: Boolean(tabsRaw.pnl),
      payroll: Boolean(tabsRaw.payroll),
    },
    scope: obj.scope === "all" ? "all" : "own",
    canEditAndLock: Boolean(obj.canEditAndLock),
    canDelete: Boolean(obj.canDelete),
  };
}

/**
 * ماتریس دسترسی امن دپارتمان مالی (مشترک بین کلاینت و سرور)
 * در صورتی که مدیرعامل برای فردی دسترسی اختصاصی تعریف کرده باشد، دقیقاً همان دسترسی‌ها اعمال می‌شوند.
 */
export function getFinancePermissions(
  role?: string,
  customAccess?: CustomFinanceAccess | null
): FinanceRolePermissions {
  // مدیرعامل همیشه دسترسی کامل دارد و قابل محدود شدن نیست
  if (role === "ceo") {
    return {
      role: "ceo",
      isCustomized: false,
      canAccessFinance: true,
      canAccessPayroll: true,
      canViewAllBranches: true,
      allowedTabs: ["closing", "invoices", "checks", "pnl", "payroll"],
      canCreateClosing: true,
      canLockClosing: true,
      canUnlockOrDeleteLockedClosing: true,
      canDeleteUnlockedClosing: true,
      canManageInvoices: true,
      canDeleteInvoices: true,
      canManageChecks: true,
      canManageFixedExpenses: true,
      canEditPnlTargets: true,
      accessSummary:
        "دسترسی کامل به تمام شعب، صندوق، فاکتورها، چک‌های صیادی، سود و زیان و حقوق پرسنل.",
    };
  }

  const custom = sanitizeCustomFinanceAccess(customAccess);
  if (custom) {
    const allowedTabs: FinanceTabKey[] = [];
    if (custom.tabs.closing) allowedTabs.push("closing");
    if (custom.tabs.invoices) allowedTabs.push("invoices");
    if (custom.tabs.checks) allowedTabs.push("checks");
    if (custom.tabs.pnl) allowedTabs.push("pnl");
    if (custom.tabs.payroll) allowedTabs.push("payroll");

    const canAccessFinance = allowedTabs.length > 0;
    const canEdit = custom.canEditAndLock;
    const canDel = custom.canDelete;

    return {
      role: role || "staff",
      isCustomized: true,
      canAccessFinance,
      canAccessPayroll: custom.tabs.payroll,
      canViewAllBranches: custom.scope === "all",
      allowedTabs,
      canCreateClosing: custom.tabs.closing,
      canLockClosing: custom.tabs.closing && canEdit,
      canUnlockOrDeleteLockedClosing: false,
      canDeleteUnlockedClosing: custom.tabs.closing && canDel,
      canManageInvoices: custom.tabs.invoices && canEdit,
      canDeleteInvoices: custom.tabs.invoices && canDel,
      canManageChecks: custom.tabs.checks && canEdit,
      canManageFixedExpenses: custom.tabs.pnl && canEdit,
      canEditPnlTargets: false,
      accessSummary: canAccessFinance
        ? `دسترسی اختصاصی تعریف‌شده توسط مدیرعامل (${custom.scope === "all" ? "همه شعب" : "فقط شعبه خود"})`
        : "دسترسی مالی برای این حساب غیرفعال شده است.",
    };
  }

  switch (role) {
    case "accountant":
      return {
        role: "accountant",
        isCustomized: false,
        canAccessFinance: true,
        canAccessPayroll: true,
        canViewAllBranches: true,
        allowedTabs: ["closing", "invoices", "checks", "pnl", "payroll"],
        canCreateClosing: true,
        canLockClosing: true,
        canUnlockOrDeleteLockedClosing: false,
        canDeleteUnlockedClosing: true,
        canManageInvoices: true,
        canDeleteInvoices: true,
        canManageChecks: true,
        canManageFixedExpenses: true,
        canEditPnlTargets: false,
        accessSummary:
          "دسترسی مالی تمام شعب: صندوق، فاکتورها، چک‌های صیادی، سود و زیان و حقوق پرسنل.",
      };
    case "branch_manager":
      return {
        role: "branch_manager",
        isCustomized: false,
        canAccessFinance: true,
        canAccessPayroll: true,
        canViewAllBranches: false,
        allowedTabs: ["closing", "invoices", "checks", "pnl", "payroll"],
        canCreateClosing: true,
        canLockClosing: true,
        canUnlockOrDeleteLockedClosing: false,
        canDeleteUnlockedClosing: true,
        canManageInvoices: true,
        canDeleteInvoices: false,
        canManageChecks: false,
        canManageFixedExpenses: false,
        canEditPnlTargets: false,
        accessSummary:
          "محدود به شعبه خود: ثبت و تأیید صندوق شب، فاکتور شعبه و مشاهده چک، سود و زیان و حقوق.",
      };
    case "cashier":
      return {
        role: "cashier",
        isCustomized: false,
        canAccessFinance: true,
        canAccessPayroll: false,
        canViewAllBranches: false,
        allowedTabs: ["closing"],
        canCreateClosing: true,
        canLockClosing: false,
        canUnlockOrDeleteLockedClosing: false,
        canDeleteUnlockedClosing: false,
        canManageInvoices: false,
        canDeleteInvoices: false,
        canManageChecks: false,
        canManageFixedExpenses: false,
        canEditPnlTargets: false,
        accessSummary:
          "فقط ثبت گزارش بستن صندوق پایان شیفت شعبه خود (بدون دسترسی به فاکتورها، چک‌ها، سود و زیان و حقوق).",
      };
    default:
      return {
        role: role || "staff",
        isCustomized: false,
        canAccessFinance: false,
        canAccessPayroll: false,
        canViewAllBranches: false,
        allowedTabs: [],
        canCreateClosing: false,
        canLockClosing: false,
        canUnlockOrDeleteLockedClosing: false,
        canDeleteUnlockedClosing: false,
        canManageInvoices: false,
        canDeleteInvoices: false,
        canManageChecks: false,
        canManageFixedExpenses: false,
        canEditPnlTargets: false,
        accessSummary: "دسترسی مالی تعریف نشده است.",
      };
  }
}

/**
 * فیلتر کردن داده مالی در سمت سرور هنگام خواندن (GET) مطابق نقش و دسترسی اختصاصی کاربر
 */
export function filterFinanceForRole(
  data: FinanceStateData,
  role: string,
  userLocation: string,
  customAccess?: CustomFinanceAccess | null
): FinanceStateData {
  const perms = getFinancePermissions(role, customAccess);
  if (!perms.canAccessFinance) {
    return {
      closings: [],
      invoices: [],
      checks: [],
      fixedExpenses: [],
      targetCogsPercent: 34,
      maxWastePercent: 3,
    };
  }
  const allowAll = perms.canViewAllBranches;
  const allowClosing =
    perms.allowedTabs.includes("closing") || perms.allowedTabs.includes("pnl");
  const allowInvoices =
    perms.allowedTabs.includes("invoices") || perms.allowedTabs.includes("pnl");
  const allowChecks = perms.allowedTabs.includes("checks");
  const allowPnl = perms.allowedTabs.includes("pnl");

  return {
    closings: allowClosing
      ? allowAll
        ? data.closings || []
        : (data.closings || []).filter((c) => c.location === userLocation)
      : [],
    invoices: allowInvoices
      ? allowAll
        ? data.invoices || []
        : (data.invoices || []).filter((i) => i.location === userLocation)
      : [],
    checks: allowChecks
      ? allowAll
        ? data.checks || []
        : (data.checks || []).filter(
            (ch) => !ch.location || ch.location === "all" || ch.location === userLocation
          )
      : [],
    fixedExpenses: allowPnl
      ? allowAll
        ? data.fixedExpenses || []
        : (data.fixedExpenses || []).filter(
            (fx) => fx.location === "all" || fx.location === userLocation
          )
      : [],
    targetCogsPercent: allowPnl ? data.targetCogsPercent || 34 : 34,
    maxWastePercent: allowPnl ? data.maxWastePercent || 3 : 3,
  };
}

/**
 * ادغام امن نوشتن داده مالی در سمت سرور (PUT) مطابق مجوز دقیق کاربر (نقش + دسترسی اختصاصی مدیرعامل).
 * هیچ کاربری نمی‌تواند داده‌های شعب یا بخش‌هایی که به آن‌ها دسترسی ندارد، یا اسناد قفل‌شده را دستکاری کند.
 */
export function mergeFinanceWriteForRole(
  prev: FinanceStateData,
  incoming: FinanceStateData,
  role: string,
  userLocation: string,
  customAccess?: CustomFinanceAccess | null
): { allowed: boolean; merged?: FinanceStateData; error?: string } {
  const perms = getFinancePermissions(role, customAccess);
  if (!perms.canAccessFinance) {
    return { allowed: false, error: "finance_forbidden" };
  }
  if (role === "ceo") {
    return { allowed: true, merged: incoming };
  }

  const inScope = (loc?: string) =>
    perms.canViewAllBranches || loc === userLocation;

  // ۱) بستن صندوق شب
  let nextClosings: PosClosingEntry[] = prev.closings || [];
  if (perms.canCreateClosing) {
    const prevClosings = prev.closings || [];
    const outOfScopeClosings = prevClosings.filter((c) => !inScope(c.location));
    const prevInScope = prevClosings.filter((c) => inScope(c.location));
    const prevIds = new Set(prevInScope.map((c) => c.id));

    if (!perms.canLockClosing && !perms.canDeleteUnlockedClosing) {
      // حالت فقط ثبت (مثل صندوقدار): فقط افزودن گزارش جدید برای شعبه مجاز؛ ویرایش یا حذف قبلی مسدود است
      const added = (incoming.closings || [])
        .filter((c) => c && c.id && !prevIds.has(c.id) && inScope(c.location))
        .map((c) => ({
          ...c,
          locked: false,
          lockedBy: undefined,
          lockedAtLabel: undefined,
        }));
      nextClosings = [...added, ...prevInScope, ...outOfScopeClosings];
    } else {
      // می‌تواند گزارش جدید بسازد/قفل کند؛ اسناد قفل‌شده قبلی همیشه حفظ می‌شوند
      const prevLockedInScope = prevInScope.filter((c) => c.locked);
      const lockedIds = new Set(prevLockedInScope.map((c) => c.id));
      const incomingInScope = (incoming.closings || []).filter(
        (c) => inScope(c.location) && !lockedIds.has(c.id)
      );
      if (perms.canDeleteUnlockedClosing) {
        nextClosings = [...prevLockedInScope, ...incomingInScope, ...outOfScopeClosings];
      } else {
        // بدون اجازه حذف: اسناد قبلی در محدوده که در incoming نبودند حفظ می‌شوند
        const incIds = new Set(incomingInScope.map((c) => c.id));
        const preservedUnlocked = prevInScope.filter(
          (c) => !c.locked && !incIds.has(c.id)
        );
        nextClosings = [
          ...prevLockedInScope,
          ...incomingInScope,
          ...preservedUnlocked,
          ...outOfScopeClosings,
        ];
      }
    }
  }

  // ۲) فاکتورهای خرید
  let nextInvoices: SupplierInvoice[] = prev.invoices || [];
  if (perms.canManageInvoices) {
    const prevInvoices = prev.invoices || [];
    const outOfScopeInv = prevInvoices.filter((i) => !inScope(i.location));
    const prevInScopeInv = prevInvoices.filter((i) => inScope(i.location));
    const incomingInScopeInv = (incoming.invoices || []).filter((i) =>
      inScope(i.location)
    );
    if (perms.canDeleteInvoices) {
      nextInvoices = [...incomingInScopeInv, ...outOfScopeInv];
    } else {
      const incIds = new Set(incomingInScopeInv.map((i) => i.id));
      const preserved = prevInScopeInv.filter((i) => !incIds.has(i.id));
      nextInvoices = [...incomingInScopeInv, ...preserved, ...outOfScopeInv];
    }
  }

  // ۳) چک‌های صیادی
  let nextChecks: CheckRecord[] = prev.checks || [];
  if (perms.canManageChecks) {
    const prevChecks = prev.checks || [];
    const checkInScope = (ch: CheckRecord) =>
      perms.canViewAllBranches ||
      !ch.location ||
      ch.location === "all" ||
      ch.location === userLocation;
    const outOfScopeChecks = prevChecks.filter((c) => !checkInScope(c));
    const prevInScopeChecks = prevChecks.filter(checkInScope);
    const incomingInScopeChecks = (incoming.checks || []).filter(checkInScope);
    if (perms.canDeleteInvoices || !perms.isCustomized || customAccess?.canDelete) {
      nextChecks = [...incomingInScopeChecks, ...outOfScopeChecks];
    } else {
      const incIds = new Set(incomingInScopeChecks.map((c) => c.id));
      const preserved = prevInScopeChecks.filter((c) => !incIds.has(c.id));
      nextChecks = [...incomingInScopeChecks, ...preserved, ...outOfScopeChecks];
    }
  }

  // ۴) هزینه‌های ثابت
  let nextFixedExpenses: FixedExpenseItem[] = prev.fixedExpenses || [];
  if (perms.canManageFixedExpenses) {
    const prevFx = prev.fixedExpenses || [];
    const fxInScope = (fx: FixedExpenseItem) =>
      perms.canViewAllBranches || fx.location === userLocation;
    const outOfScopeFx = prevFx.filter((f) => !fxInScope(f));
    const incomingInScopeFx = (incoming.fixedExpenses || []).filter(fxInScope);
    nextFixedExpenses = [...incomingInScopeFx, ...outOfScopeFx];
  }

  // اطمینان از اینکه در حالت فقط-ثبت بدون تغییر مجاز (مثلاً تلاش صندوقدار برای حذف گزارش)، درخواست رد شود
  const canOnlyAppendClosing =
    perms.canCreateClosing &&
    !perms.canLockClosing &&
    !perms.canDeleteUnlockedClosing &&
    !perms.canManageInvoices &&
    !perms.canManageChecks &&
    !perms.canManageFixedExpenses;

  if (canOnlyAppendClosing && nextClosings.length === (prev.closings || []).length) {
    return { allowed: false, error: "cashier_append_closing_only" };
  }

  return {
    allowed: true,
    merged: {
      closings: nextClosings,
      invoices: nextInvoices,
      checks: nextChecks,
      fixedExpenses: nextFixedExpenses,
      targetCogsPercent: prev.targetCogsPercent || 34,
      maxWastePercent: prev.maxWastePercent || 3,
    },
  };
}

export function validateSayyadId(raw?: string): {
  valid: boolean;
  digits: string;
  formatted: string;
} {
  const digits = toEnglishDigits(String(raw || "")).replace(/[^\d]/g, "");
  const formatted = digits.replace(/(\d{4})(?=\d)/g, "$1-");
  return {
    valid: digits.length === 16,
    digits,
    formatted,
  };
}

export function formatToman(amount: number): string {
  const n = Math.round(Number(amount) || 0);
  const abs = Math.abs(n).toLocaleString("fa-IR");
  return n < 0 ? `-${abs}` : abs;
}

export function isoDaysFromNow(offsetDays: number, nowMs = Date.now()): string {
  const d = new Date(nowMs + offsetDays * 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function persianDateFromIso(iso?: string): string {
  return formatIsoAsJalali(iso, false);
}

export interface ClosingTotals {
  actualTotal: number; // کارتخوان + کارت‌به‌کارت + نقد + آنلاین
  netCashInDrawer: number; // نقد - تنخواه
  variance: number; // actualTotal - expectedTotal (مثبت = مازاد، منفی = کسری صندوق)
  hasAbnormalVariance: boolean;
  averageTicket: number; // میانگین هر فیش در صورت ثبت تعداد رسید
}

export function computeClosingTotals(entry: {
  posSales: number;
  cardToCardSales?: number;
  cashSales: number;
  onlineSales: number;
  pettyCash: number;
  expectedTotal: number;
  receiptCount?: number;
}): ClosingTotals {
  const pos = Math.max(0, Number(entry.posSales) || 0);
  const cardToCard = Math.max(0, Number(entry.cardToCardSales) || 0);
  const cash = Math.max(0, Number(entry.cashSales) || 0);
  const online = Math.max(0, Number(entry.onlineSales) || 0);
  const petty = Math.max(0, Number(entry.pettyCash) || 0);
  const expected = Math.max(0, Number(entry.expectedTotal) || 0);
  const receipts = Math.max(0, Math.round(Number(entry.receiptCount) || 0));

  const actualTotal = pos + cardToCard + cash + online;
  const netCashInDrawer = cash - petty;
  const variance = expected > 0 ? actualTotal - expected : 0;
  const threshold = Math.max(150000, Math.round(expected * 0.015));
  const hasAbnormalVariance = expected > 0 && Math.abs(variance) >= threshold;
  const averageTicket = receipts > 0 ? Math.round(actualTotal / receipts) : 0;

  return {
    actualTotal,
    netCashInDrawer,
    variance,
    hasAbnormalVariance,
    averageTicket,
  };
}

export interface SupplierDebtItem {
  supplierName: string;
  invoiceCount: number;
  totalBilled: number;
  totalPaid: number;
  remainingDebt: number;
}

export function computeSupplierDebtSummary(invoices: SupplierInvoice[]): {
  totalBilled: number;
  totalPaid: number;
  totalDebt: number;
  openInvoicesCount: number;
  syncedToInventoryCount: number;
  bySupplier: SupplierDebtItem[];
} {
  let totalBilled = 0;
  let totalPaid = 0;
  let openInvoicesCount = 0;
  let syncedToInventoryCount = 0;
  const map = new Map<string, SupplierDebtItem>();

  for (const inv of invoices || []) {
    const total = Math.max(0, Number(inv.totalAmount) || 0);
    const paid = Math.min(total, Math.max(0, Number(inv.paidAmount) || 0));
    const debt = Math.max(0, total - paid);
    totalBilled += total;
    totalPaid += paid;
    if (debt > 0) openInvoicesCount += 1;
    if (inv.syncedToInventory) syncedToInventoryCount += 1;

    const key = (inv.supplierName || "تأمین‌کننده نامشخص").trim();
    const cur = map.get(key) || {
      supplierName: key,
      invoiceCount: 0,
      totalBilled: 0,
      totalPaid: 0,
      remainingDebt: 0,
    };
    cur.invoiceCount += 1;
    cur.totalBilled += total;
    cur.totalPaid += paid;
    cur.remainingDebt += debt;
    map.set(key, cur);
  }

  const bySupplier = Array.from(map.values()).sort(
    (a, b) => b.remainingDebt - a.remainingDebt || b.totalBilled - a.totalBilled
  );

  return {
    totalBilled,
    totalPaid,
    totalDebt: Math.max(0, totalBilled - totalPaid),
    openInvoicesCount,
    syncedToInventoryCount,
    bySupplier,
  };
}

export type CheckUrgency = "overdue" | "due_soon" | "upcoming" | "cleared" | "bounced";

export interface ClassifiedCheck extends CheckRecord {
  urgency: CheckUrgency;
  daysUntilDue: number;
}

export function classifyChecks(
  checks: CheckRecord[],
  nowMs = Date.now()
): {
  items: ClassifiedCheck[];
  overdueCount: number;
  dueSoonCount: number;
  unregisteredSayyadCount: number;
  dueSoonPayableAmount: number;
  totalPendingPayable: number;
  totalPendingReceivable: number;
} {
  const startOfToday = new Date(nowMs);
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();

  let overdueCount = 0;
  let dueSoonCount = 0;
  let unregisteredSayyadCount = 0;
  let dueSoonPayableAmount = 0;
  let totalPendingPayable = 0;
  let totalPendingReceivable = 0;

  const items: ClassifiedCheck[] = (checks || []).map((c) => {
    const due = new Date(`${c.dueDateIso}T00:00:00`).getTime();
    const daysUntilDue = Number.isNaN(due)
      ? 999
      : Math.round((due - todayMs) / 86400000);

    let urgency: CheckUrgency = "upcoming";
    if (c.status === "cleared") {
      urgency = "cleared";
    } else if (c.status === "bounced") {
      urgency = "bounced";
    } else if (daysUntilDue < 0) {
      urgency = "overdue";
      overdueCount += 1;
    } else if (daysUntilDue <= 7) {
      urgency = "due_soon";
      dueSoonCount += 1;
    }

    if (c.status === "pending") {
      if (c.sayyadStatus === "unregistered" || (!c.sayyadStatus && !c.sayyadId)) {
        unregisteredSayyadCount += 1;
      }
      const amt = Math.max(0, Number(c.amount) || 0);
      if (c.type === "payable") {
        totalPendingPayable += amt;
        if (daysUntilDue <= 7) dueSoonPayableAmount += amt;
      } else {
        totalPendingReceivable += amt;
      }
    }

    return {
      ...c,
      urgency,
      daysUntilDue,
    };
  });

  const urgencyRank: Record<CheckUrgency, number> = {
    bounced: 0,
    overdue: 1,
    due_soon: 2,
    upcoming: 3,
    cleared: 4,
  };

  items.sort(
    (a, b) =>
      urgencyRank[a.urgency] - urgencyRank[b.urgency] ||
      a.daysUntilDue - b.daysUntilDue
  );

  return {
    items,
    overdueCount,
    dueSoonCount,
    unregisteredSayyadCount,
    dueSoonPayableAmount,
    totalPendingPayable,
    totalPendingReceivable,
  };
}

export interface BranchLeakageReport {
  location: string;
  totalSales: number;
  totalPettyCash: number;
  totalCashVariance: number;
  ordersSupplyValue: number; // ارزش حواله‌های ارسالی از انبار مرکزی
  purchaseInvoicesValue: number; // فاکتورهای خرید مستقیم این شعبه
  syncedInvoicesCount: number; // تعداد فاکتورهای همگام‌شده با موجودی انبار
  estimatedConsumptionValue: number; // ارزش کل کالای تحویلی/مصرف‌شده
  recordedWasteValue: number; // ارزش ضایعات ثبت‌شده
  currentInventoryAssetValue: number; // ارزش ریالی موجودی فعلی انبار (قیمت واحد × موجودی)
  fixedExpensesTotal: number; // هزینه‌های ثابت ماهانه (اجاره، قبوض، حقوق...)
  actualCogsPercent: number; // (مصرف + ضایعات) / فروش
  targetCogsPercent: number;
  wastePercentOfSales: number;
  estimatedHiddenLeakage: number; // پرت پنهان برآوردی (تومان)
  estimatedGrossProfit: number; // سود ناخالص (فروش - مواد - ضایعات - تنخواه)
  estimatedNetProfit: number; // سود خالص عملیاتی پس از کسر هزینه‌های ثابت
  anomalyLevel: "normal" | "watch" | "alert";
  anomalyReasons: string[];
}

/**
 * مقایسهٔ فروش واقعی شعبه با مصرف انبار (حواله‌های مرکزی + فاکتورهای مستقیم)، ضایعات ثبت‌شده و هزینه‌های ثابت
 * برای کشف سریع پرت پنهان، کسری غیرعادی و برآورد سود ناخالص و سود خالص.
 */
export function computeBranchVarianceAnalysis(params: {
  location: string;
  closings: PosClosingEntry[];
  orders: OrderRecord[];
  wasteLog: WasteEntry[];
  invoices: SupplierInvoice[];
  inventory: InventoryItem[];
  fixedExpenses?: FixedExpenseItem[];
  targetCogsPercent?: number;
  maxWastePercent?: number;
}): BranchLeakageReport {
  const {
    location,
    closings,
    orders,
    wasteLog,
    invoices,
    inventory,
    fixedExpenses = [],
    targetCogsPercent = 34,
    maxWastePercent = 3,
  } = params;

  const isAll = location === "all";
  const locClosings = (closings || []).filter((c) => isAll || c.location === location);
  const locWaste = (wasteLog || []).filter((w) => isAll || w.location === location);
  const locInvoices = (invoices || []).filter((i) => isAll || i.location === location);
  const locFixed = (fixedExpenses || []).filter(
    (fx) => isAll || fx.location === location || fx.location === "all"
  );
  const locOrders = (orders || []).filter(
    (o) =>
      (isAll || o.sourceLocation === location) &&
      (o.status === "دریافت شد" || o.status === "ارسال شد")
  );

  const priceById = new Map<string, number>();
  const priceByName = new Map<string, number>();
  let currentInventoryAssetValue = 0;
  for (const it of inventory || []) {
    const p = Number(it.unitPrice) || 0;
    const q = Math.max(0, Number(it.quantity) || 0);
    if (p > 0) {
      priceById.set(String(it.id), p);
      priceByName.set(String(it.name), p);
      currentInventoryAssetValue += q * p;
    }
  }

  let totalSales = 0;
  let totalPettyCash = 0;
  let totalCashVariance = 0;
  for (const c of locClosings) {
    const t = computeClosingTotals(c);
    totalSales += t.actualTotal;
    totalPettyCash += Math.max(0, Number(c.pettyCash) || 0);
    totalCashVariance += t.variance;
  }

  let ordersSupplyValue = 0;
  for (const o of locOrders) {
    for (const line of o.items || []) {
      const qty =
        line.receivedQty !== undefined
          ? Number(line.receivedQty)
          : line.shippedQty !== undefined
          ? Number(line.shippedQty)
          : Number(line.quantity) || 0;
      const unitPrice =
        priceById.get(String(line.itemId)) ||
        priceByName.get(String(line.name)) ||
        140000;
      ordersSupplyValue += Math.max(0, qty) * unitPrice;
    }
  }

  const purchaseInvoicesValue = locInvoices.reduce(
    (acc, inv) => acc + Math.max(0, Number(inv.totalAmount) || 0),
    0
  );
  const syncedInvoicesCount = locInvoices.filter((inv) => inv.syncedToInventory).length;

  const recordedWasteValue = locWaste.reduce((acc, w) => {
    const price =
      Number(w.unitPrice) ||
      priceById.get(String(w.itemId)) ||
      priceByName.get(String(w.itemName)) ||
      120000;
    return acc + Math.max(0, Number(w.quantity) || 0) * price;
  }, 0);

  const fixedExpensesTotal = locFixed.reduce(
    (acc, fx) => acc + Math.max(0, Number(fx.amount) || 0),
    0
  );

  const estimatedConsumptionValue = ordersSupplyValue + purchaseInvoicesValue;
  const totalMaterialOutflow = estimatedConsumptionValue + recordedWasteValue;

  const actualCogsPercent =
    totalSales > 0 ? Number(((totalMaterialOutflow / totalSales) * 100).toFixed(1)) : 0;
  const wastePercentOfSales =
    totalSales > 0 ? Number(((recordedWasteValue / totalSales) * 100).toFixed(1)) : 0;

  const expectedMaterialBudget = Math.round((totalSales * targetCogsPercent) / 100);
  const estimatedHiddenLeakage =
    totalSales > 0
      ? Math.max(0, Math.round(totalMaterialOutflow - expectedMaterialBudget - recordedWasteValue))
      : 0;

  const estimatedGrossProfit = Math.round(
    totalSales - totalMaterialOutflow - totalPettyCash
  );
  const estimatedNetProfit = Math.round(estimatedGrossProfit - fixedExpensesTotal);

  const anomalyReasons: string[] = [];
  if (totalSales > 0 && actualCogsPercent > targetCogsPercent + 6) {
    anomalyReasons.push(
      `نسبت مصرف به فروش (${actualCogsPercent}٪) بالاتر از سقف استاندارد (${targetCogsPercent}٪) است.`
    );
  }
  if (totalSales > 0 && wastePercentOfSales > maxWastePercent) {
    anomalyReasons.push(
      `نسبت ضایعات ثبت‌شده (${wastePercentOfSales}٪) از حد مجاز (${maxWastePercent}٪) عبور کرده است.`
    );
  }
  if (totalCashVariance < -200000) {
    anomalyReasons.push(
      `کسری تجمعی صندوق برابر با ${formatToman(Math.abs(totalCashVariance))} تومان ثبت شده است.`
    );
  }
  if (estimatedHiddenLeakage > 1500000) {
    anomalyReasons.push(
      `احتمال پرت پنهان یا ثبت‌نشدن ضایعات به ارزش تقریبی ${formatToman(estimatedHiddenLeakage)} تومان.`
    );
  }

  const anomalyLevel: BranchLeakageReport["anomalyLevel"] =
    anomalyReasons.length >= 2 ||
    (totalSales > 0 && actualCogsPercent > targetCogsPercent + 10) ||
    totalCashVariance < -500000
      ? "alert"
      : anomalyReasons.length === 1
      ? "watch"
      : "normal";

  return {
    location,
    totalSales,
    totalPettyCash,
    totalCashVariance,
    ordersSupplyValue,
    purchaseInvoicesValue,
    syncedInvoicesCount,
    estimatedConsumptionValue,
    recordedWasteValue,
    currentInventoryAssetValue: Math.round(currentInventoryAssetValue),
    fixedExpensesTotal,
    actualCogsPercent,
    targetCogsPercent,
    wastePercentOfSales,
    estimatedHiddenLeakage,
    estimatedGrossProfit,
    estimatedNetProfit,
    anomalyLevel,
    anomalyReasons,
  };
}

export function createDefaultFinanceState(nowMs = Date.now()): FinanceStateData {
  const todayIso = isoDaysFromNow(0, nowMs);
  const yesterdayIso = isoDaysFromNow(-1, nowMs);
  const twoDaysAgoIso = isoDaysFromNow(-2, nowMs);
  const checkSoonIso = isoDaysFromNow(3, nowMs);
  const checkNextWeekIso = isoDaysFromNow(6, nowMs);
  const checkLaterIso = isoDaysFromNow(18, nowMs);

  return {
    targetCogsPercent: 34,
    maxWastePercent: 3,
    closings: [
      {
        id: "close-seed-1",
        dateIso: todayIso,
        dateLabel: persianDateFromIso(todayIso),
        location: "branch1",
        posSales: 36200000,
        cardToCardSales: 2200000,
        cashSales: 6200000,
        onlineSales: 9800000,
        pettyCash: 850000,
        expectedTotal: 54500000,
        receiptCount: 285,
        note: "شیفت شلوغ عصر و شب — خرید یخ و دستمال از تنخواه",
        recordedBy: "خانم عابدی",
        createdAtMs: nowMs - 3600000 * 3,
        locked: false,
      },
      {
        id: "close-seed-2",
        dateIso: yesterdayIso,
        dateLabel: persianDateFromIso(yesterdayIso),
        location: "branch1",
        posSales: 34200000,
        cardToCardSales: 0,
        cashSales: 5100000,
        onlineSales: 8400000,
        pettyCash: 420000,
        expectedTotal: 47700000,
        receiptCount: 248,
        note: "تسویه کامل صندوق بدون مغایرت",
        recordedBy: "آقا امیر",
        createdAtMs: nowMs - 86400000,
        locked: true,
        lockedBy: "امیر حسین پناهی (سرپرست شعبه ۱)",
        lockedAtLabel: persianDateFromIso(yesterdayIso),
      },
      {
        id: "close-seed-3",
        dateIso: twoDaysAgoIso,
        dateLabel: persianDateFromIso(twoDaysAgoIso),
        location: "central",
        posSales: 21500000,
        cardToCardSales: 0,
        cashSales: 3400000,
        onlineSales: 5200000,
        pettyCash: 600000,
        expectedTotal: 30400000,
        receiptCount: 112,
        note: "فروش مستقیم کارگاه و سفارش عمده کافه همکار",
        recordedBy: "مسئول مرکزی",
        createdAtMs: nowMs - 86400000 * 2,
        locked: true,
        lockedBy: "علی کاشی (مدیرعامل)",
        lockedAtLabel: persianDateFromIso(twoDaysAgoIso),
      },
    ],
    invoices: [
      {
        id: "inv-seed-1",
        supplierName: "لبنیات تازه پگاه و دشت",
        category: "لبنیات و شیر",
        invoiceNumber: "۴۰۴-۸۸۱۲",
        dateIso: yesterdayIso,
        dateLabel: persianDateFromIso(yesterdayIso),
        dueDateIso: isoDaysFromNow(5, nowMs),
        totalAmount: 18500000,
        paidAmount: 10000000,
        isOfficial: true,
        vatPercent: 10,
        paymentMethod: "credit",
        syncedToInventory: true,
        payments: [
          {
            id: "pay-seed-1",
            amount: 10000000,
            method: "sheba",
            dateIso: yesterdayIso,
            dateLabel: persianDateFromIso(yesterdayIso),
            refCode: "SH-904812",
            recordedBy: "مدیرعامل",
          },
        ],
        location: "central",
        note: "شیر پرچرب و خامه قنادی هفتگی (ثبت‌شده در انبار مرکزی)",
        recordedBy: "مدیرعامل",
        createdAtMs: nowMs - 86400000,
      },
      {
        id: "inv-seed-2",
        supplierName: "بازرگانی مغز و پسته رفسنجان",
        category: "خشکبار و مغزیجات",
        invoiceNumber: "۴۰۴-۷۳۰۵",
        dateIso: twoDaysAgoIso,
        dateLabel: persianDateFromIso(twoDaysAgoIso),
        dueDateIso: isoDaysFromNow(12, nowMs),
        totalAmount: 29400000,
        paidAmount: 29400000,
        isOfficial: false,
        paymentMethod: "cash",
        syncedToInventory: true,
        payments: [
          {
            id: "pay-seed-2",
            amount: 29400000,
            method: "card",
            dateIso: twoDaysAgoIso,
            dateLabel: persianDateFromIso(twoDaysAgoIso),
            refCode: "774120",
            recordedBy: "مدیرعامل",
          },
        ],
        location: "central",
        note: "مغز پسته سبز و فندق بو داده — تسویه کامل",
        recordedBy: "مدیرعامل",
        createdAtMs: nowMs - 86400000 * 2,
      },
      {
        id: "inv-seed-3",
        supplierName: "پخش میوه دستچین میدان",
        category: "میوه و صیفی",
        invoiceNumber: "۴۰۴-۹۱۰۴",
        dateIso: todayIso,
        dateLabel: persianDateFromIso(todayIso),
        dueDateIso: isoDaysFromNow(2, nowMs),
        totalAmount: 9600000,
        paidAmount: 0,
        isOfficial: false,
        paymentMethod: "credit",
        syncedToInventory: false,
        payments: [],
        location: "branch1",
        note: "موز، توت‌فرنگی و انبه تازه شعبه ۱",
        recordedBy: "آقا امیر",
        createdAtMs: nowMs - 7200000,
      },
    ],
    checks: [
      {
        id: "chk-seed-1",
        type: "payable",
        payee: "لبنیات تازه پگاه و دشت",
        bankName: "بانک ملت",
        checkNumber: "۸۸۴۱۲۹",
        sayyadId: "6401829374651029",
        sayyadStatus: "confirmed",
        location: "central",
        amount: 14500000,
        dueDateIso: checkSoonIso,
        dueDateLabel: persianDateFromIso(checkSoonIso),
        status: "pending",
        note: "چک صیادی تأییدشده — تسویه لبنیات ماه قبل",
        createdAtMs: nowMs - 86400000 * 5,
      },
      {
        id: "chk-seed-2",
        type: "payable",
        payee: "صنایع چاپ و لیوان پارس‌پک",
        bankName: "بانک سامان",
        checkNumber: "۴۴۹۰۱۱",
        sayyadId: "7812049583124408",
        sayyadStatus: "unregistered",
        location: "all",
        amount: 22000000,
        dueDateIso: checkNextWeekIso,
        dueDateLabel: persianDateFromIso(checkNextWeekIso),
        status: "pending",
        note: "تیراژ لیوان اختصاصی بوته — نیاز به ثبت در سامانه صیاد",
        createdAtMs: nowMs - 86400000 * 4,
      },
      {
        id: "chk-seed-3",
        type: "receivable",
        payee: "کافه گالری باغ",
        bankName: "بانک پاسارگاد",
        checkNumber: "۳۱۷۸۲۰",
        sayyadId: "5109482736158832",
        sayyadStatus: "registered",
        location: "central",
        amount: 16800000,
        dueDateIso: checkLaterIso,
        dueDateLabel: persianDateFromIso(checkLaterIso),
        status: "pending",
        note: "سفارش جلاتو عمده B2B",
        createdAtMs: nowMs - 86400000 * 2,
      },
    ],
    fixedExpenses: [
      {
        id: "fx-seed-1",
        title: "اجاره ماهانه فروشگاه شعبه ۱",
        category: "اجاره",
        amount: 45000000,
        location: "branch1",
        dueDayOfMonth: 1,
        paidThisMonth: true,
        note: "قرارداد سال ۱۴۰۴",
      },
      {
        id: "fx-seed-2",
        title: "برق سه‌فاز و قبوض آب و گاز شعبه ۱",
        category: "آب و برق و گاز",
        amount: 7800000,
        location: "branch1",
        dueDayOfMonth: 15,
        paidThisMonth: false,
        note: "مصرف فریزرها و دستگاه‌های بستنی",
      },
    ],
  };
}

export function resolveFinanceState(raw?: Partial<FinanceStateData> | null): FinanceStateData {
  const def = createDefaultFinanceState();
  if (!raw || typeof raw !== "object") return def;
  return {
    closings: Array.isArray(raw.closings) ? raw.closings : def.closings,
    invoices: Array.isArray(raw.invoices) ? raw.invoices : def.invoices,
    checks: Array.isArray(raw.checks) ? raw.checks : def.checks,
    fixedExpenses: Array.isArray(raw.fixedExpenses) ? raw.fixedExpenses : def.fixedExpenses,
    targetCogsPercent:
      Number(raw.targetCogsPercent) > 0 ? Number(raw.targetCogsPercent) : def.targetCogsPercent,
    maxWastePercent:
      Number(raw.maxWastePercent) > 0 ? Number(raw.maxWastePercent) : def.maxWastePercent,
  };
}
