import React, { useEffect, useMemo, useState } from "react";
import {
  Wallet,
  Receipt,
  CalendarClock,
  TrendingUp,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Building2,
  UsersRound,
  Package,
  RefreshCw,
  Sun,
  Moon,
  LogOut,
  Search,
  Check,
  X,
  CreditCard,
  Banknote,
  Smartphone,
  ChevronDown,
  ChevronUp,
  Lock,
  Unlock,
  Copy,
  FileSpreadsheet,
  ArrowLeftRight,
  ShieldAlert,
  ShieldCheck,
  Link2,
} from "lucide-react";
import {
  CustomFinanceAccess,
  FinanceStateData,
  PosClosingEntry,
  SupplierInvoice,
  CheckRecord,
  InvoiceCategory,
  INVOICE_CATEGORIES,
  IRANIAN_BANKS,
  PAYMENT_METHOD_LABELS,
  PaymentMethodType,
  SAYYAD_STATUS_LABELS,
  SayyadStatus,
  FIXED_EXPENSE_CATEGORIES,
  FixedExpenseCategory,
  FixedExpenseItem,
  InvoiceLinkedItem,
  InvoicePayment,
  computeClosingTotals,
  computeSupplierDebtSummary,
  classifyChecks,
  computeBranchVarianceAnalysis,
  formatToman,
  isoDaysFromNow,
  persianDateFromIso,
  validateSayyadId,
  getFinancePermissions,
} from "../utils/financeLogic";
import { HrStateData } from "../utils/hrLogic";
import {
  InventoryItem,
  OrderRecord,
  WasteEntry,
  toEnglishDigits,
} from "../utils/botehLogic";
import { formatIsoAsJalali, toPersianDigits } from "../utils/jalali";
import { SectionHelpPopover } from "./SectionHelpPopover";
import { PWAInstallButton } from "./PWAInstallButton";
import { FormattedNumberInput } from "./FormattedNumberInput";
import { PersianDatePicker } from "./PersianDatePicker";
import { HrPayrollTab } from "./HrPayrollTab";
import {
  FinanceUserAccessManager,
  AccessManageableUser,
} from "./FinanceUserAccessManager";

export type FinanceTabId =
  | "closing"
  | "invoices"
  | "checks"
  | "pnl"
  | "payroll"
  | "access";

export interface FinanceDepartmentProps {
  financeData: FinanceStateData;
  onSaveFinanceData: (next: FinanceStateData, auditLabel?: string) => void;
  onSyncInvoiceToInventory?: (
    location: string,
    items: InvoiceLinkedItem[],
    invoiceLabel: string
  ) => void;
  estimatedMonthlyPayroll?: number;
  hrData?: HrStateData;
  systemUsers?: AccessManageableUser[];
  onUpdateUserFinanceAccess?: (
    userId: string,
    access: CustomFinanceAccess | null
  ) => Promise<void>;
  onPayrollTotalChange?: (totalNetPayable: number) => void;
  inventory: InventoryItem[];
  orders: OrderRecord[];
  wasteLog: WasteEntry[];
  identity: {
    id?: string;
    name: string;
    role: string;
    location: string;
    financeAccess?: CustomFinanceAccess | null;
  };
  roleLabel: string;
  locationsMap: Record<string, string>;
  brandName: string;
  tagline?: string;
  logoUrl: string;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onRefresh: () => void;
  onLogout: () => void;
  onGoDepartment: (dept: "portal" | "inventory" | "hr" | "finance") => void;
  initialTab?: FinanceTabId;
}

const uid = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : "fin-" + Math.random().toString(36).slice(2) + Date.now().toString(36);

function parseNum(v: string): number {
  const clean = toEnglishDigits(v).replace(/[^\d]/g, "");
  return clean ? Number(clean) : 0;
}

export function FinanceDepartment({
  financeData,
  onSaveFinanceData,
  onSyncInvoiceToInventory,
  estimatedMonthlyPayroll = 0,
  hrData,
  systemUsers = [],
  onUpdateUserFinanceAccess,
  onPayrollTotalChange,
  inventory,
  orders,
  wasteLog,
  identity,
  roleLabel,
  locationsMap,
  brandName,
  tagline,
  logoUrl,
  darkMode,
  onToggleDarkMode,
  onRefresh,
  onLogout,
  onGoDepartment,
  initialTab = "closing",
}: FinanceDepartmentProps) {
  const perms = useMemo(
    () => getFinancePermissions(identity.role, identity.financeAccess),
    [identity.role, identity.financeAccess]
  );

  const isCeo = identity.role === "ceo";
  const allAllowedTabIds = useMemo<FinanceTabId[]>(() => {
    const base: FinanceTabId[] = [...perms.allowedTabs];
    if (isCeo) base.push("access");
    return base;
  }, [perms.allowedTabs, isCeo]);

  const safeInitialTab: FinanceTabId = allAllowedTabIds.includes(initialTab)
    ? initialTab
    : allAllowedTabIds[0] || "closing";

  const [subTab, setSubTab] = useState<FinanceTabId>(safeInitialTab);
  const [branchFilter, setBranchFilter] = useState<string>(
    perms.canViewAllBranches ? "all" : identity.location || "branch1"
  );
  const [flash, setFlash] = useState("");

  useEffect(() => {
    if (!allAllowedTabIds.includes(subTab)) {
      setSubTab(allAllowedTabIds[0] || "closing");
    }
    if (!perms.canViewAllBranches && branchFilter !== identity.location) {
      setBranchFilter(identity.location || "branch1");
    }
  }, [allAllowedTabIds, perms.canViewAllBranches, subTab, branchFilter, identity.location]);

  // وضعیت آکاردئون‌ها در هر بخش
  const [expandedClosingId, setExpandedClosingId] = useState<string | null>(null);
  const [expandedInvoiceId, setExpandedInvoiceId] = useState<string | null>(null);
  const [expandedCheckId, setExpandedCheckId] = useState<string | null>(null);
  const [supplierSummaryOpen, setSupplierSummaryOpen] = useState(false);
  const [fixedExpensesOpen, setFixedExpensesOpen] = useState(false);
  const [branchCompareOpen, setBranchCompareOpen] = useState(true);

  // فرم بستن صندوق پایان شب
  const [closingFormOpen, setClosingFormOpen] = useState(false);
  const [cForm, setCForm] = useState({
    location: perms.canViewAllBranches ? "branch1" : identity.location || "branch1",
    dateIso: isoDaysFromNow(0),
    posSales: "",
    cardToCardSales: "",
    cashSales: "",
    onlineSales: "",
    pettyCash: "",
    expectedTotal: "",
    receiptCount: "",
    note: "",
  });

  // فرم فاکتور خرید + اتصال مستقیم به انبار
  const [invoiceFormOpen, setInvoiceFormOpen] = useState(false);
  const [invSearch, setInvSearch] = useState("");
  const [invFilter, setInvFilter] = useState<"all" | "unpaid" | "paid">("all");
  const [invForm, setInvForm] = useState({
    supplierName: "",
    category: INVOICE_CATEGORIES[0] as InvoiceCategory,
    invoiceNumber: "",
    location: perms.canViewAllBranches ? "central" : identity.location || "branch1",
    dateIso: isoDaysFromNow(0),
    dueDateIso: isoDaysFromNow(7),
    totalAmount: "",
    paidAmount: "",
    isOfficial: false,
    paymentMethod: "credit" as "cash" | "credit" | "check",
    syncToInventory: true,
    note: "",
  });
  const [linkedItemsDraft, setLinkedItemsDraft] = useState<InvoiceLinkedItem[]>([]);
  const [itemPickerId, setItemPickerId] = useState("");
  const [itemPickerQty, setItemPickerQty] = useState("");
  const [itemPickerPrice, setItemPickerPrice] = useState("");

  // پرداخت جزئی فاکتور (در آکاردئون هر فاکتور)
  const [partialPayDraft, setPartialPayDraft] = useState<
    Record<string, { amount: string; method: PaymentMethodType; refCode: string; dateIso: string }>
  >({});

  // فرم چک صیادی جدید
  const [checkFormOpen, setCheckFormOpen] = useState(false);
  const [chkFilter, setChkFilter] = useState<"all" | "pending" | "cleared" | "bounced">("all");
  const [chkForm, setChkForm] = useState({
    type: "payable" as "payable" | "receivable",
    payee: "",
    bankName: IRANIAN_BANKS[0],
    checkNumber: "",
    sayyadId: "",
    sayyadStatus: "registered" as SayyadStatus,
    location: perms.canViewAllBranches ? "all" : identity.location || "branch1",
    amount: "",
    dueDateIso: isoDaysFromNow(10),
    note: "",
  });

  // فرم هزینه ثابت جدید در سود و زیان
  const [fxForm, setFxForm] = useState({
    title: "",
    category: FIXED_EXPENSE_CATEGORIES[0] as FixedExpenseCategory,
    amount: "",
    location: perms.canViewAllBranches ? "branch1" : identity.location || "branch1",
    dueDayOfMonth: "1",
  });

  // ویرایش درصد هدف COGS
  const [editingTargets, setEditingTargets] = useState(false);
  const [targetCogsDraft, setTargetCogsDraft] = useState(
    String(financeData.targetCogsPercent || 34)
  );
  const [maxWasteDraft, setMaxWasteDraft] = useState(
    String(financeData.maxWastePercent || 3)
  );

  const showToast = (msg: string) => {
    setFlash(msg);
    setTimeout(() => setFlash(""), 3800);
  };

  // محاسبات زنده بستن صندوق
  const liveClosingPreview = useMemo(
    () =>
      computeClosingTotals({
        posSales: parseNum(cForm.posSales),
        cardToCardSales: parseNum(cForm.cardToCardSales),
        cashSales: parseNum(cForm.cashSales),
        onlineSales: parseNum(cForm.onlineSales),
        pettyCash: parseNum(cForm.pettyCash),
        expectedTotal: parseNum(cForm.expectedTotal),
        receiptCount: parseNum(cForm.receiptCount),
      }),
    [cForm]
  );

  const filteredClosings = useMemo(
    () =>
      (financeData.closings || [])
        .filter((c) => branchFilter === "all" || c.location === branchFilter)
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)),
    [financeData.closings, branchFilter]
  );

  const closingSummary = useMemo(() => {
    let totalSales = 0;
    let totalPos = 0;
    let totalCardToCard = 0;
    let totalCash = 0;
    let totalOnline = 0;
    let totalPetty = 0;
    let totalVariance = 0;
    for (const c of filteredClosings) {
      const t = computeClosingTotals(c);
      totalSales += t.actualTotal;
      totalPos += Number(c.posSales) || 0;
      totalCardToCard += Number(c.cardToCardSales) || 0;
      totalCash += Number(c.cashSales) || 0;
      totalOnline += Number(c.onlineSales) || 0;
      totalPetty += Number(c.pettyCash) || 0;
      totalVariance += t.variance;
    }
    return {
      totalSales,
      totalPos,
      totalCardToCard,
      totalCash,
      totalOnline,
      totalPetty,
      totalVariance,
    };
  }, [filteredClosings]);

  const branchScopedInvoices = useMemo(
    () =>
      (financeData.invoices || []).filter(
        (inv) => branchFilter === "all" || inv.location === branchFilter
      ),
    [financeData.invoices, branchFilter]
  );

  const debtSummary = useMemo(
    () => computeSupplierDebtSummary(branchScopedInvoices),
    [branchScopedInvoices]
  );

  const filteredInvoices = useMemo(() => {
    const q = invSearch.trim();
    return branchScopedInvoices
      .filter((inv) => {
        const remaining = Math.max(0, inv.totalAmount - inv.paidAmount);
        if (invFilter === "unpaid" && remaining <= 0) return false;
        if (invFilter === "paid" && remaining > 0) return false;
        if (
          q &&
          !inv.supplierName.includes(q) &&
          !(inv.invoiceNumber || "").includes(q) &&
          !inv.category.includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  }, [branchScopedInvoices, invFilter, invSearch]);

  const checkStats = useMemo(
    () => classifyChecks(financeData.checks || []),
    [financeData.checks]
  );

  const filteredChecks = useMemo(
    () =>
      checkStats.items.filter((c) => {
        if (
          branchFilter !== "all" &&
          c.location &&
          c.location !== "all" &&
          c.location !== branchFilter
        ) {
          return false;
        }
        if (chkFilter === "pending") return c.status === "pending";
        if (chkFilter === "cleared") return c.status === "cleared";
        if (chkFilter === "bounced") return c.status === "bounced";
        return true;
      }),
    [checkStats.items, chkFilter, branchFilter]
  );

  const filteredFixedExpenses = useMemo(
    () =>
      (financeData.fixedExpenses || []).filter(
        (fx) => branchFilter === "all" || fx.location === branchFilter || fx.location === "all"
      ),
    [financeData.fixedExpenses, branchFilter]
  );

  const pnlReport = useMemo(
    () =>
      computeBranchVarianceAnalysis({
        location: branchFilter,
        closings: financeData.closings || [],
        orders,
        wasteLog,
        invoices: financeData.invoices || [],
        inventory,
        fixedExpenses: financeData.fixedExpenses || [],
        targetCogsPercent: financeData.targetCogsPercent,
        maxWastePercent: financeData.maxWastePercent,
      }),
    [branchFilter, financeData, orders, wasteLog, inventory]
  );

  const branchPnlBreakdown = useMemo(() => {
    const entries = Object.entries(locationsMap).filter(
      ([locKey]) => perms.canViewAllBranches || locKey === identity.location
    );
    return entries.map(([locKey, locLabel]) => ({
      locKey,
      locLabel,
      report: computeBranchVarianceAnalysis({
        location: locKey,
        closings: financeData.closings || [],
        orders,
        wasteLog,
        invoices: financeData.invoices || [],
        inventory,
        fixedExpenses: financeData.fixedExpenses || [],
        targetCogsPercent: financeData.targetCogsPercent,
        maxWastePercent: financeData.maxWastePercent,
      }),
    }));
  }, [locationsMap, perms.canViewAllBranches, identity.location, financeData, orders, wasteLog, inventory]);

  // اگر کاربر کارمند عادی بود و دسترسی مالی نداشت
  if (!perms.canAccessFinance) {
    return (
      <div className="max-w-lg mx-auto my-10 bg-white border border-[#DCE6D3] rounded-2xl p-6 text-center space-y-3">
        <ShieldAlert size={32} className="mx-auto text-orange-600" />
        <h2 className="text-base font-bold text-[#002D1E]">
          محدودیت دسترسی دپارتمان مالی
        </h2>
        <p className="text-xs text-[#6E7D66] leading-6">
          حساب کاربری شما با سمت «{roleLabel}» مجاز به مشاهده اطلاعات مالی نیست. برای
          دسترسی به بستن صندوق، از مدیرعامل بخواهید سمت شما را به «صندوقدار» یا «مسئول
          مالی» تغییر دهد.
        </p>
        <button
          type="button"
          onClick={() => onGoDepartment("portal")}
          className="px-4 py-2 rounded-xl bg-[#002D1E] text-white text-xs font-semibold"
        >
          بازگشت به پیشخوان
        </button>
      </div>
    );
  }

  // ---- عملیات بستن صندوق ----
  const handleAddClosing = (e: React.FormEvent) => {
    e.preventDefault();
    if (!perms.canCreateClosing) return;
    const pos = parseNum(cForm.posSales);
    const cardToCard = parseNum(cForm.cardToCardSales);
    const cash = parseNum(cForm.cashSales);
    const online = parseNum(cForm.onlineSales);
    const petty = parseNum(cForm.pettyCash);
    const receiptCount = parseNum(cForm.receiptCount);
    const actualSum = pos + cardToCard + cash + online;
    const expected = parseNum(cForm.expectedTotal) || actualSum;
    if (actualSum <= 0) {
      showToast("لطفاً حداقل یکی از مبالغ فروش (کارتخوان، کارت‌به‌کارت، نقد یا آنلاین) را وارد کنید.");
      return;
    }
    const loc = perms.canViewAllBranches ? cForm.location : identity.location || "branch1";
    const entry: PosClosingEntry = {
      id: uid(),
      dateIso: cForm.dateIso || isoDaysFromNow(0),
      dateLabel: persianDateFromIso(cForm.dateIso || isoDaysFromNow(0)),
      location: loc,
      posSales: pos,
      cardToCardSales: cardToCard,
      cashSales: cash,
      onlineSales: online,
      pettyCash: petty,
      expectedTotal: expected,
      receiptCount: receiptCount || undefined,
      note: cForm.note.trim(),
      recordedBy: identity.name,
      createdAtMs: Date.now(),
      locked: false,
    };
    onSaveFinanceData(
      { ...financeData, closings: [entry, ...(financeData.closings || [])] },
      `ثبت بستن صندوق شب (${locationsMap[loc] || loc})`
    );
    setCForm((prev) => ({
      ...prev,
      posSales: "",
      cardToCardSales: "",
      cashSales: "",
      onlineSales: "",
      pettyCash: "",
      expectedTotal: "",
      receiptCount: "",
      note: "",
    }));
    setClosingFormOpen(false);
    setExpandedClosingId(entry.id);
    showToast("گزارش پایان شب صندوق با تاریخ شمسی ثبت شد.");
  };

  const handleToggleLockClosing = (c: PosClosingEntry) => {
    if (c.locked && !perms.canUnlockOrDeleteLockedClosing) {
      showToast("بازگشایی سند قفل‌شده فقط توسط مدیرعامل مجاز است.");
      return;
    }
    if (!c.locked && !perms.canLockClosing) {
      showToast("تأیید و قفل کردن صندوق فقط توسط سرپرست شعبه، حسابدار یا مدیرعامل مجاز است.");
      return;
    }
    const nextLocked = !c.locked;
    const nextClosings = (financeData.closings || []).map((item) =>
      item.id === c.id
        ? {
            ...item,
            locked: nextLocked,
            lockedBy: nextLocked ? identity.name : undefined,
            lockedAtLabel: nextLocked ? persianDateFromIso(isoDaysFromNow(0)) : undefined,
          }
        : item
    );
    onSaveFinanceData(
      { ...financeData, closings: nextClosings },
      nextLocked ? "تأیید و قفل گزارش صندوق" : "بازگشایی قفل گزارش صندوق"
    );
    showToast(
      nextLocked
        ? "سند صندوق تأیید و قفل شد؛ امکان حذف یا دستکاری توسط سایر کاربران بسته شد."
        : "قفل سند صندوق توسط مدیرعامل باز شد."
    );
  };

  const handleDeleteClosing = (c: PosClosingEntry) => {
    if (c.locked && !perms.canUnlockOrDeleteLockedClosing) {
      showToast("سند قفل‌شده قابل حذف نیست.");
      return;
    }
    if (!c.locked && !perms.canDeleteUnlockedClosing) {
      showToast("صندوقدار مجاز به حذف گزارش پس از ثبت نیست.");
      return;
    }
    onSaveFinanceData(
      {
        ...financeData,
        closings: (financeData.closings || []).filter((item) => item.id !== c.id),
      },
      "حذف گزارش بستن صندوق"
    );
    showToast("گزارش صندوق حذف شد.");
  };

  const exportClosingsCsv = () => {
    const headers = [
      "شعبه",
      "تاریخ شمسی",
      "کارتخوان",
      "کارت‌به‌کارت",
      "نقد",
      "آنلاین",
      "جمع واقعی",
      "تنخواه",
      "فروش سیستم",
      "مغایرت",
      "وضعیت قفل",
      "ثبت‌کننده",
    ];
    const rows = filteredClosings.map((c) => {
      const t = computeClosingTotals(c);
      return [
        locationsMap[c.location] || c.location,
        c.dateLabel,
        c.posSales,
        c.cardToCardSales || 0,
        c.cashSales,
        c.onlineSales,
        t.actualTotal,
        c.pettyCash,
        c.expectedTotal,
        t.variance,
        c.locked ? "قفل‌شده" : "باز",
        c.recordedBy,
      ];
    });
    const csv =
      "\uFEFF" +
      [headers, ...rows]
        .map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(","))
        .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `boteh-closings.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ---- عملیات فاکتور خرید + اتصال به انبار ----
  const handleAddLinkedItem = () => {
    const invItem = inventory.find((it) => String(it.id) === String(itemPickerId));
    const qty = Number(toEnglishDigits(itemPickerQty).replace(/[^\d.]/g, "")) || 0;
    const price = parseNum(itemPickerPrice) || Number(invItem?.unitPrice) || 0;
    if (!invItem || qty <= 0 || price <= 0) {
      showToast("کالا، مقدار و قیمت واحد را برای اتصال به انبار وارد کنید.");
      return;
    }
    const nextLine: InvoiceLinkedItem = {
      itemId: String(invItem.id),
      itemName: invItem.name,
      quantity: qty,
      unit: invItem.unit || "عدد",
      unitPrice: price,
    };
    const nextList = [...linkedItemsDraft, nextLine];
    setLinkedItemsDraft(nextList);
    const subtotal = nextList.reduce((acc, l) => acc + Math.round(l.quantity * l.unitPrice), 0);
    const withVat = invForm.isOfficial ? Math.round(subtotal * 1.1) : subtotal;
    setInvForm((prev) => ({ ...prev, totalAmount: String(withVat) }));
    setItemPickerId("");
    setItemPickerQty("");
    setItemPickerPrice("");
  };

  const handleRemoveLinkedItem = (idx: number) => {
    const nextList = linkedItemsDraft.filter((_, i) => i !== idx);
    setLinkedItemsDraft(nextList);
    if (nextList.length > 0) {
      const subtotal = nextList.reduce((acc, l) => acc + Math.round(l.quantity * l.unitPrice), 0);
      const withVat = invForm.isOfficial ? Math.round(subtotal * 1.1) : subtotal;
      setInvForm((prev) => ({ ...prev, totalAmount: String(withVat) }));
    }
  };

  const handleAddInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!perms.canManageInvoices) return;
    const total = parseNum(invForm.totalAmount);
    const paid = Math.min(total, parseNum(invForm.paidAmount));
    if (!invForm.supplierName.trim() || total <= 0) {
      showToast("نام تأمین‌کننده و مبلغ کل فاکتور الزامی است.");
      return;
    }
    const loc = perms.canViewAllBranches ? invForm.location : identity.location || "branch1";
    const issueIso = invForm.dateIso || isoDaysFromNow(0);
    const initialPayments: InvoicePayment[] =
      paid > 0
        ? [
            {
              id: uid(),
              amount: paid,
              method: invForm.paymentMethod === "check" ? "check" : "card",
              dateIso: issueIso,
              dateLabel: persianDateFromIso(issueIso),
              recordedBy: identity.name,
            },
          ]
        : [];
    const shouldSync = linkedItemsDraft.length > 0 && invForm.syncToInventory;
    const inv: SupplierInvoice = {
      id: uid(),
      supplierName: invForm.supplierName.trim(),
      category: invForm.category,
      invoiceNumber: invForm.invoiceNumber.trim(),
      dateIso: issueIso,
      dateLabel: persianDateFromIso(issueIso),
      dueDateIso: invForm.dueDateIso || undefined,
      totalAmount: total,
      paidAmount: paid,
      isOfficial: invForm.isOfficial,
      vatPercent: invForm.isOfficial ? 10 : 0,
      paymentMethod: invForm.paymentMethod,
      linkedItems: linkedItemsDraft.length > 0 ? linkedItemsDraft : undefined,
      syncedToInventory: shouldSync,
      payments: initialPayments,
      location: loc,
      note: invForm.note.trim(),
      recordedBy: identity.name,
      createdAtMs: Date.now(),
    };
    onSaveFinanceData(
      { ...financeData, invoices: [inv, ...(financeData.invoices || [])] },
      `ثبت فاکتور خرید از ${inv.supplierName}`
    );
    if (shouldSync && onSyncInvoiceToInventory) {
      onSyncInvoiceToInventory(
        loc,
        linkedItemsDraft,
        `فاکتور خرید ${inv.supplierName}${inv.invoiceNumber ? ` (#${inv.invoiceNumber})` : ""}`
      );
    }
    setInvForm((prev) => ({
      ...prev,
      supplierName: "",
      invoiceNumber: "",
      totalAmount: "",
      paidAmount: "",
      note: "",
    }));
    setLinkedItemsDraft([]);
    setInvoiceFormOpen(false);
    setExpandedInvoiceId(inv.id);
    showToast(
      shouldSync
        ? "فاکتور ثبت شد و موجودی + قیمت واحد اقلام در انبار به‌صورت خودکار به‌روزرسانی گردید."
        : "فاکتور خرید با موفقیت ثبت شد."
    );
  };

  const handleRecordPartialPayment = (inv: SupplierInvoice) => {
    if (!perms.canManageInvoices) return;
    const draft = partialPayDraft[inv.id] || {
      amount: "",
      method: "card" as PaymentMethodType,
      refCode: "",
      dateIso: isoDaysFromNow(0),
    };
    const remaining = Math.max(0, inv.totalAmount - inv.paidAmount);
    const amt = Math.min(remaining, parseNum(draft.amount));
    if (amt <= 0) {
      showToast("مبلغ پرداختی باید بیشتر از صفر باشد.");
      return;
    }
    const payEntry: InvoicePayment = {
      id: uid(),
      amount: amt,
      method: draft.method,
      dateIso: draft.dateIso || isoDaysFromNow(0),
      dateLabel: persianDateFromIso(draft.dateIso || isoDaysFromNow(0)),
      refCode: draft.refCode.trim() || undefined,
      recordedBy: identity.name,
    };
    const nextInvoices = (financeData.invoices || []).map((item) =>
      item.id === inv.id
        ? {
            ...item,
            paidAmount: Math.min(item.totalAmount, item.paidAmount + amt),
            payments: [payEntry, ...(item.payments || [])],
          }
        : item
    );
    onSaveFinanceData(
      { ...financeData, invoices: nextInvoices },
      `ثبت پرداخت ${formatToman(amt)} ت بابت فاکتور ${inv.supplierName}`
    );
    setPartialPayDraft((prev) => ({
      ...prev,
      [inv.id]: { amount: "", method: "card", refCode: "", dateIso: isoDaysFromNow(0) },
    }));
    showToast(`پرداخت ${formatToman(amt)} تومان ثبت شد.`);
  };

  const handleSettleInvoice = (inv: SupplierInvoice) => {
    if (!perms.canManageInvoices) return;
    const remaining = Math.max(0, inv.totalAmount - inv.paidAmount);
    if (remaining <= 0) return;
    const payEntry: InvoicePayment = {
      id: uid(),
      amount: remaining,
      method: "sheba",
      dateIso: isoDaysFromNow(0),
      dateLabel: persianDateFromIso(isoDaysFromNow(0)),
      refCode: "تسویه کامل",
      recordedBy: identity.name,
    };
    const nextInvoices = (financeData.invoices || []).map((item) =>
      item.id === inv.id
        ? {
            ...item,
            paidAmount: item.totalAmount,
            payments: [payEntry, ...(item.payments || [])],
          }
        : item
    );
    onSaveFinanceData(
      { ...financeData, invoices: nextInvoices },
      `تسویه کامل فاکتور ${inv.supplierName}`
    );
    showToast("فاکتور به‌صورت کامل تسویه شد.");
  };

  const handleDeleteInvoice = (id: string) => {
    if (!perms.canDeleteInvoices) {
      showToast("حذف فاکتور فقط توسط مدیرعامل یا مسئول مالی مجاز است.");
      return;
    }
    onSaveFinanceData(
      {
        ...financeData,
        invoices: (financeData.invoices || []).filter((inv) => inv.id !== id),
      },
      "حذف فاکتور خرید"
    );
    showToast("فاکتور حذف شد.");
  };

  // ---- عملیات چک‌های صیادی ----
  const sayyadCheck = validateSayyadId(chkForm.sayyadId);

  const handleAddCheck = (e: React.FormEvent) => {
    e.preventDefault();
    if (!perms.canManageChecks) return;
    const amount = parseNum(chkForm.amount);
    if (!chkForm.payee.trim() || amount <= 0) {
      showToast("نام طرف حساب و مبلغ چک الزامی است.");
      return;
    }
    if (chkForm.sayyadId.trim() && !sayyadCheck.valid) {
      showToast("شناسه صیادی در ایران باید دقیقاً ۱۶ رقم باشد (یا در صورت نداشتن فعلاً خالی بگذارید).");
      return;
    }
    const chk: CheckRecord = {
      id: uid(),
      type: chkForm.type,
      payee: chkForm.payee.trim(),
      bankName: chkForm.bankName.trim() || "بانک",
      checkNumber: chkForm.checkNumber.trim() || "—",
      sayyadId: sayyadCheck.digits || undefined,
      sayyadStatus: chkForm.sayyadStatus,
      location: chkForm.location,
      amount,
      dueDateIso: chkForm.dueDateIso || isoDaysFromNow(7),
      dueDateLabel: persianDateFromIso(chkForm.dueDateIso || isoDaysFromNow(7)),
      status: "pending",
      note: chkForm.note.trim(),
      createdAtMs: Date.now(),
    };
    onSaveFinanceData(
      { ...financeData, checks: [chk, ...(financeData.checks || [])] },
      `ثبت چک صیادی ${chk.payee}`
    );
    setChkForm((prev) => ({
      ...prev,
      payee: "",
      checkNumber: "",
      sayyadId: "",
      amount: "",
      note: "",
    }));
    setCheckFormOpen(false);
    setExpandedCheckId(chk.id);
    showToast("چک صیادی در تقویم سررسید ثبت شد.");
  };

  const handleUpdateCheck = (id: string, patch: Partial<CheckRecord>, label: string) => {
    if (!perms.canManageChecks) return;
    const nextChecks = (financeData.checks || []).map((c) =>
      c.id === id ? { ...c, ...patch } : c
    );
    onSaveFinanceData({ ...financeData, checks: nextChecks }, label);
    showToast(label);
  };

  const handleDeleteCheck = (id: string) => {
    if (!perms.canManageChecks) return;
    onSaveFinanceData(
      {
        ...financeData,
        checks: (financeData.checks || []).filter((c) => c.id !== id),
      },
      "حذف چک از تقویم"
    );
    showToast("چک حذف شد.");
  };

  const copySayyadId = (digits: string) => {
    try {
      navigator.clipboard?.writeText(digits);
      showToast("شناسه صیادی ۱۶ رقمی کپی شد.");
    } catch {
      showToast("شناسه آماده است.");
    }
  };

  // ---- عملیات هزینه‌های ثابت و سود و زیان ----
  const handleAddFixedExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!perms.canManageFixedExpenses) return;
    const amount = parseNum(fxForm.amount);
    if (!fxForm.title.trim() || amount <= 0) {
      showToast("عنوان و مبلغ هزینه ثابت را وارد کنید.");
      return;
    }
    const item: FixedExpenseItem = {
      id: uid(),
      title: fxForm.title.trim(),
      category: fxForm.category,
      amount,
      location: fxForm.location,
      dueDayOfMonth: Math.max(1, Math.min(30, parseNum(fxForm.dueDayOfMonth) || 1)),
      paidThisMonth: false,
    };
    onSaveFinanceData(
      { ...financeData, fixedExpenses: [item, ...(financeData.fixedExpenses || [])] },
      `ثبت هزینه ثابت: ${item.title}`
    );
    setFxForm((prev) => ({ ...prev, title: "", amount: "" }));
    showToast("هزینه ثابت ماهانه ثبت شد.");
  };

  const handleImportHrPayrollAsExpense = () => {
    if (!perms.canManageFixedExpenses || estimatedMonthlyPayroll <= 0) return;
    const existing = (financeData.fixedExpenses || []).find(
      (x) => x.id === "fx-hr-payroll-sync"
    );
    const synced: FixedExpenseItem = {
      id: "fx-hr-payroll-sync",
      title: "حقوق و پاداش ماهانه پرسنل (متصل به منابع انسانی)",
      category: "حقوق و بیمه",
      amount: Math.round(estimatedMonthlyPayroll),
      location: "all",
      dueDayOfMonth: 1,
      paidThisMonth: existing?.paidThisMonth || false,
      note: "به‌روزرسانی خودکار از تب حقوق دپارتمان منابع انسانی",
    };
    const nextList = existing
      ? (financeData.fixedExpenses || []).map((x) =>
          x.id === "fx-hr-payroll-sync" ? synced : x
        )
      : [synced, ...(financeData.fixedExpenses || [])];
    onSaveFinanceData(
      { ...financeData, fixedExpenses: nextList },
      "همگام‌سازی برآورد حقوق ماهانه منابع انسانی با سود و زیان"
    );
    showToast("برآورد حقوق پرسنل از دپارتمان منابع انسانی به هزینه‌های ماهانه اضافه شد.");
  };

  const handleToggleFixedPaid = (id: string) => {
    if (!perms.canManageFixedExpenses) return;
    onSaveFinanceData(
      {
        ...financeData,
        fixedExpenses: (financeData.fixedExpenses || []).map((fx) =>
          fx.id === id ? { ...fx, paidThisMonth: !fx.paidThisMonth } : fx
        ),
      },
      "تغییر وضعیت پرداخت هزینه ثابت"
    );
  };

  const handleDeleteFixedExpense = (id: string) => {
    if (!perms.canManageFixedExpenses) return;
    onSaveFinanceData(
      {
        ...financeData,
        fixedExpenses: (financeData.fixedExpenses || []).filter((fx) => fx.id !== id),
      },
      "حذف هزینه ثابت"
    );
  };

  const saveTargets = () => {
    if (!perms.canEditPnlTargets) return;
    const cogs = Math.max(10, Math.min(80, Number(toEnglishDigits(targetCogsDraft)) || 34));
    const waste = Math.max(0.5, Math.min(20, Number(toEnglishDigits(maxWasteDraft)) || 3));
    onSaveFinanceData(
      { ...financeData, targetCogsPercent: cogs, maxWastePercent: waste },
      "تنظیم سقف استاندارد بهای تمام‌شده و ضایعات"
    );
    setEditingTargets(false);
    showToast("حدود استاندارد سود و زیان ذخیره شد.");
  };

  const handleSyncPayrollFixedExpense = (totalNetPayable: number, monthLabel: string) => {
    if (!perms.canManageFixedExpenses) return;
    const title = `حقوق و دستمزد پرسنل (${monthLabel})`;
    const existing = (financeData.fixedExpenses || []).find(
      (fx) => fx.category === "حقوق و بیمه" && fx.id === "fx-payroll-sync"
    );
    const updatedList: FixedExpenseItem[] = existing
      ? (financeData.fixedExpenses || []).map((fx) =>
          fx.id === "fx-payroll-sync"
            ? { ...fx, title, amount: totalNetPayable }
            : fx
        )
      : [
          {
            id: "fx-payroll-sync",
            title,
            category: "حقوق و بیمه",
            amount: totalNetPayable,
            location: "all",
            dueDayOfMonth: 1,
            paidThisMonth: false,
          },
          ...(financeData.fixedExpenses || []),
        ];
    onSaveFinanceData(
      { ...financeData, fixedExpenses: updatedList },
      `به‌روزرسانی ردیف حقوق پرسنل در سود و زیان (${formatToman(totalNetPayable)} تومان)`
    );
    showToast(
      `جمع حقوق ماهانه (${formatToman(totalNetPayable)} تومان) در هزینه‌های ثابت سود و زیان ثبت شد.`
    );
  };

  const urgentChecksCount = checkStats.overdueCount + checkStats.dueSoonCount;

  const allNavTabs: Array<{
    id: FinanceTabId;
    label: string;
    shortMobile: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    badge?: number;
  }> = [
    {
      id: "closing",
      label: "بستن صندوق شب",
      shortMobile: "صندوق",
      icon: Wallet,
      badge: filteredClosings.length,
    },
    {
      id: "invoices",
      label: "فاکتور و تأمین‌کنندگان",
      shortMobile: "فاکتور",
      icon: Receipt,
      badge: debtSummary.openInvoicesCount,
    },
    {
      id: "checks",
      label: "تقویم چک‌های صیادی",
      shortMobile: "چک‌ها",
      icon: CalendarClock,
      badge: urgentChecksCount,
    },
    {
      id: "pnl",
      label: "سود، زیان و پرت پنهان",
      shortMobile: "سود و زیان",
      icon: TrendingUp,
      badge: pnlReport.anomalyLevel === "alert" ? 1 : 0,
    },
    ...(hrData
      ? [
          {
            id: "payroll" as FinanceTabId,
            label: "حقوق و دستمزد",
            shortMobile: "حقوق",
            icon: Banknote,
            badge: (hrData.employees || []).filter((e) => e.active !== false).length,
          },
        ]
      : []),
    ...(isCeo && onUpdateUserFinanceAccess
      ? [
          {
            id: "access" as FinanceTabId,
            label: "دسترسی افراد",
            shortMobile: "دسترسی",
            icon: ShieldCheck,
            badge: systemUsers.filter((u) => u.role !== "ceo" && u.financeAccess?.enabled).length,
          },
        ]
      : []),
  ];

  const navTabs = allNavTabs.filter((t) => allAllowedTabIds.includes(t.id));

  return (
    <div className="lg:flex lg:items-start lg:gap-5 pb-20 lg:pb-4">
      {/* سایدبار پیشخوان اختصاصی دسکتاپ */}
      <aside
        aria-label="منوی پیشخوان مالی دسکتاپ"
        className="hidden lg:flex flex-col w-64 xl:w-72 shrink-0 sticky top-4 self-start max-h-[calc(100vh-2rem)] bg-white border border-[#DCE6D3] rounded-2xl shadow-xs overflow-hidden"
      >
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
                {tagline ? `مالی و صندوق · ${tagline}` : "مالی، صیاد و سود و زیان"}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] px-3 py-2">
            <div className="text-xs font-bold text-[#002D1E] truncate">
              {identity.name}
            </div>
            <div className="text-[11px] text-[#6E7D66] truncate mt-0.5">
              {roleLabel}
              {perms.canViewAllBranches ? "" : ` · ${locationsMap[identity.location] || ""}`}
            </div>
          </div>

          {perms.canViewAllBranches && (
            <div>
              <label className="block text-[11px] font-medium text-[#6E7D66] mb-1">
                محدوده گزارش مالی
              </label>
              <select
                aria-label="انتخاب شعبه گزارش مالی"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="w-full border border-[#DCE6D3] rounded-xl px-2.5 py-2 text-xs font-semibold text-[#002D1E] bg-white"
              >
                <option value="all">همه شعب (تجمیعی)</option>
                {Object.entries(locationsMap).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {navTabs.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            const highlightBadge =
              (t.id === "checks" && urgentChecksCount > 0) ||
              (t.id === "pnl" && pnlReport.anomalyLevel === "alert");
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                  active
                    ? "bg-[#002D1E] text-white"
                    : "text-[#445140] hover:bg-[#F7FBF4] hover:text-[#002D1E]"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon size={16} className="shrink-0 opacity-90" />
                  <span className="truncate">{t.label}</span>
                </span>
                {t.badge ? (
                  <span
                    className={`min-w-[20px] h-5 px-1.5 rounded-full inline-flex items-center justify-center text-[10px] font-bold tabular-nums shrink-0 ${
                      highlightBadge
                        ? "bg-orange-600 text-white"
                        : active
                        ? "bg-white/20 text-white"
                        : "bg-[#F7FBF4] text-[#445140] border border-[#DCE6D3]"
                    }`}
                  >
                    {t.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#DCE6D3] space-y-2.5 bg-[#F7FBF4]/60">
          {(perms.allowedTabs.includes("invoices") ||
            perms.allowedTabs.includes("checks")) && (
            <div
              className={`grid gap-1.5 text-center ${
                perms.allowedTabs.includes("invoices") &&
                perms.allowedTabs.includes("checks")
                  ? "grid-cols-2"
                  : "grid-cols-1"
              }`}
            >
              {perms.allowedTabs.includes("invoices") && (
                <div className="rounded-xl bg-white border border-[#DCE6D3] py-1.5 px-1.5">
                  <div className="text-[10px] text-[#6E7D66]">بدهی تأمین‌کنندگان</div>
                  <div className="text-[11px] font-bold text-[#002D1E] tabular-nums mt-0.5 truncate">
                    {formatToman(debtSummary.totalDebt)} ت
                  </div>
                </div>
              )}
              {perms.allowedTabs.includes("checks") && (
                <div className="rounded-xl bg-white border border-[#DCE6D3] py-1.5 px-1.5">
                  <div className="text-[10px] text-[#6E7D66]">چک‌های ۷ روز</div>
                  <div
                    className={`text-[11px] font-bold tabular-nums mt-0.5 truncate ${
                      urgentChecksCount > 0 ? "text-orange-700" : "text-[#002D1E]"
                    }`}
                  >
                    {urgentChecksCount} فقره
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={() => onGoDepartment("inventory")}
              className="flex items-center justify-center gap-1 rounded-xl bg-white border border-[#DCE6D3] hover:bg-[#EAF6F3] text-[#002D1E] py-2 px-1 text-[11px] font-semibold transition whitespace-nowrap"
            >
              <Package size={12} className="text-[#3F7D4C]" />
              <span>انبار</span>
            </button>
            <button
              type="button"
              onClick={() => onGoDepartment("hr")}
              className="flex items-center justify-center gap-1 rounded-xl bg-white border border-[#DCE6D3] hover:bg-[#EAF6F3] text-[#002D1E] py-2 px-1 text-[11px] font-semibold transition whitespace-nowrap"
            >
              <UsersRound size={12} className="text-[#3F7D4C]" />
              <span>پرسنل</span>
            </button>
            <button
              type="button"
              onClick={() => onGoDepartment("portal")}
              className="flex items-center justify-center gap-1 rounded-xl bg-white border border-[#DCE6D3] hover:bg-[#EAF6F3] text-[#445140] py-2 px-1 text-[11px] font-semibold transition whitespace-nowrap"
            >
              <Building2 size={12} />
              <span>پیشخوان</span>
            </button>
          </div>

          <PWAInstallButton compact className="w-full" />

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRefresh}
              aria-label="به‌روزرسانی اطلاعات"
              className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl bg-white border border-[#DCE6D3] hover:bg-[#EAF6F3] text-[#002D1E] text-[11px] font-medium transition"
            >
              <RefreshCw size={13} />
              <span>بروزرسانی</span>
            </button>
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? "تغییر به حالت روز" : "تغییر به حالت شب"}
              className="p-2 rounded-xl bg-white border border-[#DCE6D3] hover:bg-[#EAF6F3] text-[#002D1E] transition"
            >
              {darkMode ? <Sun size={14} className="text-amber-400" /> : <Moon size={14} />}
            </button>
            <button
              type="button"
              onClick={onLogout}
              aria-label="خروج از حساب"
              className="p-2 rounded-xl bg-white border border-[#DCE6D3] hover:bg-red-50 text-red-600 transition"
            >
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </aside>

      {/* محتوای اصلی دپارتمان مالی */}
      <div className="flex-1 min-w-0 space-y-3">
        {/* انتخاب شعبه فشرده مخصوص موبایل */}
        {perms.canViewAllBranches && (
          <div className="lg:hidden bg-white border border-[#DCE6D3] rounded-xl px-3 py-2 flex items-center justify-between gap-2.5">
            <span className="text-xs font-medium text-[#6E7D66] whitespace-nowrap shrink-0">
              شعبه گزارش:
            </span>
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              aria-label="انتخاب شعبه گزارش مالی"
              className="flex-1 min-w-0 border border-[#DCE6D3] rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#002D1E] bg-[#F7FBF4]"
            >
              <option value="all">همه شعب (تجمیعی)</option>
              {Object.entries(locationsMap).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* منوی پایین راحت مخصوص موبایل */}
        {navTabs.length > 1 && (
          <nav
            aria-label="منوی پایین دپارتمان مالی"
            className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#DCE6D3] px-1.5 py-1.5 shadow-[0_-4px_16px_rgba(0,0,0,0.06)]"
          >
            <div
              className="grid gap-0.5 max-w-lg mx-auto"
              style={{ gridTemplateColumns: `repeat(${navTabs.length}, minmax(0, 1fr))` }}
            >
              {navTabs.map((t) => {
                const Icon = t.icon;
                const active = subTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSubTab(t.id)}
                    className={`flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition min-w-0 ${
                      active
                        ? "bg-[#002D1E] text-white font-bold"
                        : "text-[#445140] hover:bg-[#F7FBF4] font-medium"
                    }`}
                  >
                    <Icon size={15} className="shrink-0 mb-0.5" />
                    <span className="text-[9.5px] truncate max-w-full leading-tight">
                      {t.shortMobile}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>
        )}

        {flash && (
          <div className="bg-[#EAF6F3] border border-[#3F7D4C] text-[#002D1E] rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-center justify-between gap-2">
            <span>{flash}</span>
            <button
              type="button"
              onClick={() => setFlash("")}
              aria-label="بستن پیام"
              className="p-1 rounded-lg text-[#002D1E]"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* ================================================================
            تب ۱: ثبت گزارش پایان شب صندوق (POS Closing)
        ================================================================ */}
        {subTab === "closing" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-[#002D1E] truncate">
                  بستن صندوق پایان شب
                </h2>
                <SectionHelpPopover
                  title="راهنمای بستن صندوق شب"
                  size="sm"
                  tips={[
                    "جمع کارتخوان، کارت‌به‌کارت مستقیم، نقد و سفارش آنلاین (اسنپ‌فود/تپسی‌فود) را با جداکننده سه‌رقمی وارد کنید تا مغایرت به‌طور خودکار محاسبه شود.",
                    "پس از بررسی سرپرست یا حسابدار، گزارش صندوق قفل می‌شود تا هیچ‌کس جز مدیرعامل امکان تغییر یا حذف آن را نداشته باشد.",
                  ]}
                />
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {perms.canViewAllBranches && filteredClosings.length > 0 && (
                  <button
                    type="button"
                    onClick={exportClosingsCsv}
                    className="h-9 px-3 rounded-xl bg-white border border-[#DCE6D3] text-[#002D1E] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <FileSpreadsheet size={13} />
                    <span className="hidden sm:inline">خروجی اکسل</span>
                  </button>
                )}
                {perms.canCreateClosing && (
                  <button
                    type="button"
                    onClick={() => setClosingFormOpen((v) => !v)}
                    className="h-9 px-3 rounded-xl bg-[#002D1E] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Plus size={14} />
                    <span>{closingFormOpen ? "بستن فرم" : "ثبت گزارش امشب"}</span>
                  </button>
                )}
              </div>
            </div>

            {/* کارت‌های خلاصه فروش */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3">
                <div className="text-[11px] text-[#6E7D66]">جمع فروش ثبت‌شده</div>
                <div className="text-sm sm:text-base font-bold text-[#002D1E] tabular-nums mt-1">
                  {formatToman(closingSummary.totalSales)}{" "}
                  <span className="text-[10px] font-normal text-[#6E7D66]">تومان</span>
                </div>
                <div className="text-[10px] text-[#6E7D66] mt-1 tabular-nums">
                  {filteredClosings.length} شیفت ثبت‌شده
                </div>
              </div>
              <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3">
                <div className="text-[11px] text-[#6E7D66]">کارتخوان، کارت‌به‌کارت و آنلاین</div>
                <div className="text-sm sm:text-base font-bold text-[#3F7D4C] tabular-nums mt-1">
                  {formatToman(
                    closingSummary.totalPos +
                      closingSummary.totalCardToCard +
                      closingSummary.totalOnline
                  )}{" "}
                  <span className="text-[10px] font-normal text-[#6E7D66]">تومان</span>
                </div>
                <div className="text-[10px] text-[#6E7D66] mt-1 tabular-nums">
                  آنلاین: {formatToman(closingSummary.totalOnline)} ت
                </div>
              </div>
              <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3">
                <div className="text-[11px] text-[#6E7D66]">نقد خالص کشو / تنخواه</div>
                <div className="text-sm sm:text-base font-bold text-[#002D1E] tabular-nums mt-1">
                  {formatToman(closingSummary.totalCash - closingSummary.totalPetty)}{" "}
                  <span className="text-[10px] font-normal text-[#6E7D66]">تومان</span>
                </div>
                <div className="text-[10px] text-[#6E7D66] mt-1 tabular-nums">
                  تنخواه: {formatToman(closingSummary.totalPetty)} ت
                </div>
              </div>
              <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3">
                <div className="text-[11px] text-[#6E7D66]">مغایرت تجمعی صندوق</div>
                <div
                  className={`text-sm sm:text-base font-bold tabular-nums mt-1 ${
                    closingSummary.totalVariance < -150000
                      ? "text-red-600"
                      : closingSummary.totalVariance > 150000
                      ? "text-amber-700"
                      : "text-[#3F7D4C]"
                  }`}
                >
                  {closingSummary.totalVariance > 0 ? "+" : ""}
                  {formatToman(closingSummary.totalVariance)}{" "}
                  <span className="text-[10px] font-normal">تومان</span>
                </div>
                <div className="text-[10px] text-[#6E7D66] mt-1">
                  {closingSummary.totalVariance === 0
                    ? "تراز کامل"
                    : closingSummary.totalVariance < 0
                    ? "کسری صندوق"
                    : "مازاد صندوق"}
                </div>
              </div>
            </div>

            {/* فرم ثبت بستن صندوق با تقویم شمسی و جداکننده سه‌رقمی */}
            {closingFormOpen && (
              <form
                onSubmit={handleAddClosing}
                className="bg-white border border-[#DCE6D3] rounded-2xl p-4 space-y-3"
              >
                <div className="text-xs font-bold text-[#002D1E]">
                  ثبت گزارش بستن صندوق پایان شب
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">شعبه</label>
                    <select
                      value={cForm.location}
                      disabled={!perms.canViewAllBranches}
                      onChange={(e) => setCForm({ ...cForm, location: e.target.value })}
                      className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs bg-white disabled:opacity-60"
                    >
                      {Object.entries(locationsMap).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      تاریخ گزارش (شمسی)
                    </label>
                    <PersianDatePicker
                      ariaLabel="تاریخ شمسی بستن صندوق"
                      valueIso={cForm.dateIso}
                      onChangeIso={(iso) => setCForm({ ...cForm, dateIso: iso })}
                      quickPresetMode="past"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      تعداد فیش / رسید امروز (اختیاری)
                    </label>
                    <FormattedNumberInput
                      ariaLabel="تعداد فیش امروز"
                      value={cForm.receiptCount}
                      onChangeValue={(v) => setCForm({ ...cForm, receiptCount: v })}
                      placeholder="مثلاً 240"
                      suffix="فیش"
                      showHint={false}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      جمع دستگاه کارتخوان (POS)
                    </label>
                    <FormattedNumberInput
                      ariaLabel="جمع کارتخوان"
                      value={cForm.posSales}
                      onChangeValue={(v) => setCForm({ ...cForm, posSales: v })}
                      placeholder="35,000,000"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      واریز کارت‌به‌کارت مستقیم
                    </label>
                    <FormattedNumberInput
                      ariaLabel="واریز کارت‌به‌کارت"
                      value={cForm.cardToCardSales}
                      onChangeValue={(v) => setCForm({ ...cForm, cardToCardSales: v })}
                      placeholder="2,500,000"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      جمع فروش نقدی
                    </label>
                    <FormattedNumberInput
                      ariaLabel="جمع فروش نقدی"
                      value={cForm.cashSales}
                      onChangeValue={(v) => setCForm({ ...cForm, cashSales: v })}
                      placeholder="5,500,000"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      سفارش آنلاین (اسنپ‌فود / تپسی‌فود)
                    </label>
                    <FormattedNumberInput
                      ariaLabel="جمع سفارش آنلاین"
                      value={cForm.onlineSales}
                      onChangeValue={(v) => setCForm({ ...cForm, onlineSales: v })}
                      placeholder="8,200,000"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      هزینه تنخواه پرداختی از صندوق
                    </label>
                    <FormattedNumberInput
                      ariaLabel="هزینه تنخواه"
                      value={cForm.pettyCash}
                      onChangeValue={(v) => setCForm({ ...cForm, pettyCash: v })}
                      placeholder="650,000"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      جمع فروش سیستم صندوق (برای مغایرت)
                    </label>
                    <FormattedNumberInput
                      ariaLabel="جمع فروش سیستم صندوق"
                      value={cForm.expectedTotal}
                      onChangeValue={(v) => setCForm({ ...cForm, expectedTotal: v })}
                      placeholder={
                        liveClosingPreview.actualTotal > 0
                          ? liveClosingPreview.actualTotal.toLocaleString("en-US")
                          : "خالی = تراز کامل"
                      }
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] text-[#6E7D66] block mb-1">
                    توضیح تنخواه یا علت مغایرت (اختیاری)
                  </label>
                  <input
                    value={cForm.note}
                    onChange={(e) => setCForm({ ...cForm, note: e.target.value })}
                    placeholder="مثلاً خرید یخ، کرایه پیک، خطای کشیدن کارت…"
                    className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs"
                  />
                </div>

                {/* پیش‌نمایش زنده محاسبه */}
                <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <span className="text-[#002D1E]">
                    جمع کل دریافتی: <b>{formatToman(liveClosingPreview.actualTotal)} تومان</b>
                  </span>
                  <span className="text-[#445140]">
                    نقد خالص کشو: <b>{formatToman(liveClosingPreview.netCashInDrawer)} تومان</b>
                  </span>
                  {liveClosingPreview.averageTicket > 0 && (
                    <span className="text-[#445140]">
                      میانگین فیش: <b>{formatToman(liveClosingPreview.averageTicket)} ت</b>
                    </span>
                  )}
                  <span
                    className={`font-bold ${
                      liveClosingPreview.variance < 0
                        ? "text-red-600"
                        : liveClosingPreview.variance > 0
                        ? "text-amber-700"
                        : "text-[#3F7D4C]"
                    }`}
                  >
                    مغایرت: {liveClosingPreview.variance > 0 ? "+" : ""}
                    {formatToman(liveClosingPreview.variance)} تومان
                  </span>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setClosingFormOpen(false)}
                    className="px-4 py-2 rounded-xl border border-[#DCE6D3] text-xs font-semibold text-[#445140]"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-[#002D1E] text-white text-xs font-semibold"
                  >
                    ثبت گزارش صندوق
                  </button>
                </div>
              </form>
            )}

            {/* لیست آکاردئونی گزارش‌های بستن صندوق */}
            <div className="bg-white border border-[#DCE6D3] rounded-2xl overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F7FBF4] border-b border-[#DCE6D3] text-xs font-bold text-[#002D1E]">
                دفتر گزارش‌های پایان شب ({filteredClosings.length} مورد — برای جزئیات کلیک کنید)
              </div>
              {filteredClosings.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#6E7D66]">
                  هنوز گزارش بستن صندوقی برای این شعبه ثبت نشده است.
                </div>
              ) : (
                <div className="divide-y divide-[#DCE6D3]">
                  {filteredClosings.map((c) => {
                    const t = computeClosingTotals(c);
                    const isOpen = expandedClosingId === c.id;
                    return (
                      <div key={c.id}>
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() =>
                            setExpandedClosingId(isOpen ? null : c.id)
                          }
                          className="w-full text-right px-3.5 sm:px-4 py-3 hover:bg-[#F7FBF4]/70 transition flex items-center justify-between gap-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                              <span className="font-bold text-[#002D1E]">
                                {locationsMap[c.location] || c.location}
                              </span>
                              <span className="text-[#6E7D66]" aria-hidden="true">
                                ·
                              </span>
                              <span className="tabular-nums text-[#445140]">
                                {formatIsoAsJalali(c.dateIso, false) || c.dateLabel}
                              </span>
                              <span className="text-[#6E7D66]" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-[11px] text-[#6E7D66]">
                                {c.recordedBy}
                              </span>
                              {c.locked && (
                                <>
                                  <span className="text-[#6E7D66]" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#3F7D4C]">
                                    <Lock size={11} />
                                    قفل‌شده
                                  </span>
                                </>
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 text-[11px] tabular-nums text-[#6E7D66]">
                              <span
                                className={
                                  t.variance < -100000
                                    ? "text-red-600 font-semibold"
                                    : t.variance > 100000
                                    ? "text-amber-700 font-semibold"
                                    : "text-[#3F7D4C]"
                                }
                              >
                                مغایرت: {t.variance > 0 ? "+" : ""}
                                {formatToman(t.variance)} ت
                              </span>
                              {c.pettyCash > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>تنخواه: {formatToman(c.pettyCash)} ت</span>
                                </>
                              )}
                              {t.averageTicket > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>میانگین فیش: {formatToman(t.averageTicket)} ت</span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs sm:text-sm font-bold text-[#002D1E] tabular-nums">
                              {formatToman(t.actualTotal)} ت
                            </span>
                            <span className="w-7 h-7 rounded-lg bg-[#F7FBF4] border border-[#DCE6D3] flex items-center justify-center text-[#445140]">
                              {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            </span>
                          </div>
                        </button>

                        {isOpen && (
                          <div className="px-3.5 sm:px-4 pb-3.5 pt-2 bg-[#F7FBF4]/50 border-t border-[#DCE6D3]/60 space-y-2.5">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-[#445140] tabular-nums">
                              <div className="flex items-center gap-1.5 bg-white border border-[#DCE6D3] rounded-xl px-2.5 py-2">
                                <CreditCard size={12} className="text-[#3F7D4C] shrink-0" />
                                <span>کارتخوان: {formatToman(c.posSales)}</span>
                              </div>
                              <div className="flex items-center gap-1.5 bg-white border border-[#DCE6D3] rounded-xl px-2.5 py-2">
                                <ArrowLeftRight size={12} className="text-[#3F7D4C] shrink-0" />
                                <span>کارت‌به‌کارت: {formatToman(c.cardToCardSales || 0)}</span>
                              </div>
                              <div className="flex items-center gap-1.5 bg-white border border-[#DCE6D3] rounded-xl px-2.5 py-2">
                                <Banknote size={12} className="text-[#3F7D4C] shrink-0" />
                                <span>نقد: {formatToman(c.cashSales)}</span>
                              </div>
                              <div className="flex items-center gap-1.5 bg-white border border-[#DCE6D3] rounded-xl px-2.5 py-2">
                                <Smartphone size={12} className="text-[#3F7D4C] shrink-0" />
                                <span>آنلاین: {formatToman(c.onlineSales)}</span>
                              </div>
                            </div>

                            <div className="text-[11px] text-[#445140] flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                              <span>
                                فروش سیستم صندوق: <b>{formatToman(c.expectedTotal)} ت</b>
                              </span>
                              <span>
                                نقد خالص کشو: <b>{formatToman(t.netCashInDrawer)} ت</b>
                              </span>
                              {c.receiptCount ? (
                                <span>
                                  تعداد فیش: <b>{toPersianDigits(c.receiptCount)}</b>
                                </span>
                              ) : null}
                              {c.locked && c.lockedBy && (
                                <span className="text-[#3F7D4C]">
                                  تأیید و قفل توسط: <b>{c.lockedBy}</b>
                                </span>
                              )}
                            </div>

                            {c.note && (
                              <div className="text-[11px] text-[#6E7D66] bg-white border border-[#DCE6D3] rounded-xl px-3 py-2">
                                توضیح: {c.note}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center justify-end gap-2">
                              {!c.locked && perms.canLockClosing && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleLockClosing(c)}
                                  className="h-8 px-3 rounded-xl bg-[#3F7D4C] text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Lock size={12} />
                                  <span>تأیید و قفل سند</span>
                                </button>
                              )}
                              {c.locked && perms.canUnlockOrDeleteLockedClosing && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleLockClosing(c)}
                                  className="h-8 px-3 rounded-xl bg-white border border-[#DCE6D3] text-[#002D1E] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Unlock size={12} />
                                  <span>بازگشایی قفل (مدیرعامل)</span>
                                </button>
                              )}
                              {((!c.locked && perms.canDeleteUnlockedClosing) ||
                                (c.locked && perms.canUnlockOrDeleteLockedClosing)) && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteClosing(c)}
                                  aria-label="حذف گزارش صندوق"
                                  className="h-8 px-2.5 rounded-xl border border-red-200 bg-white text-red-600 text-[11px] font-semibold inline-flex items-center gap-1"
                                >
                                  <Trash2 size={12} />
                                  <span>حذف</span>
                                </button>
                              )}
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
        )}

        {/* ================================================================
            تب ۲: فاکتورهای خرید، پرداخت‌های مرحله‌ای و اتصال مستقیم به انبار
        ================================================================ */}
        {subTab === "invoices" && perms.allowedTabs.includes("invoices") && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-[#002D1E] truncate">
                  فاکتورهای خرید، بدهی و همگام‌سازی انبار
                </h2>
                <SectionHelpPopover
                  title="هماهنگی فاکتور خرید با انبار"
                  size="sm"
                  tips={[
                    "هنگام ثبت فاکتور خرید می‌توانید اقلام انبار را به فاکتور وصل کنید تا موجودی انبار و قیمت خرید واحد به‌صورت خودکار به‌روزرسانی شود.",
                    "برای هر فاکتور نسیه می‌توانید چند پرداخت مرحله‌ای (کارت‌به‌کارت، شبا، چک یا نقد) با شماره پیگیری ثبت کنید.",
                  ]}
                />
              </div>
              {perms.canManageInvoices && (
                <button
                  type="button"
                  onClick={() => setInvoiceFormOpen((v) => !v)}
                  className="h-9 px-3 rounded-xl bg-[#002D1E] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus size={14} />
                  <span>{invoiceFormOpen ? "بستن فرم" : "فاکتور جدید"}</span>
                </button>
              )}
            </div>

            {/* خلاصه بدهی‌ها و اتصال به انبار */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3">
                <div className="text-[11px] text-[#6E7D66]">جمع کل خرید ثبت‌شده</div>
                <div className="text-base font-bold text-[#002D1E] tabular-nums mt-1">
                  {formatToman(debtSummary.totalBilled)} تومان
                </div>
                <div className="text-[10px] text-[#3F7D4C] mt-0.5 tabular-nums">
                  {debtSummary.syncedToInventoryCount} فاکتور همگام‌شده با موجودی انبار
                </div>
              </div>
              <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3">
                <div className="text-[11px] text-[#6E7D66]">پرداخت‌شده</div>
                <div className="text-base font-bold text-[#3F7D4C] tabular-nums mt-1">
                  {formatToman(debtSummary.totalPaid)} تومان
                </div>
              </div>
              <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3">
                <div className="text-[11px] text-[#6E7D66]">
                  مانده بدهی باز ({debtSummary.openInvoicesCount} فاکتور)
                </div>
                <div
                  className={`text-base font-bold tabular-nums mt-1 ${
                    debtSummary.totalDebt > 0 ? "text-orange-700" : "text-[#3F7D4C]"
                  }`}
                >
                  {formatToman(debtSummary.totalDebt)} تومان
                </div>
              </div>
            </div>

            {/* فرم ثبت فاکتور خرید جدید با تقویم شمسی، جداکننده عدد و اتصال مستقیم به انبار */}
            {invoiceFormOpen && perms.canManageInvoices && (
              <form
                onSubmit={handleAddInvoice}
                className="bg-white border border-[#DCE6D3] rounded-2xl p-4 space-y-3"
              >
                <div className="text-xs font-bold text-[#002D1E]">
                  ثبت فاکتور خرید جدید
                </div>

                {/* بخش اتصال به اقلام انبار (اختیاری ولی بسیار کاربردی) */}
                <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#002D1E]">
                      <Link2 size={14} className="text-[#3F7D4C]" />
                      <span>اتصال به اقلام انبار (افزایش موجودی و قیمت خرید)</span>
                    </div>
                    <label className="flex items-center gap-1.5 text-[11px] text-[#445140] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={invForm.syncToInventory}
                        onChange={(e) =>
                          setInvForm({ ...invForm, syncToInventory: e.target.checked })
                        }
                        className="accent-[#002D1E]"
                      />
                      <span>ورود خودکار به انبار پس از ثبت</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
                    <div className="sm:col-span-5">
                      <select
                        aria-label="انتخاب کالای انبار برای فاکتور"
                        value={itemPickerId}
                        onChange={(e) => {
                          const id = e.target.value;
                          setItemPickerId(id);
                          const found = inventory.find((it) => String(it.id) === id);
                          if (found?.unitPrice) {
                            setItemPickerPrice(String(found.unitPrice));
                          }
                        }}
                        className="w-full border border-[#DCE6D3] rounded-xl px-2.5 py-2 text-xs bg-white"
                      >
                        <option value="">انتخاب کالا از انبار (اختیاری)…</option>
                        {inventory.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.name} ({it.category} · {it.unit})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        inputMode="decimal"
                        value={itemPickerQty}
                        onChange={(e) => setItemPickerQty(toEnglishDigits(e.target.value))}
                        placeholder="مقدار"
                        className="w-full border border-[#DCE6D3] rounded-xl px-2.5 py-2 text-xs bg-white tabular-nums text-center"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <FormattedNumberInput
                        ariaLabel="قیمت خرید واحد"
                        value={itemPickerPrice}
                        onChangeValue={setItemPickerPrice}
                        placeholder="قیمت واحد"
                        showHint={false}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        onClick={handleAddLinkedItem}
                        className="w-full h-[34px] rounded-xl bg-[#3F7D4C] text-white text-xs font-semibold whitespace-nowrap"
                      >
                        + افزودن قلم
                      </button>
                    </div>
                  </div>

                  {linkedItemsDraft.length > 0 && (
                    <div className="divide-y divide-[#DCE6D3] rounded-xl bg-white border border-[#DCE6D3] text-[11px] tabular-nums">
                      {linkedItemsDraft.map((line, idx) => (
                        <div
                          key={`${line.itemId}-${idx}`}
                          className="px-3 py-1.5 flex items-center justify-between gap-2"
                        >
                          <span className="font-semibold text-[#002D1E]">
                            {line.itemName} ({line.quantity} {line.unit} ×{" "}
                            {formatToman(line.unitPrice)} ت)
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-bold text-[#3F7D4C]">
                              {formatToman(Math.round(line.quantity * line.unitPrice))} ت
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveLinkedItem(idx)}
                              aria-label="حذف قلم"
                              className="text-red-600 p-0.5"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      نام تأمین‌کننده / فروشنده
                    </label>
                    <input
                      value={invForm.supplierName}
                      onChange={(e) =>
                        setInvForm({ ...invForm, supplierName: e.target.value })
                      }
                      placeholder="مثلاً لبنیات دشت / پخش میوه"
                      className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      دسته‌بندی خرید
                    </label>
                    <select
                      value={invForm.category}
                      onChange={(e) =>
                        setInvForm({
                          ...invForm,
                          category: e.target.value as InvoiceCategory,
                        })
                      }
                      className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs bg-white"
                    >
                      {INVOICE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      شماره فاکتور و شعبه مقصد
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        value={invForm.invoiceNumber}
                        onChange={(e) =>
                          setInvForm({ ...invForm, invoiceNumber: e.target.value })
                        }
                        placeholder="شماره فاکتور"
                        className="flex-1 min-w-0 border border-[#DCE6D3] rounded-xl px-2.5 py-2 text-xs tabular-nums"
                      />
                      <select
                        value={invForm.location}
                        disabled={!perms.canViewAllBranches}
                        onChange={(e) =>
                          setInvForm({ ...invForm, location: e.target.value })
                        }
                        className="border border-[#DCE6D3] rounded-xl px-2 py-2 text-xs bg-white disabled:opacity-60"
                      >
                        {Object.entries(locationsMap).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      مبلغ کل فاکتور
                    </label>
                    <FormattedNumberInput
                      ariaLabel="مبلغ کل فاکتور"
                      value={invForm.totalAmount}
                      onChangeValue={(v) => setInvForm({ ...invForm, totalAmount: v })}
                      placeholder="14,500,000"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      مبلغ پرداخت‌شده فعلی (۰ = نسیه)
                    </label>
                    <FormattedNumberInput
                      ariaLabel="مبلغ پرداخت‌شده"
                      value={invForm.paidAmount}
                      onChangeValue={(v) => setInvForm({ ...invForm, paidAmount: v })}
                      placeholder="0"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      روش تسویه و نوع فاکتور
                    </label>
                    <div className="flex items-center gap-2">
                      <select
                        value={invForm.paymentMethod}
                        onChange={(e) =>
                          setInvForm({
                            ...invForm,
                            paymentMethod: e.target.value as "cash" | "credit" | "check",
                          })
                        }
                        className="flex-1 border border-[#DCE6D3] rounded-xl px-2.5 py-2 text-xs bg-white"
                      >
                        <option value="credit">نسیه / حساب باز</option>
                        <option value="cash">نقدی / کارت‌به‌کارت</option>
                        <option value="check">چک صیادی</option>
                      </select>
                      <label className="flex items-center gap-1 text-[11px] text-[#445140] whitespace-nowrap cursor-pointer">
                        <input
                          type="checkbox"
                          checked={invForm.isOfficial}
                          onChange={(e) =>
                            setInvForm({ ...invForm, isOfficial: e.target.checked })
                          }
                          className="accent-[#002D1E]"
                        />
                        <span>رسمی (۱۰٪)</span>
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      تاریخ فاکتور (شمسی)
                    </label>
                    <PersianDatePicker
                      ariaLabel="تاریخ شمسی فاکتور"
                      valueIso={invForm.dateIso}
                      onChangeIso={(iso) => setInvForm({ ...invForm, dateIso: iso })}
                      quickPresetMode="past"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      تاریخ سررسید تسویه (شمسی)
                    </label>
                    <PersianDatePicker
                      ariaLabel="سررسید شمسی فاکتور"
                      valueIso={invForm.dueDateIso}
                      onChangeIso={(iso) => setInvForm({ ...invForm, dueDateIso: iso })}
                      quickPresetMode="future"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      توضیحات فاکتور
                    </label>
                    <input
                      value={invForm.note}
                      onChange={(e) => setInvForm({ ...invForm, note: e.target.value })}
                      placeholder="شرح اقلام یا شماره بارنامه…"
                      className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setInvoiceFormOpen(false)}
                    className="px-4 py-2 rounded-xl border border-[#DCE6D3] text-xs font-semibold"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-[#002D1E] text-white text-xs font-semibold"
                  >
                    ذخیره فاکتور
                  </button>
                </div>
              </form>
            )}

            {/* آکاردئون مانده حساب به تفکیک تأمین‌کننده */}
            {debtSummary.bySupplier.length > 0 && (
              <div className="bg-white border border-[#DCE6D3] rounded-2xl overflow-hidden">
                <button
                  type="button"
                  aria-expanded={supplierSummaryOpen}
                  onClick={() => setSupplierSummaryOpen((v) => !v)}
                  className="w-full px-4 py-2.5 bg-[#F7FBF4] flex items-center justify-between gap-2 text-xs font-bold text-[#002D1E]"
                >
                  <span>
                    مانده حساب به تفکیک تأمین‌کننده ({debtSummary.bySupplier.length} طرف حساب)
                  </span>
                  {supplierSummaryOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
                {supplierSummaryOpen && (
                  <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 border-t border-[#DCE6D3]">
                    {debtSummary.bySupplier.map((s) => (
                      <div
                        key={s.supplierName}
                        className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#002D1E] truncate">
                            {s.supplierName}
                          </div>
                          <div className="text-[10px] text-[#6E7D66] tabular-nums">
                            {s.invoiceCount} فاکتور · کل: {formatToman(s.totalBilled)}
                          </div>
                        </div>
                        <div
                          className={`text-xs font-bold tabular-nums shrink-0 ${
                            s.remainingDebt > 0 ? "text-orange-700" : "text-[#3F7D4C]"
                          }`}
                        >
                          {s.remainingDebt > 0 ? `${formatToman(s.remainingDebt)} ت` : "تسویه"}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* جستجو و فیلتر فاکتورها */}
            <div className="bg-white border border-[#DCE6D3] rounded-2xl p-2.5 flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search
                  size={14}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6E7D66]"
                />
                <input
                  value={invSearch}
                  onChange={(e) => setInvSearch(e.target.value)}
                  placeholder="جستجوی تأمین‌کننده یا شماره فاکتور…"
                  className="w-full bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl pr-8 pl-3 py-2 text-xs"
                />
              </div>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: "all", label: "همه" },
                    { id: "unpaid", label: "بدهی باز" },
                    { id: "paid", label: "تسویه‌شده" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setInvFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap ${
                      invFilter === f.id
                        ? "bg-[#002D1E] text-white border-[#002D1E]"
                        : "bg-white text-[#445140] border-[#DCE6D3]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* فهرست آکاردئونی فاکتورها */}
            <div className="bg-white border border-[#DCE6D3] rounded-2xl overflow-hidden divide-y divide-[#DCE6D3]">
              {filteredInvoices.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#6E7D66]">
                  فاکتوری مطابق فیلتر انتخابی یافت نشد.
                </div>
              ) : (
                filteredInvoices.map((inv) => {
                  const remaining = Math.max(0, inv.totalAmount - inv.paidAmount);
                  const isPaid = remaining === 0;
                  const isOpen = expandedInvoiceId === inv.id;
                  const pDraft = partialPayDraft[inv.id] || {
                    amount: "",
                    method: "card" as PaymentMethodType,
                    refCode: "",
                    dateIso: isoDaysFromNow(0),
                  };

                  return (
                    <div key={inv.id}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setExpandedInvoiceId(isOpen ? null : inv.id)}
                        className="w-full text-right p-3.5 hover:bg-[#F7FBF4]/70 transition flex items-center justify-between gap-2.5"
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                            <span className="font-bold text-[#002D1E]">
                              {inv.supplierName}
                            </span>
                            <span className="text-[#6E7D66]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[#445140]">{inv.category}</span>
                            {inv.syncedToInventory && (
                              <>
                                <span className="text-[#6E7D66]" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-[11px] font-semibold text-[#3F7D4C]">
                                  همگام با انبار
                                </span>
                              </>
                            )}
                            {inv.isOfficial && (
                              <>
                                <span className="text-[#6E7D66]" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-[11px] text-[#445140]">
                                  رسمی (ارزش افزوده ۱۰٪)
                                </span>
                              </>
                            )}
                          </div>
                          <div className="text-[11px] text-[#6E7D66] flex flex-wrap gap-x-2.5 gap-y-0.5 tabular-nums">
                            <span>{locationsMap[inv.location] || inv.location}</span>
                            <span aria-hidden="true">·</span>
                            <span>تاریخ: {inv.dateLabel}</span>
                            {inv.dueDateIso && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>سررسید: {persianDateFromIso(inv.dueDateIso)}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-left tabular-nums">
                            <div className="text-xs sm:text-sm font-bold text-[#002D1E]">
                              {formatToman(inv.totalAmount)} ت
                            </div>
                            <div
                              className={`text-[11px] font-semibold ${
                                isPaid ? "text-[#3F7D4C]" : "text-orange-700"
                              }`}
                            >
                              {isPaid ? "تسویه کامل" : `مانده: ${formatToman(remaining)} ت`}
                            </div>
                          </div>
                          <span className="w-7 h-7 rounded-lg bg-[#F7FBF4] border border-[#DCE6D3] flex items-center justify-center text-[#445140]">
                            {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </span>
                        </div>
                      </button>

                      {isOpen && (
                        <div className="px-3.5 sm:px-4 pb-4 pt-2 bg-[#F7FBF4]/50 border-t border-[#DCE6D3]/60 space-y-3 text-xs">
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#445140] tabular-nums">
                            {inv.invoiceNumber && (
                              <span>
                                شماره فاکتور: <b>#{inv.invoiceNumber}</b>
                              </span>
                            )}
                            <span>
                              پرداخت‌شده: <b className="text-[#3F7D4C]">{formatToman(inv.paidAmount)} ت</b>
                            </span>
                            <span>
                              ثبت‌کننده: <b>{inv.recordedBy}</b>
                            </span>
                            {inv.note && <span>توضیح: {inv.note}</span>}
                          </div>

                          {/* اقلام متصل به انبار */}
                          {inv.linkedItems && inv.linkedItems.length > 0 && (
                            <div className="rounded-xl bg-white border border-[#DCE6D3] p-2.5 space-y-1">
                              <div className="text-[11px] font-bold text-[#002D1E]">
                                اقلام ثبت‌شده در انبار با این فاکتور:
                              </div>
                              <div className="divide-y divide-[#DCE6D3]/60 text-[11px] tabular-nums">
                                {inv.linkedItems.map((l, idx) => (
                                  <div
                                    key={`${l.itemId}-${idx}`}
                                    className="py-1 flex items-center justify-between"
                                  >
                                    <span>
                                      {l.itemName} — {l.quantity} {l.unit} (واحد{" "}
                                      {formatToman(l.unitPrice)} ت)
                                    </span>
                                    <span className="font-semibold text-[#002D1E]">
                                      {formatToman(Math.round(l.quantity * l.unitPrice))} ت
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* تاریخچه پرداخت‌های مرحله‌ای */}
                          {inv.payments && inv.payments.length > 0 && (
                            <div className="rounded-xl bg-white border border-[#DCE6D3] p-2.5 space-y-1">
                              <div className="text-[11px] font-bold text-[#002D1E]">
                                سوابق پرداخت ({inv.payments.length})
                              </div>
                              <div className="divide-y divide-[#DCE6D3]/60 text-[11px] tabular-nums">
                                {inv.payments.map((p) => (
                                  <div
                                    key={p.id}
                                    className="py-1 flex flex-wrap items-center justify-between gap-2"
                                  >
                                    <span className="text-[#445140]">
                                      {p.dateLabel} · {PAYMENT_METHOD_LABELS[p.method]}
                                      {p.refCode ? ` · پیگیری ${p.refCode}` : ""} ({p.recordedBy})
                                    </span>
                                    <span className="font-bold text-[#3F7D4C]">
                                      {formatToman(p.amount)} ت
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* فرم پرداخت جزئی / علی‌الحساب */}
                          {!isPaid && perms.canManageInvoices && (
                            <div className="rounded-xl bg-white border border-[#DCE6D3] p-3 space-y-2">
                              <div className="text-[11px] font-bold text-[#002D1E]">
                                ثبت پرداخت جدید (علی‌الحساب یا تسویه)
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-start">
                                <FormattedNumberInput
                                  ariaLabel="مبلغ پرداخت جزئی"
                                  value={pDraft.amount}
                                  onChangeValue={(v) =>
                                    setPartialPayDraft((prev) => ({
                                      ...prev,
                                      [inv.id]: { ...pDraft, amount: v },
                                    }))
                                  }
                                  placeholder={remaining.toLocaleString("en-US")}
                                  showHint={false}
                                />
                                <select
                                  value={pDraft.method}
                                  onChange={(e) =>
                                    setPartialPayDraft((prev) => ({
                                      ...prev,
                                      [inv.id]: {
                                        ...pDraft,
                                        method: e.target.value as PaymentMethodType,
                                      },
                                    }))
                                  }
                                  className="border border-[#DCE6D3] rounded-xl px-2.5 py-2 text-xs bg-white"
                                >
                                  {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                                    <option key={k} value={k}>
                                      {v}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  value={pDraft.refCode}
                                  onChange={(e) =>
                                    setPartialPayDraft((prev) => ({
                                      ...prev,
                                      [inv.id]: { ...pDraft, refCode: e.target.value },
                                    }))
                                  }
                                  placeholder="شماره پیگیری (اختیاری)"
                                  className="border border-[#DCE6D3] rounded-xl px-2.5 py-2 text-xs tabular-nums"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleRecordPartialPayment(inv)}
                                  className="h-[34px] rounded-xl bg-[#002D1E] text-white text-xs font-semibold whitespace-nowrap"
                                >
                                  ثبت پرداخت
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {!isPaid && perms.canManageInvoices && (
                              <button
                                type="button"
                                onClick={() => handleSettleInvoice(inv)}
                                className="h-8 px-3 rounded-xl bg-[#3F7D4C] text-white text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1"
                              >
                                <Check size={12} />
                                <span>تسویه کامل مانده</span>
                              </button>
                            )}
                            {perms.canDeleteInvoices && (
                              <button
                                type="button"
                                onClick={() => handleDeleteInvoice(inv.id)}
                                aria-label="حذف فاکتور"
                                className="h-8 px-2.5 rounded-xl border border-red-200 bg-white text-red-600 text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <Trash2 size={12} />
                                <span>حذف فاکتور</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ================================================================
            تب ۳: تقویم چک‌های صیادی ایران
        ================================================================ */}
        {subTab === "checks" && perms.allowedTabs.includes("checks") && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-[#002D1E] truncate">
                  تقویم چک‌های صیادی (سامانه صیاد)
                </h2>
                <SectionHelpPopover
                  title="مدیریت چک‌های صیادی در ایران"
                  size="sm"
                  tips={[
                    "شناسه ۱۶ رقمی صیاد و وضعیت ثبت در سامانه صیاد (ثبت‌نشده / ثبت‌شده / تأیید گیرنده) برای هر چک ثبت می‌شود تا پیش از سررسید هیچ چکی بدون ثبت صیاد نماند.",
                    "چک‌های سررسید ۷ روز آینده به‌طور خودکار در داشبورد مدیرعامل هشدار می‌دهند.",
                  ]}
                />
              </div>
              {perms.canManageChecks && (
                <button
                  type="button"
                  onClick={() => setCheckFormOpen((v) => !v)}
                  className="h-9 px-3 rounded-xl bg-[#002D1E] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus size={14} />
                  <span>{checkFormOpen ? "بستن فرم" : "ثبت چک صیادی"}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3">
                <div className="text-[11px] text-[#6E7D66]">چک‌های پرداختی در جریان</div>
                <div className="text-sm sm:text-base font-bold text-[#002D1E] tabular-nums mt-1">
                  {formatToman(checkStats.totalPendingPayable)} ت
                </div>
              </div>
              <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3">
                <div className="text-[11px] text-[#6E7D66]">
                  سررسید تا ۷ روز ({urgentChecksCount} فقره)
                </div>
                <div
                  className={`text-sm sm:text-base font-bold tabular-nums mt-1 ${
                    urgentChecksCount > 0 ? "text-orange-700" : "text-[#3F7D4C]"
                  }`}
                >
                  {formatToman(checkStats.dueSoonPayableAmount)} ت
                </div>
              </div>
              <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3">
                <div className="text-[11px] text-[#6E7D66]">چک‌های دریافتی در جریان</div>
                <div className="text-sm sm:text-base font-bold text-[#3F7D4C] tabular-nums mt-1">
                  {formatToman(checkStats.totalPendingReceivable)} ت
                </div>
              </div>
              <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3">
                <div className="text-[11px] text-[#6E7D66]">نیاز به ثبت در صیاد</div>
                <div
                  className={`text-sm sm:text-base font-bold tabular-nums mt-1 ${
                    checkStats.unregisteredSayyadCount > 0
                      ? "text-red-600"
                      : "text-[#3F7D4C]"
                  }`}
                >
                  {toPersianDigits(checkStats.unregisteredSayyadCount)} فقره
                </div>
              </div>
            </div>

            {checkFormOpen && perms.canManageChecks && (
              <form
                onSubmit={handleAddCheck}
                className="bg-white border border-[#DCE6D3] rounded-2xl p-4 space-y-3"
              >
                <div className="text-xs font-bold text-[#002D1E]">
                  ثبت چک صیادی جدید در تقویم
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">نوع چک</label>
                    <select
                      value={chkForm.type}
                      onChange={(e) =>
                        setChkForm({
                          ...chkForm,
                          type: e.target.value as "payable" | "receivable",
                        })
                      }
                      className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs bg-white"
                    >
                      <option value="payable">چک پرداختی (به تأمین‌کننده / اجاره)</option>
                      <option value="receivable">چک دریافتی (از مشتری / عمده)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      در وجه / نام طرف حساب
                    </label>
                    <input
                      value={chkForm.payee}
                      onChange={(e) => setChkForm({ ...chkForm, payee: e.target.value })}
                      placeholder="نام شخص یا شرکت"
                      className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">مبلغ چک</label>
                    <FormattedNumberInput
                      ariaLabel="مبلغ چک"
                      value={chkForm.amount}
                      onChangeValue={(v) => setChkForm({ ...chkForm, amount: v })}
                      placeholder="15,000,000"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      تاریخ سررسید (شمسی)
                    </label>
                    <PersianDatePicker
                      ariaLabel="تاریخ سررسید شمسی چک"
                      valueIso={chkForm.dueDateIso}
                      onChangeIso={(iso) => setChkForm({ ...chkForm, dueDateIso: iso })}
                      quickPresetMode="future"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">بانک</label>
                    <select
                      value={chkForm.bankName}
                      onChange={(e) => setChkForm({ ...chkForm, bankName: e.target.value })}
                      className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs bg-white"
                    >
                      {IRANIAN_BANKS.map((bank) => (
                        <option key={bank} value={bank}>
                          {bank}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      شناسه صیادی (۱۶ رقم)
                    </label>
                    <input
                      dir="ltr"
                      inputMode="numeric"
                      maxLength={19}
                      value={sayyadCheck.formatted}
                      onChange={(e) =>
                        setChkForm({
                          ...chkForm,
                          sayyadId: toEnglishDigits(e.target.value)
                            .replace(/[^\d]/g, "")
                            .slice(0, 16),
                        })
                      }
                      placeholder="6401-8293-7465-1029"
                      className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs tabular-nums text-left"
                    />
                    {chkForm.sayyadId && (
                      <div
                        className={`text-[10px] mt-0.5 ${
                          sayyadCheck.valid ? "text-[#3F7D4C]" : "text-orange-700"
                        }`}
                      >
                        {sayyadCheck.valid
                          ? "شناسه صیادی ۱۶ رقمی معتبر است"
                          : `${toPersianDigits(sayyadCheck.digits.length)} از ۱۶ رقم وارد شده`}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      وضعیت ثبت در سامانه صیاد
                    </label>
                    <select
                      value={chkForm.sayyadStatus}
                      onChange={(e) =>
                        setChkForm({
                          ...chkForm,
                          sayyadStatus: e.target.value as SayyadStatus,
                        })
                      }
                      className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs bg-white"
                    >
                      <option value="unregistered">ثبت‌نشده در صیاد (نیاز به اقدام)</option>
                      <option value="registered">ثبت‌شده در سامانه صیاد</option>
                      <option value="confirmed">تأییدشده توسط گیرنده</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      شماره سریال برگه چک
                    </label>
                    <input
                      value={chkForm.checkNumber}
                      onChange={(e) =>
                        setChkForm({ ...chkForm, checkNumber: e.target.value })
                      }
                      placeholder="مثلاً ۸۸۴۱۲۹"
                      className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6E7D66] block mb-1">
                      مربوط به شعبه
                    </label>
                    <select
                      value={chkForm.location}
                      onChange={(e) => setChkForm({ ...chkForm, location: e.target.value })}
                      className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs bg-white"
                    >
                      <option value="all">عمومی / همه شعب</option>
                      {Object.entries(locationsMap).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <input
                  value={chkForm.note}
                  onChange={(e) => setChkForm({ ...chkForm, note: e.target.value })}
                  placeholder="توضیح (بابت فاکتور شماره… یا اجاره شعبه)…"
                  className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCheckFormOpen(false)}
                    className="px-4 py-2 rounded-xl border border-[#DCE6D3] text-xs font-semibold"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-[#002D1E] text-white text-xs font-semibold"
                  >
                    ثبت در تقویم چک
                  </button>
                </div>
              </form>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: "همه چک‌ها" },
                  { id: "pending", label: "در جریان" },
                  { id: "cleared", label: "پاس‌شده" },
                  { id: "bounced", label: "برگشتی" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setChkFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap ${
                    chkFilter === f.id
                      ? "bg-[#002D1E] text-white border-[#002D1E]"
                      : "bg-white text-[#445140] border-[#DCE6D3]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* فهرست آکاردئونی چک‌های صیادی */}
            <div className="bg-white border border-[#DCE6D3] rounded-2xl overflow-hidden divide-y divide-[#DCE6D3]">
              {filteredChecks.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#6E7D66]">
                  چکی در این بخش ثبت نشده است.
                </div>
              ) : (
                filteredChecks.map((c) => {
                  const isOpen = expandedCheckId === c.id;
                  const sInfo = validateSayyadId(c.sayyadId);
                  const urgencyText =
                    c.urgency === "cleared"
                      ? "پاس شده"
                      : c.urgency === "bounced"
                      ? "برگشتی"
                      : c.urgency === "overdue"
                      ? `${toPersianDigits(Math.abs(c.daysUntilDue))} روز گذشته از سررسید`
                      : c.daysUntilDue === 0
                      ? "سررسید امروز"
                      : `${toPersianDigits(c.daysUntilDue)} روز مانده`;
                  const urgencyTone =
                    c.urgency === "cleared"
                      ? "text-[#3F7D4C]"
                      : c.urgency === "bounced" || c.urgency === "overdue"
                      ? "text-red-600"
                      : c.urgency === "due_soon"
                      ? "text-orange-700"
                      : "text-[#6E7D66]";

                  return (
                    <div key={c.id}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setExpandedCheckId(isOpen ? null : c.id)}
                        className="w-full text-right p-3.5 hover:bg-[#F7FBF4]/70 transition flex items-center justify-between gap-2.5"
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                            <span className="font-bold text-[#002D1E]">{c.payee}</span>
                            <span className="text-[#6E7D66]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[#445140]">
                              {c.type === "payable" ? "چک پرداختی" : "چک دریافتی"}
                            </span>
                            <span className="text-[#6E7D66]" aria-hidden="true">
                              ·
                            </span>
                            <span className={`font-semibold tabular-nums ${urgencyTone}`}>
                              {urgencyText}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#6E7D66] flex flex-wrap gap-x-2.5 gap-y-0.5 tabular-nums">
                            <span>سررسید: {persianDateFromIso(c.dueDateIso)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{c.bankName}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                c.sayyadStatus === "unregistered"
                                  ? "text-red-600 font-semibold"
                                  : c.sayyadStatus === "confirmed"
                                  ? "text-[#3F7D4C] font-semibold"
                                  : "text-[#445140]"
                              }
                            >
                              {SAYYAD_STATUS_LABELS[c.sayyadStatus || "registered"]}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs sm:text-sm font-bold text-[#002D1E] tabular-nums">
                            {formatToman(c.amount)} ت
                          </span>
                          <span className="w-7 h-7 rounded-lg bg-[#F7FBF4] border border-[#DCE6D3] flex items-center justify-center text-[#445140]">
                            {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </span>
                        </div>
                      </button>

                      {isOpen && (
                        <div className="px-3.5 sm:px-4 pb-4 pt-2 bg-[#F7FBF4]/50 border-t border-[#DCE6D3]/60 space-y-2.5 text-xs">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                            <div className="rounded-xl bg-white border border-[#DCE6D3] p-2.5 flex items-center justify-between gap-2">
                              <div>
                                <div className="text-[10px] text-[#6E7D66]">
                                  شناسه صیادی ۱۶ رقمی
                                </div>
                                <div
                                  dir="ltr"
                                  className="font-bold text-[#002D1E] tabular-nums mt-0.5 text-left"
                                >
                                  {sInfo.formatted || "ثبت نشده"}
                                </div>
                              </div>
                              {sInfo.digits && (
                                <button
                                  type="button"
                                  onClick={() => copySayyadId(sInfo.digits)}
                                  className="px-2 py-1 rounded-lg bg-[#F7FBF4] border border-[#DCE6D3] text-[#002D1E] inline-flex items-center gap-1"
                                >
                                  <Copy size={11} />
                                  <span>کپی</span>
                                </button>
                              )}
                            </div>

                            <div className="rounded-xl bg-white border border-[#DCE6D3] p-2.5 space-y-0.5 tabular-nums">
                              <div className="text-[10px] text-[#6E7D66]">مشخصات برگه چک</div>
                              <div className="text-[#002D1E] font-medium">
                                {c.bankName} · سریال {c.checkNumber} · سررسید{" "}
                                {formatIsoAsJalali(c.dueDateIso, true)}
                              </div>
                            </div>
                          </div>

                          {c.note && (
                            <div className="text-[11px] text-[#6E7D66] bg-white border border-[#DCE6D3] rounded-xl px-3 py-2">
                              توضیح: {c.note}
                            </div>
                          )}

                          {perms.canManageChecks && (
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {c.sayyadStatus !== "registered" && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateCheck(
                                        c.id,
                                        { sayyadStatus: "registered" },
                                        "وضعیت صیاد به «ثبت‌شده» تغییر یافت."
                                      )
                                    }
                                    className="h-8 px-2.5 rounded-xl bg-white border border-[#DCE6D3] text-[#002D1E] text-[11px] font-semibold"
                                  >
                                    ثبت در صیاد
                                  </button>
                                )}
                                {c.sayyadStatus !== "confirmed" && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateCheck(
                                        c.id,
                                        { sayyadStatus: "confirmed" },
                                        "وضعیت صیاد به «تأیید گیرنده» تغییر یافت."
                                      )
                                    }
                                    className="h-8 px-2.5 rounded-xl bg-white border border-[#3F7D4C] text-[#3F7D4C] text-[11px] font-semibold"
                                  >
                                    تأیید صیاد
                                  </button>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {c.status !== "cleared" && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateCheck(
                                        c.id,
                                        { status: "cleared" },
                                        "چک به‌عنوان پاس‌شده ثبت شد."
                                      )
                                    }
                                    className="h-8 px-3 rounded-xl bg-[#3F7D4C] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                                  >
                                    <CheckCircle2 size={12} />
                                    <span>پاس شد</span>
                                  </button>
                                )}
                                {c.status !== "bounced" && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateCheck(
                                        c.id,
                                        { status: "bounced" },
                                        "وضعیت چک به برگشتی تغییر یافت."
                                      )
                                    }
                                    className="h-8 px-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-semibold"
                                  >
                                    برگشتی
                                  </button>
                                )}
                                {c.status !== "pending" && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateCheck(
                                        c.id,
                                        { status: "pending" },
                                        "وضعیت چک به در جریان بازگشت."
                                      )
                                    }
                                    className="h-8 px-2.5 rounded-xl bg-white border border-[#DCE6D3] text-[#445140] text-[11px] font-semibold"
                                  >
                                    بازگشت به در جریان
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCheck(c.id)}
                                  aria-label="حذف چک"
                                  className="h-8 px-2.5 rounded-xl border border-red-200 bg-white text-red-600 text-[11px] font-semibold inline-flex items-center gap-1"
                                >
                                  <Trash2 size={12} />
                                  <span>حذف</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ================================================================
            تب ۴: تحلیل سود و زیان (ناخالص و خالص)، هزینه‌های ثابت و هماهنگی انبار
        ================================================================ */}
        {subTab === "pnl" && perms.allowedTabs.includes("pnl") && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-[#002D1E] truncate">
                  سود و زیان، هزینه‌های ثابت و کشف پرت پنهان
                </h2>
                <SectionHelpPopover
                  title="تحلیل سود و زیان و اتصال انبار"
                  size="sm"
                  tips={[
                    "فروش واقعی صندوق با مجموع ارزش حواله‌های ارسالی انبار مرکزی، فاکتورهای خرید مستقیم و ضایعات ثبت‌شده مقایسه می‌شود.",
                    "علاوه‌بر سود ناخالص، با ثبت هزینه‌های ثابت ماهانه (اجاره، قبوض و حقوق منابع انسانی) سود خالص واقعی هر شعبه محاسبه می‌گردد.",
                  ]}
                />
              </div>
              {perms.canEditPnlTargets && (
                <button
                  type="button"
                  onClick={() => setEditingTargets((v) => !v)}
                  className="h-9 px-3 rounded-xl bg-white border border-[#DCE6D3] text-[#002D1E] text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  تنظیم سقف استاندارد ({financeData.targetCogsPercent}٪)
                </button>
              )}
            </div>

            {editingTargets && perms.canEditPnlTargets && (
              <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3.5 flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-[11px] text-[#6E7D66] mb-1">
                    سقف استاندارد بهای تمام‌شده مواد به فروش (٪)
                  </label>
                  <input
                    inputMode="numeric"
                    value={targetCogsDraft}
                    onChange={(e) => setTargetCogsDraft(toEnglishDigits(e.target.value))}
                    className="w-28 border border-[#DCE6D3] rounded-xl px-3 py-1.5 text-xs tabular-nums text-center"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6E7D66] mb-1">
                    سقف مجاز ضایعات به فروش (٪)
                  </label>
                  <input
                    inputMode="numeric"
                    value={maxWasteDraft}
                    onChange={(e) => setMaxWasteDraft(toEnglishDigits(e.target.value))}
                    className="w-28 border border-[#DCE6D3] rounded-xl px-3 py-1.5 text-xs tabular-nums text-center"
                  />
                </div>
                <button
                  type="button"
                  onClick={saveTargets}
                  className="px-4 py-2 rounded-xl bg-[#002D1E] text-white text-xs font-semibold"
                >
                  ذخیره استاندارد
                </button>
              </div>
            )}

            {/* وضعیت تشخیص پرت پنهان */}
            <div
              className={`rounded-2xl border p-4 space-y-2 ${
                pnlReport.anomalyLevel === "alert"
                  ? "bg-red-50 border-red-200 text-red-900"
                  : pnlReport.anomalyLevel === "watch"
                  ? "bg-amber-50 border-amber-200 text-amber-950"
                  : "bg-emerald-50 border-emerald-200 text-emerald-900"
              }`}
            >
              <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
                {pnlReport.anomalyLevel === "normal" ? (
                  <CheckCircle2 size={16} className="shrink-0" />
                ) : (
                  <AlertTriangle size={16} className="shrink-0" />
                )}
                <span>
                  {pnlReport.anomalyLevel === "alert"
                    ? "هشدار انحراف و احتمال پرت پنهان / کسری غیرعادی"
                    : pnlReport.anomalyLevel === "watch"
                    ? "نیازمند بررسی دقیق‌تر (انحراف خفیف از هدف)"
                    : "عملکرد مالی و نسبت مصرف انبار در محدوده استاندارد است"}
                </span>
              </div>
              {pnlReport.anomalyReasons.length > 0 ? (
                <ul className="text-xs space-y-1 pr-5 list-disc leading-6">
                  {pnlReport.anomalyReasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs opacity-90">
                  نسبت مصرف به فروش ({pnlReport.actualCogsPercent}٪) متناسب با سقف هدف (
                  {pnlReport.targetCogsPercent}٪) است و کسری غیرعادی مشاهده نشد.
                </p>
              )}
            </div>

            {/* ۵ شاخص کلیدی سود ناخالص، سود خالص و هماهنگی انبار */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3">
                <div className="text-[11px] text-[#6E7D66]">فروش واقعی ثبت‌شده</div>
                <div className="text-sm sm:text-base font-bold text-[#002D1E] tabular-nums mt-1">
                  {formatToman(pnlReport.totalSales)} ت
                </div>
              </div>
              <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3">
                <div className="text-[11px] text-[#6E7D66]">مصرف انبار + خریدها</div>
                <div className="text-sm sm:text-base font-bold text-[#002D1E] tabular-nums mt-1">
                  {formatToman(pnlReport.estimatedConsumptionValue)} ت
                </div>
                <div className="text-[10px] text-[#6E7D66] mt-0.5 tabular-nums">
                  Food Cost: <b>{pnlReport.actualCogsPercent}٪</b> (هدف {pnlReport.targetCogsPercent}٪)
                </div>
              </div>
              <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3">
                <div className="text-[11px] text-[#6E7D66]">ضایعات و پرت پنهان</div>
                <div
                  className={`text-sm sm:text-base font-bold tabular-nums mt-1 ${
                    pnlReport.estimatedHiddenLeakage > 0 || pnlReport.recordedWasteValue > 0
                      ? "text-orange-700"
                      : "text-[#3F7D4C]"
                  }`}
                >
                  {formatToman(pnlReport.recordedWasteValue + pnlReport.estimatedHiddenLeakage)} ت
                </div>
                <div className="text-[10px] text-[#6E7D66] mt-0.5 tabular-nums">
                  ضایعات انبار: {formatToman(pnlReport.recordedWasteValue)} ت
                </div>
              </div>
              <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3">
                <div className="text-[11px] text-[#6E7D66]">سود ناخالص برآوردی</div>
                <div
                  className={`text-sm sm:text-base font-bold tabular-nums mt-1 ${
                    pnlReport.estimatedGrossProfit >= 0 ? "text-[#3F7D4C]" : "text-red-600"
                  }`}
                >
                  {formatToman(pnlReport.estimatedGrossProfit)} ت
                </div>
                <div className="text-[10px] text-[#6E7D66] mt-0.5">
                  قبل از هزینه‌های ثابت
                </div>
              </div>
              <div className="col-span-2 lg:col-span-1 bg-white border border-[#DCE6D3] rounded-2xl p-3">
                <div className="text-[11px] text-[#6E7D66]">سود خالص عملیاتی</div>
                <div
                  className={`text-sm sm:text-base font-bold tabular-nums mt-1 ${
                    pnlReport.estimatedNetProfit >= 0 ? "text-[#002D1E]" : "text-red-600"
                  }`}
                >
                  {formatToman(pnlReport.estimatedNetProfit)} ت
                </div>
                <div className="text-[10px] text-[#6E7D66] mt-0.5 tabular-nums">
                  پس از کسر {formatToman(pnlReport.fixedExpensesTotal)} ت هزینه ثابت
                </div>
              </div>
            </div>

            {/* نوار هماهنگی انبار ↔ مالی */}
            <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs tabular-nums">
              <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-2.5">
                <div className="text-[10px] text-[#6E7D66]">ارزش ریالی موجودی فعلی انبار</div>
                <div className="text-sm font-bold text-[#002D1E] mt-0.5">
                  {formatToman(pnlReport.currentInventoryAssetValue)} تومان
                </div>
              </div>
              <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-2.5">
                <div className="text-[10px] text-[#6E7D66]">حواله‌های ارسالی از انبار مرکزی</div>
                <div className="text-sm font-bold text-[#002D1E] mt-0.5">
                  {formatToman(pnlReport.ordersSupplyValue)} تومان
                </div>
              </div>
              <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-2.5">
                <div className="text-[10px] text-[#6E7D66]">فاکتورهای خرید مستقیم</div>
                <div className="text-sm font-bold text-[#3F7D4C] mt-0.5">
                  {formatToman(pnlReport.purchaseInvoicesValue)} تومان ({pnlReport.syncedInvoicesCount}{" "}
                  همگام با انبار)
                </div>
              </div>
            </div>

            {/* آکاردئون هزینه‌های ثابت ماهانه (اجاره، قبوض، حقوق) */}
            <div className="bg-white border border-[#DCE6D3] rounded-2xl overflow-hidden">
              <button
                type="button"
                aria-expanded={fixedExpensesOpen}
                onClick={() => setFixedExpensesOpen((v) => !v)}
                className="w-full px-4 py-3 bg-[#F7FBF4] flex items-center justify-between gap-2 text-xs font-bold text-[#002D1E]"
              >
                <span>
                  هزینه‌های ثابت ماهانه (اجاره، قبوض، حقوق) — جمع:{" "}
                  <span className="tabular-nums">{formatToman(pnlReport.fixedExpensesTotal)} ت</span>
                </span>
                {fixedExpensesOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>

              {fixedExpensesOpen && (
                <div className="p-3.5 border-t border-[#DCE6D3] space-y-3 text-xs">
                  {perms.canManageFixedExpenses && (
                    <div className="space-y-2.5">
                      {estimatedMonthlyPayroll > 0 && (
                        <div className="rounded-xl bg-[#EAF6F3] border border-[#DCE6D3] p-2.5 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-[#002D1E] tabular-nums">
                            برآورد حقوق و پاداش پرسنل از بخش منابع انسانی:{" "}
                            <b>{formatToman(estimatedMonthlyPayroll)} تومان</b>
                          </span>
                          <button
                            type="button"
                            onClick={handleImportHrPayrollAsExpense}
                            className="px-3 py-1.5 rounded-lg bg-[#002D1E] text-white text-[11px] font-semibold whitespace-nowrap"
                          >
                            همگام‌سازی با سود و زیان
                          </button>
                        </div>
                      )}

                      <form
                        onSubmit={handleAddFixedExpense}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start"
                      >
                        <input
                          value={fxForm.title}
                          onChange={(e) => setFxForm({ ...fxForm, title: e.target.value })}
                          placeholder="عنوان هزینه (مثلاً اجاره شعبه ۱)"
                          className="sm:col-span-4 border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs"
                        />
                        <select
                          value={fxForm.category}
                          onChange={(e) =>
                            setFxForm({
                              ...fxForm,
                              category: e.target.value as FixedExpenseCategory,
                            })
                          }
                          className="sm:col-span-2 border border-[#DCE6D3] rounded-xl px-2 py-2 text-xs bg-white"
                        >
                          {FIXED_EXPENSE_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        <div className="sm:col-span-3">
                          <FormattedNumberInput
                            ariaLabel="مبلغ هزینه ثابت"
                            value={fxForm.amount}
                            onChangeValue={(v) => setFxForm({ ...fxForm, amount: v })}
                            placeholder="مبلغ ماهانه"
                            showHint={false}
                          />
                        </div>
                        <select
                          value={fxForm.location}
                          onChange={(e) => setFxForm({ ...fxForm, location: e.target.value })}
                          className="sm:col-span-2 border border-[#DCE6D3] rounded-xl px-2 py-2 text-xs bg-white"
                        >
                          <option value="all">همه شعب</option>
                          {Object.entries(locationsMap).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          className="sm:col-span-1 h-[34px] rounded-xl bg-[#002D1E] text-white text-xs font-semibold"
                        >
                          ثبت
                        </button>
                      </form>
                    </div>
                  )}

                  <div className="divide-y divide-[#DCE6D3] rounded-xl border border-[#DCE6D3] overflow-hidden">
                    {filteredFixedExpenses.length === 0 ? (
                      <div className="p-4 text-center text-[11px] text-[#6E7D66]">
                        هنوز هزینه ثابتی ثبت نشده است.
                      </div>
                    ) : (
                      filteredFixedExpenses.map((fx) => (
                        <div
                          key={fx.id}
                          className="p-2.5 flex flex-wrap items-center justify-between gap-2 bg-white"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-[#002D1E]">{fx.title}</div>
                            <div className="text-[10px] text-[#6E7D66]">
                              {fx.category} ·{" "}
                              {fx.location === "all"
                                ? "همه شعب"
                                : locationsMap[fx.location] || fx.location}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 tabular-nums">
                            <span className="font-bold text-[#002D1E]">
                              {formatToman(fx.amount)} ت
                            </span>
                            {perms.canManageFixedExpenses && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleToggleFixedPaid(fx.id)}
                                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold border ${
                                    fx.paidThisMonth
                                      ? "bg-[#EAF6F3] border-[#3F7D4C] text-[#3F7D4C]"
                                      : "bg-white border-[#DCE6D3] text-[#6E7D66]"
                                  }`}
                                >
                                  {fx.paidThisMonth ? "پرداخت‌شده" : "در انتظار پرداخت"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteFixedExpense(fx.id)}
                                  aria-label="حذف هزینه ثابت"
                                  className="p-1 text-red-600"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* آکاردئون جدول مقایسه‌ای شعب */}
            <div className="bg-white border border-[#DCE6D3] rounded-2xl overflow-hidden">
              <button
                type="button"
                aria-expanded={branchCompareOpen}
                onClick={() => setBranchCompareOpen((v) => !v)}
                className="w-full px-4 py-2.5 bg-[#F7FBF4] flex items-center justify-between gap-2 text-xs font-bold text-[#002D1E]"
              >
                <span>مقایسه عملکرد و نسبت مصرف شعب</span>
                {branchCompareOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {branchCompareOpen && (
                <div className="divide-y divide-[#DCE6D3] border-t border-[#DCE6D3]">
                  {branchPnlBreakdown.map(({ locKey, locLabel, report }) => {
                    const barWidth =
                      report.actualCogsPercent > 0
                        ? Math.min(100, Math.max(4, report.actualCogsPercent))
                        : 0;
                    return (
                      <div key={locKey} className="p-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="font-bold text-[#002D1E]">{locLabel}</div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums">
                            <span>فروش: {formatToman(report.totalSales)} ت</span>
                            <span>مصرف: {formatToman(report.estimatedConsumptionValue)} ت</span>
                            <span
                              className={`font-bold ${
                                report.anomalyLevel === "alert"
                                  ? "text-red-600"
                                  : report.anomalyLevel === "watch"
                                  ? "text-amber-700"
                                  : "text-[#3F7D4C]"
                              }`}
                            >
                              نسبت مصرف: {report.actualCogsPercent}٪
                            </span>
                          </div>
                        </div>
                        <div className="h-2 rounded-full bg-[#EAF6F3] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              report.anomalyLevel === "alert"
                                ? "bg-red-500"
                                : report.anomalyLevel === "watch"
                                ? "bg-amber-500"
                                : "bg-[#3F7D4C]"
                            }`}
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================
            تب ۵: حقوق و دستمزد پرسنل (متصل به منابع انسانی و سود و زیان)
        ================================================================ */}
        {subTab === "payroll" && perms.canAccessPayroll && hrData && (
          <HrPayrollTab
            hrData={hrData}
            brandName={brandName}
            canManage={
              isCeo || perms.canManageFixedExpenses || identity.role === "accountant"
            }
            context="finance"
            onSyncPayrollToPnl={
              perms.canManageFixedExpenses ? handleSyncPayrollFixedExpense : undefined
            }
            onTotalChange={onPayrollTotalChange}
          />
        )}

        {/* ================================================================
            تب ۶ (فقط مدیرعامل): مدیریت دقیق دسترسی افراد در مالی و حقوق
        ================================================================ */}
        {subTab === "access" && isCeo && onUpdateUserFinanceAccess && (
          <FinanceUserAccessManager
            users={systemUsers}
            locationsMap={locationsMap}
            onSaveUserAccess={onUpdateUserFinanceAccess}
          />
        )}
      </div>
    </div>
  );
}
