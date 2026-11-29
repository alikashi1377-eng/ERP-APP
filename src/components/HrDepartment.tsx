import React, { useEffect, useState, useMemo } from "react";
import {
  Users,
  Calendar,
  CheckSquare,
  Award,
  BookOpen,
  Plus,
  Pencil,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Star,
  ShieldAlert,
  Clock,
  Sparkles,
  FileSpreadsheet,
  UserPlus,
  Check,
  X,
  Printer,
  ChevronDown,
  ChevronUp,
  Sliders,
  Heart,
  ShieldCheck,
  HelpCircle,
  Package,
  Store,
  Coffee,
  ArrowUpDown,
  Droplets,
  LayoutGrid,
  Rows3,
  Table2,
  RefreshCw,
  Banknote,
  Building2,
  Wallet,
  Sun,
  Moon,
  LogOut,
} from "lucide-react";
import { HrPayrollTab } from "./HrPayrollTab";
import { PWAInstallButton } from "./PWAInstallButton";
import {
  DAYS_OF_WEEK,
  DayOfWeekKey,
  DutyIconKey,
  HrStateData,
  HrEmployee,
  HrDutySymbol,
  HrChecklistSection,
  HrChecklistSubmission,
  HrBehaviorLog,
  HrCultureSection,
  HrLogKind,
  HrReasonCategory,
  REWARD_CATEGORIES,
  NOTICE_CATEGORIES,
  WARNING_CATEGORIES,
  getCurrentPersianDayKey,
  computeEmployeeKpiList,
  EmployeeKpiSummary,
} from "../utils/hrLogic";
import {
  CustomFinanceAccess,
  getFinancePermissions,
} from "../utils/financeLogic";
import { LOCATIONS, AuditEntry, WasteEntry } from "../utils/botehLogic";

interface HrDepartmentProps {
  hrData: HrStateData;
  onSaveHrData: (next: HrStateData, auditActionLabel?: string) => void;
  identity: {
    id?: string;
    name: string;
    role: string;
    location: string;
    financeAccess?: CustomFinanceAccess | null;
  };
  activeLocation: string;
  brandName: string;
  logoUrl: string;
  auditLog?: AuditEntry[];
  wasteLog?: WasteEntry[];
  systemUsers?: Array<{
    id: string;
    code: string;
    name: string;
    role: string;
    roleLabel?: string;
    location: string;
    phone?: string;
    active?: boolean;
  }>;
  onCreateSystemUser?: (payload: {
    name: string;
    code: string;
    role: string;
    location: string;
    phone?: string;
    tempPassword: string;
  }) => Promise<void>;
  roleLabel?: string;
  tagline?: string;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  onRefresh?: () => void;
  onLogout?: () => void;
  showFinanceDepartment?: boolean;
  onGoDepartment?: (dept: "portal" | "inventory" | "hr" | "finance") => void;
  onOpenFinancePayroll?: () => void;
  onPayrollTotalChange?: (totalNetPayable: number) => void;
  initialSubTab?: "schedule" | "checklist" | "dossiers" | "kpi" | "payroll" | "culture";
}

const uid = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36);

const nowPersianDate = () =>
  new Date().toLocaleDateString("fa-IR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

const nowPersianDateTime = () =>
  new Date().toLocaleString("fa-IR", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

/* لیست ساعات برای انتخاب دستی «از ساعت ... تا ساعت ...» */
const MANUAL_HOUR_OPTIONS = [
  "۷",
  "۷:۳۰",
  "۸",
  "۸:۳۰",
  "۹",
  "۹:۳۰",
  "۱۰",
  "۱۱",
  "۱۲",
  "۱۳",
  "۱۴",
  "۱۵",
  "۱۵:۳۰",
  "۱۶",
  "۱۶:۳۰",
  "۱۷",
  "۱۸",
  "۱۹",
  "۲۰",
  "۲۱",
  "۲۲",
  "۲۳",
  "۲۴",
  "۱",
  "۲",
];

function parseShiftRange(raw?: string): {
  isOff: boolean;
  from: string;
  to: string;
} {
  const s = (raw || "").trim();
  if (!s || s.toLowerCase() === "off" || s === "مرخصی") {
    return { isOff: true, from: "۱۶", to: "۱" };
  }
  const parts = s.split(/[-–—]|تا/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return { isOff: false, from: parts[0], to: parts[1] };
  }
  return { isOff: false, from: s, to: "۲۴" };
}

/* ---------------- پالت‌های رنگی و آیکون‌های مدرن برای تگ وظایف روزانه ---------------- */
export const DUTY_COLOR_THEMES: Array<{
  id: string;
  label: string;
  color: string;
  bgColor: string;
  borderColor: string;
}> = [
  {
    id: "emerald",
    label: "سبز زمردی (انبار)",
    color: "#047857",
    bgColor: "#D1FAE5",
    borderColor: "#6EE7B7",
  },
  {
    id: "blue",
    label: "آبی اقیانوسی (نظافت/طی)",
    color: "#1D4ED8",
    bgColor: "#DBEAFE",
    borderColor: "#93C5FD",
  },
  {
    id: "sky",
    label: "آبی روشن (سرویس)",
    color: "#0369A1",
    bgColor: "#E0F2FE",
    borderColor: "#7DD3FC",
  },
  {
    id: "violet",
    label: "بنفش (ویترین و محوطه)",
    color: "#6D28D9",
    bgColor: "#EDE9FE",
    borderColor: "#C4B5FD",
  },
  {
    id: "amber",
    label: "کهربایی (آسانسور/تجهیزات)",
    color: "#B45309",
    bgColor: "#FEF3C7",
    borderColor: "#FCD34D",
  },
  {
    id: "rose",
    label: "یاقوتی (ضایعات/حیاتی)",
    color: "#BE123C",
    bgColor: "#FFE4E6",
    borderColor: "#FDA4AF",
  },
];

export const DUTY_ICON_OPTIONS: Array<{
  key: DutyIconKey;
  label: string;
}> = [
  { key: "inventory", label: "انبار و چیدمان" },
  { key: "mop", label: "طی و نظافت کف" },
  { key: "bath", label: "سرویس بهداشتی" },
  { key: "vitrine", label: "ویترین و محوطه" },
  { key: "waste", label: "ثبت ضایعات" },
  { key: "elevator", label: "آسانسور و طبقات" },
  { key: "coffee", label: "بار و اسپرسو" },
  { key: "shield", label: "کنترل کیفی و ایمنی" },
  { key: "sparkles", label: "نظافت ویژه" },
];

function renderDutyIcon(iconKey?: DutyIconKey, size = 12) {
  switch (iconKey) {
    case "inventory":
      return <Package size={size} className="shrink-0" />;
    case "mop":
    case "bath":
      return <Droplets size={size} className="shrink-0" />;
    case "vitrine":
      return <Store size={size} className="shrink-0" />;
    case "waste":
      return <Trash2 size={size} className="shrink-0" />;
    case "elevator":
      return <ArrowUpDown size={size} className="shrink-0" />;
    case "coffee":
      return <Coffee size={size} className="shrink-0" />;
    case "shield":
      return <ShieldCheck size={size} className="shrink-0" />;
    default:
      return <Sparkles size={size} className="shrink-0" />;
  }
}

/* ---------------- تگ حرفه‌ای و رنگی وظیفه روزانه ---------------- */
function DutyBadge({
  duty,
  size = "sm",
  showFullLabel = false,
  fullWidth = false,
}: {
  duty: HrDutySymbol;
  size?: "xs" | "sm" | "md";
  showFullLabel?: boolean;
  fullWidth?: boolean;
}) {
  const text = showFullLabel ? duty.label : duty.shortLabel || duty.label;
  const sizeClasses =
    size === "xs"
      ? "px-2 py-1 text-[10px] sm:text-[11px] gap-1.5 rounded-lg"
      : size === "md"
      ? "px-2.5 py-1 text-xs gap-1.5 rounded-xl"
      : "px-2 py-0.5 text-[11px] gap-1 rounded-lg";

  return (
    <span
      style={{
        color: duty.color || "#047857",
        backgroundColor: duty.bgColor || "#D1FAE5",
        borderColor: duty.borderColor || "#6EE7B7",
      }}
      className={`${
        fullWidth ? "flex w-full sm:w-auto justify-start" : "inline-flex"
      } items-center font-bold border shadow-2xs leading-tight ${sizeClasses}`}
    >
      {renderDutyIcon(
        duty.iconKey,
        size === "xs" ? 12 : size === "md" ? 13 : 11
      )}
      <span className="truncate">{text}</span>
    </span>
  );
}

/* ---------------- پاپ‌آپ راهنمای گوشه سمت چپ ---------------- */
function SectionHelpPopover({
  title,
  tips,
}: {
  title: string;
  tips: string[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={`راهنمای ${title}`}
        title="راهنمای این بخش"
        className={`w-8 h-8 rounded-xl border flex items-center justify-center transition shadow-2xs ${
          open
            ? "bg-[#002D1E] text-white border-[#002D1E]"
            : "bg-[#F7FBF4] text-[#002D1E] border-[#DCE6D3] hover:bg-white"
        }`}
      >
        <HelpCircle size={15} />
      </button>
      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute left-0 top-10 z-40 w-64 sm:w-72 bg-white border border-[#DCE6D3] rounded-2xl shadow-xl p-3 text-right"
        >
          <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-[#DCE6D3]">
            <span className="text-xs font-bold text-[#002D1E] flex items-center gap-1">
              <HelpCircle size={13} className="text-[#3F7D4C]" />
              {title}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="w-6 h-6 rounded-lg border border-[#DCE6D3] flex items-center justify-center text-gray-500 hover:bg-gray-50"
            >
              <X size={12} />
            </button>
          </div>
          <ul className="space-y-1.5 text-[11px] text-[#445140] leading-5">
            {tips.map((t, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#3F7D4C] mt-1.5 shrink-0" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ---------------- مودال پایه ---------------- */
function HrModal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className="fixed inset-0 bg-black/50 backdrop-blur-[1px] z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`bg-white w-full ${
          wide ? "sm:max-w-2xl" : "sm:max-w-md"
        } rounded-t-2xl sm:rounded-2xl p-4 max-h-[90vh] overflow-y-auto shadow-2xl border border-[#DCE6D3]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-[#DCE6D3]">
          <h3 className="font-bold text-sm text-[#002D1E]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="w-8 h-8 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] hover:bg-white flex items-center justify-center text-[#002D1E] shadow-2xs"
          >
            <X size={15} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function HrDepartment({
  hrData,
  onSaveHrData,
  identity,
  activeLocation,
  brandName,
  logoUrl,
  systemUsers = [],
  onCreateSystemUser,
  roleLabel = "",
  tagline = "",
  darkMode = false,
  onToggleDarkMode,
  onRefresh,
  onLogout,
  showFinanceDepartment = true,
  onGoDepartment,
  onOpenFinancePayroll,
  onPayrollTotalChange,
  initialSubTab = "schedule",
}: HrDepartmentProps) {
  const canManage =
    identity.role === "ceo" || identity.role === "branch_manager";

  const canAccessPayroll = useMemo(
    () => getFinancePermissions(identity.role, identity.financeAccess).canAccessPayroll,
    [identity.role, identity.financeAccess]
  );

  const [subTab, setSubTab] = useState<
    "schedule" | "checklist" | "dossiers" | "kpi" | "payroll" | "culture"
  >(initialSubTab === "payroll" && !canAccessPayroll ? "schedule" : initialSubTab);

  useEffect(() => {
    if (subTab === "payroll" && !canAccessPayroll) {
      setSubTab("schedule");
    }
  }, [subTab, canAccessPayroll]);

  const [flashMsg, setFlashMsg] = useState("");
  const showFlash = (msg: string) => {
    setFlashMsg(msg);
    setTimeout(() => setFlashMsg(""), 4000);
  };

  // ۱. وضعیت باز/بسته بودن تابلوی زنده بالای صفحه و راهنمای تگ‌های وظایف روزانه
  const [liveBoardOpen, setLiveBoardOpen] = useState(false);
  const [dutyLegendOpen, setDutyLegendOpen] = useState(true);

  // روز انتخاب‌شده برای تابلوی زنده و نمای روزانه
  const [selectedTodayKey, setSelectedTodayKey] = useState<DayOfWeekKey>(() =>
    getCurrentPersianDayKey()
  );

  // حالت نمایش جدول شیفت (نمای روزانه موبایل، نمای هفتگی کارت، یا نمای ماتریس کل هفته)
  const [scheduleViewMode, setScheduleViewMode] = useState<
    "daily_cards" | "weekly_cards" | "matrix"
  >("daily_cards");

  // فیلتر سریع در نمای روزانه
  const [dailyFilter, setDailyFilter] = useState<
    "all" | "on_shift" | "with_duty" | "off"
  >("all");

  // وضعیت باز بودن آکاردئون کارت‌های نمای روزانه، کارت‌های هفتگی پرسنل، و کارت‌های پرونده پرسنل
  const [expandedDailyIds, setExpandedDailyIds] = useState<Set<string>>(
    () => new Set()
  );
  const [expandedWeeklyIds, setExpandedWeeklyIds] = useState<Set<string>>(
    () => new Set([hrData.employees?.[0]?.id || ""])
  );
  const [expandedDossierIds, setExpandedDossierIds] = useState<Set<string>>(
    () => new Set()
  );
  const [expandedKpiIds, setExpandedKpiIds] = useState<Set<string>>(
    () => new Set()
  );
  const [dossierFormOpen, setDossierFormOpen] = useState(true);
  const [checklistHistoryOpen, setChecklistHistoryOpen] = useState(false);
  const [kpiStarsOpen, setKpiStarsOpen] = useState(true);
  const [kpiReviewOpen, setKpiReviewOpen] = useState(false);

  const toggleSetItem = (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    id: string
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // مودال ویرایش یک سلول شیفت (با انتخاب دستی «از ساعت ... تا ساعت ...»)
  const [editingCell, setEditingCell] = useState<{
    employeeId: string;
    employeeName: string;
    dayKey: DayOfWeekKey;
    dayLabel: string;
    isOff: boolean;
    fromHour: string;
    toHour: string;
    duties: string[];
    note: string;
  } | null>(null);

  // مودال مدیریت پرسنل و کاربران
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [personnelListModalOpen, setPersonnelListModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<HrEmployee | null>(
    null
  );
  const [empForm, setEmpForm] = useState({
    name: "",
    roleTitle: "کارمند فروش و بار",
    personnelCode: "",
    phone: "",
    joinedAt: "۱۴۰۴/۰۹",
    isOffDefault: false,
    fromHourDefault: "۱۶",
    toHourDefault: "۱",
    alsoCreateSystemUser: false,
    systemRole: "staff",
    tempPassword: "",
  });

  // مودال مدیریت تگ‌های وظایف روزانه و عنوان جدول
  const [symbolsModalOpen, setSymbolsModalOpen] = useState(false);
  const [titleDraft, setTitleDraft] = useState(hrData.scheduleTitle || "");
  const [symbolsDraft, setSymbolsDraft] = useState<HrDutySymbol[]>(
    hrData.dutySymbols || []
  );
  const [newSymbol, setNewSymbol] = useState<{
    label: string;
    shortLabel: string;
    iconKey: DutyIconKey;
    themeId: string;
  }>({
    label: "",
    shortLabel: "",
    iconKey: "sparkles",
    themeId: "emerald",
  });

  // وضعیت چک‌لیست شب جاری + وضعیت باز/بسته بودن آکاردئون هر طبقه
  const [activeResponsibleId, setActiveResponsibleId] = useState<string>(
    () =>
      hrData.employees?.find((e) => e.name.includes("کریمی"))?.id ||
      hrData.employees?.[0]?.id ||
      ""
  );
  const [sectionAssignees, setSectionAssignees] = useState<
    Record<string, string>
  >({});
  const [checkedItems, setCheckedItems] = useState<Set<string>>(new Set());
  const [expandedChecklistSecs, setExpandedChecklistSecs] = useState<
    Set<string>
  >(() => new Set([hrData.checklistSections?.[0]?.id || ""]));
  const [checklistNote, setChecklistNote] = useState("");
  const [onlyUnchecked, setOnlyUnchecked] = useState(false);
  const [editChecklistModal, setEditChecklistModal] = useState(false);
  const [checklistDraft, setChecklistDraft] = useState<HrChecklistSection[]>(
    hrData.checklistSections || []
  );
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [newItemTexts, setNewItemTexts] = useState<Record<string, string>>({});
  const [newItemCritical, setNewItemCritical] = useState<
    Record<string, boolean>
  >({});

  // لیست‌های فعال علت‌های تشویق / تذکر / اخطار (قابل ویرایش و افزودن توسط کارفرما)
  const activeRewardCats: HrReasonCategory[] =
    Array.isArray(hrData.rewardCategories) && hrData.rewardCategories.length
      ? hrData.rewardCategories
      : REWARD_CATEGORIES;
  const activeNoticeCats: HrReasonCategory[] =
    Array.isArray(hrData.noticeCategories) && hrData.noticeCategories.length
      ? hrData.noticeCategories
      : NOTICE_CATEGORIES;
  const activeWarningCats: HrReasonCategory[] =
    Array.isArray(hrData.warningCategories) && hrData.warningCategories.length
      ? hrData.warningCategories
      : WARNING_CATEGORIES;

  // فرم ثبت تشویق / تذکر / اخطار
  const [logForm, setLogForm] = useState<{
    employeeId: string;
    kind: HrLogKind;
    category: string;
    points: number;
    note: string;
  }>({
    employeeId: hrData.employees?.[0]?.id || "",
    kind: "reward",
    category: activeRewardCats[0]?.label || REWARD_CATEGORIES[0].label,
    points: Math.abs(activeRewardCats[0]?.points || REWARD_CATEGORIES[0].points),
    note: "",
  });

  // مودال ویرایش و افزودن علت‌های تشویق، تذکر و اخطار
  const [reasonsModalOpen, setReasonsModalOpen] = useState(false);
  const [reasonsModalTab, setReasonsModalTab] = useState<HrLogKind>("reward");
  const [reasonsDraft, setReasonsDraft] = useState<{
    reward: HrReasonCategory[];
    notice: HrReasonCategory[];
    warning: HrReasonCategory[];
  }>({
    reward: activeRewardCats,
    notice: activeNoticeCats,
    warning: activeWarningCats,
  });
  const [newReasonLabel, setNewReasonLabel] = useState("");
  const [newReasonPoints, setNewReasonPoints] = useState<number>(5);

  // مودال مشاهده پروندهٔ تکی یک پرسنل
  const [selectedDossierEmpId, setSelectedDossierEmpId] = useState<
    string | null
  >(null);

  // مودال ویرایش فرهنگ سازمانی
  const [editingCultureSec, setEditingCultureSec] =
    useState<HrCultureSection | null>(null);
  const [cultureItemsText, setCultureItemsText] = useState("");

  // محاسبهٔ لیست KPI همهٔ پرسنل
  const kpiList = useMemo(() => computeEmployeeKpiList(hrData), [hrData]);

  // نقشهٔ تگ‌های وظایف
  const dutySymbolsMap = useMemo(() => {
    const m = new Map<string, HrDutySymbol>();
    (hrData.dutySymbols || []).forEach((s) => m.set(s.id, s));
    return m;
  }, [hrData.dutySymbols]);

  const activeEmployees = useMemo(
    () => (hrData.employees || []).filter((e) => e.active !== false),
    [hrData.employees]
  );

  // پرسنل حاضر در روز انتخاب‌شده و وظایف ویژهٔ امروز
  const todayInfo = useMemo(() => {
    const dayObj =
      DAYS_OF_WEEK.find((d) => d.key === selectedTodayKey) || DAYS_OF_WEEK[0];
    const onShift: Array<{
      emp: HrEmployee;
      shift: string;
      duties: HrDutySymbol[];
      isOff: boolean;
      note?: string;
    }> = [];
    const offList: HrEmployee[] = [];
    const allList: Array<{
      emp: HrEmployee;
      shift: string;
      duties: HrDutySymbol[];
      isOff: boolean;
      note?: string;
    }> = [];

    for (const emp of activeEmployees) {
      const cell = hrData.schedule?.[emp.id]?.[selectedTodayKey];
      const shift = (cell?.shift || "off").trim();
      const isOff =
        !shift || shift.toLowerCase() === "off" || shift === "مرخصی";
      const duties = (cell?.duties || [])
        .map((id) => dutySymbolsMap.get(id))
        .filter(Boolean) as HrDutySymbol[];

      const item = {
        emp,
        shift: isOff ? "مرخصی" : shift,
        duties,
        isOff,
        note: cell?.note,
      };
      allList.push(item);
      if (isOff) {
        offList.push(emp);
      } else {
        onShift.push(item);
      }
    }
    return { dayLabel: dayObj.label, onShift, offList, allList };
  }, [activeEmployees, hrData.schedule, selectedTodayKey, dutySymbolsMap]);

  // فیلتر پرسنل در نمای روزانه
  const filteredDailyList = useMemo(() => {
    if (dailyFilter === "on_shift") return todayInfo.onShift;
    if (dailyFilter === "with_duty")
      return todayInfo.allList.filter((x) => x.duties.length > 0);
    if (dailyFilter === "off") return todayInfo.allList.filter((x) => x.isOff);
    return todayInfo.allList;
  }, [todayInfo, dailyFilter]);

  // آمار کل آیتم‌های چک‌لیست شب
  const checklistStats = useMemo(() => {
    let total = 0;
    let checked = 0;
    let criticalTotal = 0;
    let criticalChecked = 0;
    for (const sec of hrData.checklistSections || []) {
      for (const it of sec.items || []) {
        total += 1;
        const isDone = checkedItems.has(it.id);
        if (isDone) checked += 1;
        if (it.critical) {
          criticalTotal += 1;
          if (isDone) criticalChecked += 1;
        }
      }
    }
    const percent = total > 0 ? Math.round((checked / total) * 100) : 0;
    return {
      total,
      checked,
      percent,
      criticalTotal,
      criticalChecked,
      missingCritical: criticalTotal - criticalChecked,
    };
  }, [hrData.checklistSections, checkedItems]);

  // مرتب‌سازی خودکار طبقات چک‌لیست: طبقات ناقص بالا، طبقات ۱۰۰٪ تکمیل‌شده پایین
  const sortedChecklistSections = useMemo(() => {
    const list = [...(hrData.checklistSections || [])];
    return list.sort((a, b) => {
      const aItems = a.items || [];
      const bItems = b.items || [];
      const aDone =
        aItems.length > 0 && aItems.every((i) => checkedItems.has(i.id));
      const bDone =
        bItems.length > 0 && bItems.every((i) => checkedItems.has(i.id));
      if (aDone === bDone) return 0;
      return aDone ? 1 : -1;
    });
  }, [hrData.checklistSections, checkedItems]);

  /* ---------------- ۱. ذخیره سلول شیفت با ساعت دستی (از ... تا ...) ---------------- */
  const handleOpenCellEditor = (emp: HrEmployee, dayKey: DayOfWeekKey) => {
    if (!canManage) return;
    const dayObj = DAYS_OF_WEEK.find((d) => d.key === dayKey);
    const cell = hrData.schedule?.[emp.id]?.[dayKey] || {
      shift: "off",
      duties: [],
    };
    const parsed = parseShiftRange(cell.shift);
    setEditingCell({
      employeeId: emp.id,
      employeeName: emp.name,
      dayKey,
      dayLabel: dayObj?.label || "",
      isOff: parsed.isOff,
      fromHour: parsed.from,
      toHour: parsed.to,
      duties: Array.isArray(cell.duties) ? [...cell.duties] : [],
      note: cell.note || "",
    });
  };

  const handleSaveCell = () => {
    if (!editingCell || !canManage) return;
    const formattedShift = editingCell.isOff
      ? "off"
      : `${editingCell.fromHour.trim() || "۸"}-${
          editingCell.toHour.trim() || "۱۶"
        }`;
    const prevEmpSched =
      hrData.schedule?.[editingCell.employeeId] ||
      ({} as Record<DayOfWeekKey, any>);
    const nextSchedule = {
      ...(hrData.schedule || {}),
      [editingCell.employeeId]: {
        ...prevEmpSched,
        [editingCell.dayKey]: {
          shift: formattedShift,
          duties: editingCell.duties,
          note: editingCell.note.trim() || undefined,
        },
      },
    };
    onSaveHrData(
      {
        ...hrData,
        schedule: nextSchedule,
      },
      `ویرایش شیفت ${editingCell.employeeName} (${editingCell.dayLabel})`
    );
    setEditingCell(null);
    showFlash(
      `شیفت و وظیفهٔ «${editingCell.employeeName}» در روز ${editingCell.dayLabel} ذخیره شد.`
    );
  };

  /* ---------------- ۲. افزودن، ویرایش و همگام‌سازی پرسنل و کاربران ---------------- */
  const openAddEmployeeModal = () => {
    setEditingEmployee(null);
    setEmpForm({
      name: "",
      roleTitle: "کارمند فروش و بار",
      personnelCode: String(210 + (hrData.employees?.length || 0) + 1),
      phone: "",
      joinedAt: "۱۴۰۴/۰۹",
      isOffDefault: false,
      fromHourDefault: "۱۶",
      toHourDefault: "۱",
      alsoCreateSystemUser: false,
      systemRole: "staff",
      tempPassword: "",
    });
    setEmpModalOpen(true);
  };

  const openEditEmployeeModal = (emp: HrEmployee) => {
    setEditingEmployee(emp);
    setEmpForm({
      name: emp.name,
      roleTitle: emp.roleTitle || "کارمند شعبه",
      personnelCode: emp.personnelCode || "",
      phone: emp.phone || "",
      joinedAt: emp.joinedAt || "۱۴۰۴",
      isOffDefault: false,
      fromHourDefault: "۱۶",
      toHourDefault: "۱",
      alsoCreateSystemUser: false,
      systemRole: "staff",
      tempPassword: "",
    });
    setEmpModalOpen(true);
  };

  const handleSaveEmployee = async () => {
    if (!canManage || !empForm.name.trim()) return;
    if (editingEmployee) {
      const nextEmployees = (hrData.employees || []).map((e) =>
        e.id === editingEmployee.id
          ? {
              ...e,
              name: empForm.name.trim(),
              roleTitle: empForm.roleTitle.trim() || "پرسنل شعبه",
              personnelCode: empForm.personnelCode.trim(),
              phone: empForm.phone.trim(),
              joinedAt: empForm.joinedAt.trim(),
            }
          : e
      );
      onSaveHrData(
        { ...hrData, employees: nextEmployees },
        `ویرایش مشخصات پرسنل: ${empForm.name.trim()}`
      );
      setEditingEmployee(null);
      setEmpModalOpen(false);
      showFlash(`مشخصات «${empForm.name.trim()}» به‌روزرسانی شد.`);
    } else {
      const newEmp: HrEmployee = {
        id: "emp-" + uid(),
        name: empForm.name.trim(),
        roleTitle: empForm.roleTitle.trim() || "پرسنل شعبه",
        location: activeLocation || "branch1",
        personnelCode: empForm.personnelCode.trim(),
        phone: empForm.phone.trim(),
        joinedAt: empForm.joinedAt.trim() || "۱۴۰۴",
        active: true,
      };
      const defaultShiftStr = empForm.isOffDefault
        ? "off"
        : `${empForm.fromHourDefault.trim() || "۱۶"}-${
            empForm.toHourDefault.trim() || "۱"
          }`;
      const defaultEmpSchedule: any = {};
      DAYS_OF_WEEK.forEach((d) => {
        defaultEmpSchedule[d.key] = {
          shift: defaultShiftStr,
          duties: [],
        };
      });
      onSaveHrData(
        {
          ...hrData,
          employees: [...(hrData.employees || []), newEmp],
          schedule: {
            ...(hrData.schedule || {}),
            [newEmp.id]: defaultEmpSchedule,
          },
        },
        `تعریف پرسنل جدید: ${newEmp.name}`
      );

      if (
        empForm.alsoCreateSystemUser &&
        onCreateSystemUser &&
        empForm.personnelCode.trim() &&
        empForm.tempPassword.trim().length >= 6
      ) {
        try {
          await onCreateSystemUser({
            name: newEmp.name,
            code: empForm.personnelCode.trim(),
            role: empForm.systemRole || "staff",
            location: activeLocation || "branch1",
            phone: empForm.phone.trim(),
            tempPassword: empForm.tempPassword.trim(),
          });
          showFlash(
            `پرسنل «${newEmp.name}» و حساب کاربری ورود با کد ${empForm.personnelCode.trim()} ساخته شد.`
          );
        } catch {
          showFlash(`پروندهٔ پرسنل «${newEmp.name}» ساخته شد.`);
        }
      } else {
        showFlash(`پرسنل جدید «${newEmp.name}» اضافه شد.`);
      }
      setEmpModalOpen(false);
    }
  };

  const toggleEmployeeActive = (emp: HrEmployee) => {
    if (!canManage) return;
    const nextEmployees = (hrData.employees || []).map((e) =>
      e.id === emp.id ? { ...e, active: e.active === false ? true : false } : e
    );
    onSaveHrData(
      { ...hrData, employees: nextEmployees },
      `تغییر وضعیت فعال بودن پرسنل: ${emp.name}`
    );
    showFlash(`وضعیت «${emp.name}» تغییر یافت.`);
  };

  const handleDeleteEmployee = (empId: string) => {
    if (!canManage) return;
    const target = (hrData.employees || []).find((e) => e.id === empId);
    const nextEmployees = (hrData.employees || []).filter(
      (e) => e.id !== empId
    );
    onSaveHrData(
      { ...hrData, employees: nextEmployees },
      `حذف پرسنل: ${target?.name || empId}`
    );
    showFlash("پرسنل از لیست حذف شد.");
  };

  const handleSyncFromSystemUsers = () => {
    if (!canManage || !systemUsers.length) return;
    const existingNames = new Set(
      (hrData.employees || []).map((e) => e.name.trim())
    );
    const existingCodes = new Set(
      (hrData.employees || [])
        .map((e) => (e.personnelCode || "").trim())
        .filter(Boolean)
    );

    const added: HrEmployee[] = [];
    const nextSched = { ...(hrData.schedule || {}) };

    for (const u of systemUsers) {
      if (u.active === false) continue;
      const cleanName = u.name.replace(/\(.*\)/, "").trim() || u.name.trim();
      if (existingNames.has(cleanName) || existingCodes.has(u.code)) continue;
      const empId = "emp-sync-" + u.id;
      const emp: HrEmployee = {
        id: empId,
        name: cleanName,
        roleTitle: u.roleLabel || "پرسنل شعبه",
        location: u.location === "all" ? "branch1" : u.location || "branch1",
        personnelCode: u.code,
        phone: u.phone || "",
        joinedAt: "۱۴۰۴",
        active: true,
      };
      added.push(emp);
      const defDays: any = {};
      DAYS_OF_WEEK.forEach((d) => {
        defDays[d.key] = { shift: "۸-۱۶", duties: [] };
      });
      nextSched[empId] = defDays;
    }

    if (!added.length) {
      showFlash("تمامی کاربران فعال سامانه از قبل در لیست پرسنل حضور دارند.");
      return;
    }

    onSaveHrData(
      {
        ...hrData,
        employees: [...(hrData.employees || []), ...added],
        schedule: nextSched,
      },
      `همگام‌سازی ${added.length} کاربر سامانه با پرسنل منابع انسانی`
    );
    showFlash(`${added.length} کاربر سامانه به لیست پرسنل اضافه شدند.`);
  };

  /* ---------------- ۳. مدیریت تگ‌های وظایف روزانه ---------------- */
  const handleOpenSymbolsModal = () => {
    setTitleDraft(hrData.scheduleTitle || "");
    setSymbolsDraft([...(hrData.dutySymbols || [])]);
    setSymbolsModalOpen(true);
  };

  const handleAddDutySymbol = () => {
    if (!newSymbol.label.trim()) return;
    const theme =
      DUTY_COLOR_THEMES.find((t) => t.id === newSymbol.themeId) ||
      DUTY_COLOR_THEMES[0];
    const shortText =
      newSymbol.shortLabel.trim() || newSymbol.label.trim().slice(0, 14);
    const item: HrDutySymbol = {
      id: "duty-" + uid(),
      symbol: shortText,
      iconKey: newSymbol.iconKey,
      label: newSymbol.label.trim(),
      shortLabel: shortText,
      color: theme.color,
      bgColor: theme.bgColor,
      borderColor: theme.borderColor,
    };
    setSymbolsDraft([...symbolsDraft, item]);
    setNewSymbol({
      label: "",
      shortLabel: "",
      iconKey: "sparkles",
      themeId: "emerald",
    });
  };

  const handleSaveSymbolsAndTitle = () => {
    if (!canManage) return;
    onSaveHrData(
      {
        ...hrData,
        scheduleTitle: titleDraft.trim() || hrData.scheduleTitle,
        dutySymbols: symbolsDraft,
      },
      "به‌روزرسانی عنوان برنامه و تگ‌های وظایف روزانه"
    );
    setSymbolsModalOpen(false);
    showFlash("تنظیمات تگ‌های وظایف روزانه ذخیره شد.");
  };

  /* ---------------- ۴. عملیات چک‌لیست پایان شیفت شب (با آکاردئون و انتقال خودکار تیک‌خورده‌ها به پایین) ---------------- */
  const toggleChecklistItem = (sec: HrChecklistSection, itemId: string) => {
    setCheckedItems((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);

      // اگر تمام آیتم‌های این طبقه تیک خورد، آکاردئون طبقه جمع شود و طبقهٔ ناقص بعدی باز شود
      const allSecIds = (sec.items || []).map((i) => i.id);
      if (allSecIds.length > 0 && allSecIds.every((id) => next.has(id))) {
        setExpandedChecklistSecs((prevExp) => {
          const nextExp = new Set(prevExp);
          nextExp.delete(sec.id);
          const nextIncomplete = (hrData.checklistSections || []).find(
            (s) =>
              s.id !== sec.id &&
              (s.items || []).some((it) => !next.has(it.id))
          );
          if (nextIncomplete) nextExp.add(nextIncomplete.id);
          return nextExp;
        });
      }
      return next;
    });
  };

  const toggleEntireSection = (sec: HrChecklistSection) => {
    const allIds = (sec.items || []).map((i) => i.id);
    const allChecked = allIds.every((id) => checkedItems.has(id));
    setCheckedItems((prev) => {
      const next = new Set(prev);
      if (allChecked) {
        allIds.forEach((id) => next.delete(id));
        setExpandedChecklistSecs((prevExp) => new Set(prevExp).add(sec.id));
      } else {
        allIds.forEach((id) => next.add(id));
        setExpandedChecklistSecs((prevExp) => {
          const nextExp = new Set(prevExp);
          nextExp.delete(sec.id);
          return nextExp;
        });
      }
      return next;
    });
  };

  const handleSubmitChecklist = () => {
    if (checklistStats.checked === 0) return;
    const respEmp = (hrData.employees || []).find(
      (e) => e.id === activeResponsibleId
    );
    const submission: HrChecklistSubmission = {
      id: "chk-" + uid(),
      dateLabel: nowPersianDateTime(),
      createdAtMs: Date.now(),
      location: activeLocation,
      submittedBy: identity.name,
      responsibleEmployeeId: respEmp?.id || activeResponsibleId,
      responsibleEmployeeName: respEmp?.name || identity.name,
      sectionAssignees: { ...sectionAssignees },
      checkedItemIds: Array.from(checkedItems),
      totalItems: checklistStats.total,
      completionPercent: checklistStats.percent,
      missingCriticalCount: checklistStats.missingCritical,
      note: checklistNote.trim() || undefined,
      supervisorStatus: "pending",
    };

    const nextSubmissions = [
      submission,
      ...(hrData.checklistSubmissions || []),
    ].slice(0, 60);
    onSaveHrData(
      {
        ...hrData,
        checklistSubmissions: nextSubmissions,
      },
      `ثبت چک‌لیست پایان شیفت شب (${submission.completionPercent}%) توسط ${submission.responsibleEmployeeName}`
    );
    setCheckedItems(new Set());
    setChecklistNote("");
    showFlash(
      `چک‌لیست شب با موفقیت به نام «${submission.responsibleEmployeeName}» (${submission.completionPercent}%) ثبت شد.`
    );
  };

  const handleVerifySubmission = (
    sub: HrChecklistSubmission,
    status: "approved" | "issue_logged"
  ) => {
    if (!canManage) return;
    const nextSubmissions = (hrData.checklistSubmissions || []).map((s) =>
      s.id === sub.id
        ? {
            ...s,
            supervisorStatus: status,
            supervisorBy: identity.name,
          }
        : s
    );

    const autoLog: HrBehaviorLog =
      status === "approved"
        ? {
            id: "log-" + uid(),
            employeeId: sub.responsibleEmployeeId,
            employeeName: sub.responsibleEmployeeName,
            kind: "reward",
            category: "اجرای بی‌نقص چک‌لیست شب و نظافت ایستگاه",
            points: 5,
            note: `تأیید چک‌لیست شب (${sub.dateLabel}) با پیشرفت ${sub.completionPercent}% توسط ${identity.name}`,
            dateLabel: nowPersianDate(),
            createdAtMs: Date.now(),
            recordedBy: identity.name,
            location: sub.location,
          }
        : {
            id: "log-" + uid(),
            employeeId: sub.responsibleEmployeeId,
            employeeName: sub.responsibleEmployeeName,
            kind: "notice",
            category: "ناقص گذاشتن چک‌لیست بستن فروشگاه",
            points: -4,
            note: `ثبت نقص در چک‌لیست شب (${sub.dateLabel}) توسط ${identity.name}`,
            dateLabel: nowPersianDate(),
            createdAtMs: Date.now(),
            recordedBy: identity.name,
            location: sub.location,
          };

    onSaveHrData(
      {
        ...hrData,
        checklistSubmissions: nextSubmissions,
        behaviorLogs: [autoLog, ...(hrData.behaviorLogs || [])],
      },
      status === "approved"
        ? `تأیید چک‌لیست شب و ثبت تشویق برای ${sub.responsibleEmployeeName}`
        : `ثبت نقص چک‌لیست شب برای ${sub.responsibleEmployeeName}`
    );
    showFlash(
      status === "approved"
        ? `چک‌لیست تأیید شد و +۵ امتیاز تشویقی در پروندهٔ «${sub.responsibleEmployeeName}» ثبت گردید.`
        : `نقص چک‌لیست و تذکر (-۴ امتیاز) در پروندهٔ «${sub.responsibleEmployeeName}» ثبت شد.`
    );
  };

  const handleSaveCustomChecklist = () => {
    if (!canManage) return;
    onSaveHrData(
      {
        ...hrData,
        checklistSections: checklistDraft,
      },
      "ویرایش ساختار چک‌لیست پایان شیفت شب"
    );
    setEditChecklistModal(false);
    showFlash("ساختار جدید چک‌لیست شب ذخیره شد.");
  };

  /* ---------------- ۵. ثبت تشویق، تذکر و اخطار در پرونده ---------------- */
  const handleAddBehaviorLog = () => {
    if (!canManage || !logForm.employeeId) return;
    const emp = (hrData.employees || []).find(
      (e) => e.id === logForm.employeeId
    );
    if (!emp) return;

    const cleanPoints =
      logForm.kind === "reward"
        ? Math.abs(Number(logForm.points) || 5)
        : -Math.abs(Number(logForm.points) || 5);

    const newLog: HrBehaviorLog = {
      id: "log-" + uid(),
      employeeId: emp.id,
      employeeName: emp.name,
      kind: logForm.kind,
      category: logForm.category,
      points: cleanPoints,
      note: logForm.note.trim() || logForm.category,
      dateLabel: nowPersianDateTime(),
      createdAtMs: Date.now(),
      recordedBy: identity.name,
      location: activeLocation,
    };

    onSaveHrData(
      {
        ...hrData,
        behaviorLogs: [newLog, ...(hrData.behaviorLogs || [])],
      },
      `ثبت ${
        logForm.kind === "reward"
          ? "تشویق"
          : logForm.kind === "notice"
          ? "تذکر"
          : "اخطار"
      } برای ${emp.name}`
    );
    setLogForm({ ...logForm, note: "" });
    showFlash(
      `${
        logForm.kind === "reward"
          ? "تشویق عملکردی"
          : logForm.kind === "notice"
          ? "تذکر"
          : "اخطار انضباطی"
      } در پروندهٔ «${emp.name}» ثبت شد.`
    );
  };

  const handleDeleteBehaviorLog = (logId: string) => {
    if (!canManage) return;
    onSaveHrData(
      {
        ...hrData,
        behaviorLogs: (hrData.behaviorLogs || []).filter((l) => l.id !== logId),
      },
      "حذف رکورد از پرونده پرسنلی"
    );
  };

  const handleOpenReasonsModal = () => {
    if (!canManage) return;
    setReasonsDraft({
      reward: activeRewardCats.map((c) => ({ ...c, points: Math.abs(c.points) })),
      notice: activeNoticeCats.map((c) => ({ ...c, points: Math.abs(c.points) })),
      warning: activeWarningCats.map((c) => ({ ...c, points: Math.abs(c.points) })),
    });
    setReasonsModalTab(logForm.kind);
    setNewReasonLabel("");
    setNewReasonPoints(logForm.kind === "reward" ? 6 : logForm.kind === "notice" ? 3 : 12);
    setReasonsModalOpen(true);
  };

  const handleAddReasonToDraft = () => {
    const cleanLabel = newReasonLabel.trim();
    if (!cleanLabel) return;
    const pts = Math.max(1, Math.min(50, Math.abs(Number(newReasonPoints) || 5)));
    setReasonsDraft((prev) => ({
      ...prev,
      [reasonsModalTab]: [
        ...prev[reasonsModalTab],
        { label: cleanLabel, points: pts },
      ],
    }));
    setNewReasonLabel("");
  };

  const handleSaveReasonsModal = () => {
    if (!canManage) return;
    // اگر کاربر متنی در کادر علت جدید نوشته ولی دکمه + را نزده، آن را هم اضافه کن
    const draftCopy = {
      reward: [...reasonsDraft.reward],
      notice: [...reasonsDraft.notice],
      warning: [...reasonsDraft.warning],
    };
    if (newReasonLabel.trim()) {
      const pts = Math.max(1, Math.min(50, Math.abs(Number(newReasonPoints) || 5)));
      draftCopy[reasonsModalTab].push({
        label: newReasonLabel.trim(),
        points: pts,
      });
    }

    const nextReward = (draftCopy.reward.filter((c) => c.label.trim()).length
      ? draftCopy.reward.filter((c) => c.label.trim())
      : REWARD_CATEGORIES
    ).map((c) => ({ label: c.label.trim(), points: Math.abs(Number(c.points) || 5) }));

    const nextNotice = (draftCopy.notice.filter((c) => c.label.trim()).length
      ? draftCopy.notice.filter((c) => c.label.trim())
      : NOTICE_CATEGORIES
    ).map((c) => ({ label: c.label.trim(), points: -Math.abs(Number(c.points) || 3) }));

    const nextWarning = (draftCopy.warning.filter((c) => c.label.trim()).length
      ? draftCopy.warning.filter((c) => c.label.trim())
      : WARNING_CATEGORIES
    ).map((c) => ({ label: c.label.trim(), points: -Math.abs(Number(c.points) || 12) }));

    onSaveHrData(
      {
        ...hrData,
        rewardCategories: nextReward,
        noticeCategories: nextNotice,
        warningCategories: nextWarning,
      },
      "ویرایش فهرست علت‌های تشویق، تذکر و اخطار"
    );

    const activeList =
      logForm.kind === "reward"
        ? nextReward
        : logForm.kind === "notice"
        ? nextNotice
        : nextWarning;
    const matched =
      activeList.find((c) => c.label === logForm.category) ||
      activeList[activeList.length - 1] ||
      activeList[0];
    if (matched) {
      setLogForm((prev) => ({
        ...prev,
        category: matched.label,
        points: Math.abs(matched.points),
      }));
    }
    setNewReasonLabel("");
    setReasonsModalOpen(false);
    showFlash("فهرست علت‌های ارزیابی ذخیره و به‌روزرسانی شد.");
  };

  /* ---------------- ۶. خروجی اکسل (CSV) کارنامهٔ ارزیابی عملکرد KPI ---------------- */
  const handleExportKpiCsv = () => {
    const headers = [
      "رتبه",
      "نام پرسنل",
      "سمت",
      "روزهای شیفت هفتگی",
      "تعداد وظایف ویژه",
      "چک‌لیست‌های شب تکمیل‌شده",
      "تعداد تشویق",
      "تعداد تذکر",
      "تعداد اخطار",
      "امتیاز کل KPI (از ۱۰۰)",
      "وضعیت ارزیابی",
    ];
    const rows = kpiList.map((k, idx) => [
      idx + 1,
      k.employee.name,
      k.employee.roleTitle,
      k.activeShiftDays,
      k.assignedDutiesCount,
      k.checklistsCompleted,
      k.rewardsCount,
      k.noticesCount,
      k.warningsCount,
      k.totalScore,
      k.gradeLabel,
    ]);
    const csvContent =
      "\uFEFF" +
      [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `boteh-hr-kpi-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /* ---------------- ۷. ذخیرهٔ بخش‌های فرهنگ سازمانی ---------------- */
  const handleSaveCultureSection = () => {
    if (!canManage || !editingCultureSec) return;
    const lines = cultureItemsText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const updated: HrCultureSection = {
      ...editingCultureSec,
      bullets: lines,
    };
    const exists = (hrData.cultureSections || []).some(
      (s) => s.id === updated.id
    );
    const nextSections = exists
      ? (hrData.cultureSections || []).map((s) =>
          s.id === updated.id ? updated : s
        )
      : [...(hrData.cultureSections || []), updated];

    onSaveHrData(
      {
        ...hrData,
        cultureSections: nextSections,
      },
      `ویرایش منشور فرهنگ سازمانی: ${updated.title}`
    );
    setEditingCultureSec(null);
    showFlash("بخش فرهنگ سازمانی با موفقیت ذخیره شد.");
  };

  const handleDeleteCultureSection = (secId: string) => {
    if (!canManage) return;
    onSaveHrData(
      {
        ...hrData,
        cultureSections: (hrData.cultureSections || []).filter(
          (s) => s.id !== secId
        ),
      },
      "حذف فصل از فرهنگ سازمانی"
    );
  };

  const selectedDossierKpi: EmployeeKpiSummary | undefined = useMemo(
    () => kpiList.find((k) => k.employee.id === selectedDossierEmpId),
    [kpiList, selectedDossierEmpId]
  );

  const navItems = [
    {
      id: "schedule",
      label: "شیفت و وظایف",
      shortMobile: "شیفت‌ها",
      icon: Calendar,
      badge: `${activeEmployees.length}`,
    },
    {
      id: "checklist",
      label: "چک‌لیست شب",
      shortMobile: "چک‌لیست",
      icon: CheckSquare,
      badge: `${checklistStats.percent}%`,
    },
    {
      id: "dossiers",
      label: "پرونده و تشویق",
      shortMobile: "پرونده",
      icon: Users,
      badge: `${hrData.behaviorLogs?.length || 0}`,
    },
    {
      id: "kpi",
      label: "کارنامه KPI",
      shortMobile: "کارنامه",
      icon: Award,
      badge: "۱۰۰",
    },
    ...(canAccessPayroll
      ? [
          {
            id: "payroll",
            label: "حقوق و پاداش",
            shortMobile: "حقوق",
            icon: Banknote,
            badge: `${activeEmployees.length}`,
          },
        ]
      : []),
    {
      id: "culture",
      label: "فرهنگ سازمانی",
      shortMobile: "فرهنگ",
      icon: BookOpen,
      badge: `${hrData.cultureSections?.length || 0}`,
    },
  ];

  return (
    <div className="lg:flex lg:items-start lg:gap-5 pb-20 lg:pb-4">
      {/* سایدبار پیشخوان اختصاصی دسکتاپ (هم‌سبک دپارتمان انبار و مالی) */}
      <aside
        aria-label="منوی پیشخوان منابع انسانی دسکتاپ"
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
                {tagline ? `منابع انسانی · ${tagline}` : "منابع انسانی، KPI و حقوق"}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] px-3 py-2">
            <div className="text-xs font-bold text-[#002D1E] truncate">
              {identity.name}
            </div>
            <div className="text-[11px] text-[#6E7D66] truncate mt-0.5">
              {roleLabel || (identity.role === "ceo" ? "مدیرعامل" : "پرسنل")}
              {identity.role === "ceo" ? "" : ` · ${LOCATIONS[activeLocation] || ""}`}
            </div>
          </div>

          {canManage && (
            <button
              type="button"
              onClick={openAddEmployeeModal}
              className="w-full flex items-center justify-center gap-1.5 bg-[#002D1E] hover:opacity-95 text-white rounded-xl py-2.5 text-xs font-semibold transition"
            >
              <UserPlus size={14} />
              <span>تعریف پرسنل جدید</span>
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {navItems.map((t) => {
            const IconComp = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as any)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                  active
                    ? "bg-[#002D1E] text-white"
                    : "text-[#445140] hover:bg-[#F7FBF4] hover:text-[#002D1E]"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <IconComp size={16} className="shrink-0 opacity-90" />
                  <span className="truncate">{t.label}</span>
                </span>
                <span
                  className={`min-w-[20px] h-5 px-1.5 rounded-full inline-flex items-center justify-center text-[10px] font-bold tabular-nums shrink-0 ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-[#F7FBF4] text-[#445140] border border-[#DCE6D3]"
                  }`}
                >
                  {t.badge}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#DCE6D3] space-y-2.5 bg-[#F7FBF4]/60">
          <div className="grid grid-cols-3 gap-1.5 text-center">
            <div className="rounded-xl bg-white border border-[#DCE6D3] py-1.5 px-1">
              <div className="text-[10px] text-[#6E7D66]">حاضر امروز</div>
              <div className="text-xs font-bold text-[#3F7D4C] tabular-nums mt-0.5">
                {todayInfo.onShift.length}
              </div>
            </div>
            <div className="rounded-xl bg-white border border-[#DCE6D3] py-1.5 px-1">
              <div className="text-[10px] text-[#6E7D66]">مرخصی</div>
              <div className="text-xs font-bold text-[#002D1E] tabular-nums mt-0.5">
                {todayInfo.offList.length}
              </div>
            </div>
            <div className="rounded-xl bg-white border border-[#DCE6D3] py-1.5 px-1">
              <div className="text-[10px] text-[#6E7D66]">چک‌لیست</div>
              <div className="text-xs font-bold text-[#002D1E] tabular-nums mt-0.5">
                {checklistStats.percent}٪
              </div>
            </div>
          </div>

          {onGoDepartment && (
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => onGoDepartment("inventory")}
                className="flex items-center justify-center gap-1 rounded-xl bg-white border border-[#DCE6D3] hover:bg-[#EAF6F3] text-[#002D1E] py-2 px-1 text-[11px] font-semibold transition whitespace-nowrap"
              >
                <Package size={12} className="text-[#3F7D4C]" />
                <span>انبار</span>
              </button>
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
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                aria-label="به‌روزرسانی اطلاعات"
                className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl bg-white border border-[#DCE6D3] hover:bg-[#EAF6F3] text-[#002D1E] text-[11px] font-medium transition"
              >
                <RefreshCw size={13} />
                <span>بروزرسانی</span>
              </button>
            )}
            {onToggleDarkMode && (
              <button
                type="button"
                onClick={onToggleDarkMode}
                aria-label={darkMode ? "تغییر به حالت روز" : "تغییر به حالت شب"}
                className="p-2 rounded-xl bg-white border border-[#DCE6D3] hover:bg-[#EAF6F3] text-[#002D1E] transition"
              >
                {darkMode ? <Sun size={14} className="text-amber-400" /> : <Moon size={14} />}
              </button>
            )}
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                aria-label="خروج از حساب"
                className="p-2 rounded-xl bg-white border border-[#DCE6D3] hover:bg-red-50 text-red-600 transition"
              >
                <LogOut size={14} />
              </button>
            )}
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 space-y-3">
      {/* تابلوی زندهٔ شیفت و وظایف (فقط در تب شیفت‌ها و به‌صورت آکاردئون جمع‌شونده در بالا) */}
      {subTab === "schedule" && (
        <div className="bg-white border border-[#DCE6D3] rounded-2xl overflow-hidden shadow-2xs">
          <div
            onClick={() => setLiveBoardOpen((v) => !v)}
            className="p-3 sm:p-3.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-[#F7FBF4]/70 transition"
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#002D1E] text-white border border-[#002D1E] shadow-2xs flex items-center justify-center shrink-0">
                <Users size={15} />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-[#002D1E] leading-snug">
                  تابلوی زنده شیفت ({todayInfo.dayLabel}: {todayInfo.onShift.length}{" "}
                  حاضر · {todayInfo.offList.length} مرخصی)
                </div>
              </div>
            </div>

            <div
              className="flex items-center gap-1.5 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              {canManage && (
                <button
                  type="button"
                  onClick={openAddEmployeeModal}
                  aria-label="تعریف پرسنل جدید"
                  title="تعریف پرسنل جدید"
                  className="min-h-[32px] px-2.5 py-1 rounded-xl bg-[#002D1E] text-white text-[11px] font-bold flex items-center gap-1 shadow-2xs"
                >
                  <UserPlus size={13} className="shrink-0" />
                  <span>پرسنل جدید</span>
                </button>
              )}
              <SectionHelpPopover
                title="راهنمای تابلوی زنده شیفت"
                tips={[
                  "با زدن روی نوار تابلوی زنده، جزئیات روزهای هفته و مسئولین وظایف ویژه باز یا جمع می‌شود.",
                  "برای تعریف پرسنل جدید از دکمهٔ «پرسنل جدید» استفاده کنید.",
                ]}
              />
              <button
                type="button"
                onClick={() => setLiveBoardOpen((v) => !v)}
                aria-label="باز و بسته کردن تابلوی زنده"
                className="w-8 h-8 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] text-[#002D1E] flex items-center justify-center shadow-2xs"
              >
                {liveBoardOpen ? (
                  <ChevronUp size={15} />
                ) : (
                  <ChevronDown size={15} />
                )}
              </button>
            </div>
          </div>

          {liveBoardOpen && (
            <div className="px-3 pb-3 pt-2 border-t border-[#DCE6D3] bg-[#F7FBF4]/50 space-y-2.5">
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-1 bg-white p-1 rounded-xl border border-[#DCE6D3]">
                {DAYS_OF_WEEK.map((d, idx) => {
                  const active = selectedTodayKey === d.key;
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() => setSelectedTodayKey(d.key)}
                      className={`${
                        idx === 6 ? "col-span-2 sm:col-span-1" : ""
                      } py-1.5 px-1.5 rounded-lg text-[11px] sm:text-xs transition text-center whitespace-nowrap ${
                        active
                          ? "bg-[#002D1E] text-white font-bold shadow-2xs"
                          : "text-[#445140] hover:bg-[#F7FBF4] font-medium"
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>

              {todayInfo.onShift.some((x) => x.duties.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-[#445140] ml-1">
                    وظایف ویژه ({todayInfo.dayLabel}):
                  </span>
                  {todayInfo.onShift
                    .filter((x) => x.duties.length > 0)
                    .map((x) => (
                      <button
                        key={x.emp.id}
                        type="button"
                        onClick={() =>
                          canManage &&
                          handleOpenCellEditor(x.emp, selectedTodayKey)
                        }
                        className="inline-flex flex-wrap items-center gap-1.5 bg-white border border-[#DCE6D3] rounded-xl px-2.5 py-1 text-[11px] shadow-2xs"
                      >
                        <span className="font-bold text-[#002D1E]">
                          {x.emp.name}
                        </span>
                        <span className="text-[10px] text-[#445140] bg-[#F7FBF4] px-1.5 py-0.5 rounded-md border border-[#DCE6D3] tabular-nums">
                          {x.shift}
                        </span>
                        {x.duties.map((d) => (
                          <DutyBadge key={d.id} duty={d} size="xs" />
                        ))}
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* منوی تب تبلت (در دسکتاپ در سایدبار راست و در موبایل در نوار پایین است) */}
      <div className="hidden sm:grid lg:hidden sm:grid-cols-3 gap-1.5">
        {navItems.map((t) => {
          const IconComp = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as any)}
              className={`min-h-[42px] flex items-center justify-between gap-1 px-2.5 py-2 rounded-xl text-xs font-bold border shadow-2xs ${
                active
                  ? "bg-[#002D1E] text-white border-[#002D1E]"
                  : "bg-white text-[#002D1E] border-[#DCE6D3] hover:bg-[#F7FBF4]"
              }`}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <IconComp
                  size={14}
                  className={`shrink-0 ${
                    active ? "text-white" : "text-[#3F7D4C]"
                  }`}
                />
                <span className="whitespace-nowrap">{t.label}</span>
              </span>
              <span
                className={`text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-md shrink-0 ${
                  active
                    ? "bg-white/20 text-white"
                    : "bg-[#F7FBF4] text-[#445140] border border-[#DCE6D3]"
                }`}
              >
                {t.badge}
              </span>
            </button>
          );
        })}
      </div>

      {/* منوی نواری پایین مخصوص موبایل (Bottom Navigation Bar) */}
      <nav
        aria-label="منوی پایین منابع انسانی"
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#DCE6D3] px-1 py-1.5 shadow-[0_-4px_16px_rgba(0,0,0,0.06)]"
      >
        <div className="grid grid-cols-6 gap-0.5 max-w-md mx-auto">
          {navItems.map((t) => {
            const IconComp = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as any)}
                className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition ${
                  active
                    ? "bg-[#002D1E] text-white font-bold shadow-2xs"
                    : "text-[#445140] hover:bg-[#F7FBF4] font-medium"
                }`}
              >
                <IconComp size={16} className="shrink-0 mb-0.5" />
                <span className="text-[10px] whitespace-nowrap leading-tight">
                  {t.shortMobile}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {flashMsg && (
        <div className="bg-[#EAF6F3] border border-[#3F7D4C] text-[#002D1E] rounded-xl px-3.5 py-2.5 text-xs font-bold flex items-center justify-between shadow-2xs">
          <span>{flashMsg}</span>
          <button
            type="button"
            onClick={() => setFlashMsg("")}
            className="w-6 h-6 rounded-lg border border-[#3F7D4C]/30 flex items-center justify-center text-[#002D1E]"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* =====================================================================
          تب ۱: برنامه شیفت و وظایف پرسنل (با کانتینرهای آکاردئونی و دکمه‌های ویرایش آیکونی)
      ===================================================================== */}
      {subTab === "schedule" && (
        <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3 sm:p-4 space-y-3 shadow-2xs">
          {/* ۱. هدر تب شیفت (بهینه‌شده برای موبایل با تفکیک عنوان و دوره زمانی) */}
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#DCE6D3]">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={logoUrl}
                alt={brandName}
                className="boteh-logo-img w-9 h-9 rounded-xl object-contain border border-[#DCE6D3] bg-[#F7FBF4] p-1 shrink-0 shadow-2xs"
              />
              <div className="min-w-0">
                <h2 className="text-xs sm:text-sm font-extrabold text-[#002D1E] leading-snug">
                  {(
                    hrData.scheduleTitle ||
                    `جدول ساعت کار پرسنل ${brandName}`
                  ).split("—")[0]?.trim()}
                </h2>
                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                  {(hrData.scheduleTitle || "").includes("—") && (
                    <span className="text-[10px] font-bold text-[#3F7D4C] bg-[#F7FBF4] px-1.5 py-0.5 rounded-md border border-[#DCE6D3]">
                      {(hrData.scheduleTitle || "").split("—").slice(1).join("—").trim()}
                    </span>
                  )}
                  <span className="text-[10px] text-[#445140] font-medium">
                    {activeEmployees.length} پرسنل فعال
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {canManage && (
                <>
                  <button
                    type="button"
                    onClick={() => setPersonnelListModalOpen(true)}
                    aria-label="مدیریت لیست پرسنل"
                    title="مدیریت لیست پرسنل"
                    className="h-8 px-2 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] hover:bg-white text-[11px] font-bold text-[#002D1E] flex items-center gap-1 shadow-2xs"
                  >
                    <Users size={13} className="text-[#3F7D4C]" />
                    <span className="tabular-nums">{hrData.employees?.length || 0}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenSymbolsModal}
                    aria-label="ویرایش عنوان و تگ‌های وظایف"
                    title="ویرایش عنوان و تگ‌های وظایف"
                    className="w-8 h-8 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] hover:bg-white text-[#002D1E] flex items-center justify-center shadow-2xs"
                  >
                    <Pencil size={13} />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                aria-label="چاپ برنامه شیفت"
                className="hidden sm:flex w-8 h-8 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] hover:bg-white text-[#002D1E] items-center justify-center shadow-2xs"
                title="چاپ برنامه شیفت"
              >
                <Printer size={14} />
              </button>
              <SectionHelpPopover
                title="راهنمای برنامه شیفت و وظایف"
                tips={[
                  "با زدن روی نام هر پرسنل، کارت او باز یا بسته (آکاردئون) می‌شود.",
                  "با زدن روی آیکون مداد کنار هر پرسنل می‌توانید ساعت شیفت را به‌صورت دستی (از ساعت ... تا ساعت ...) و وظایف آن روز را انتخاب کنید.",
                ]}
              />
            </div>
          </div>

          {/* ۲. کانتینر تگ‌های وظایف روزانه (چیدمان شبکه‌ای ۲ ستونه و آکاردئونی منظم در موبایل) */}
          <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl overflow-hidden">
            <div
              onClick={() => setDutyLegendOpen((v) => !v)}
              className="px-2.5 py-2 flex items-center justify-between gap-2 cursor-pointer hover:bg-[#EAF6F3]/60 transition"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <Sparkles size={13} className="text-[#3F7D4C] shrink-0" />
                <span className="text-[11px] font-bold text-[#002D1E]">
                  وظایف روزانهٔ تعریف‌شده
                </span>
                <span className="text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-md bg-white border border-[#DCE6D3] text-[#445140]">
                  {(hrData.dutySymbols || []).length} مورد
                </span>
              </div>
              <span className="w-6 h-6 rounded-lg border border-[#DCE6D3] bg-white text-[#002D1E] flex items-center justify-center shadow-2xs shrink-0">
                {dutyLegendOpen ? (
                  <ChevronUp size={13} />
                ) : (
                  <ChevronDown size={13} />
                )}
              </span>
            </div>

            {dutyLegendOpen && (
              <div className="px-2.5 pb-2.5 pt-1.5 border-t border-[#DCE6D3]/70 grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5">
                {(hrData.dutySymbols || []).map((sym) => (
                  <DutyBadge
                    key={sym.id}
                    duty={sym}
                    size="xs"
                    showFullLabel
                    fullWidth
                  />
                ))}
              </div>
            )}
          </div>

          {/* سوییچر ۳ حالت نمایش شیفت */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="grid grid-cols-3 gap-1 bg-[#F7FBF4] p-1 rounded-xl border border-[#DCE6D3] w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setScheduleViewMode("daily_cards")}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition ${
                  scheduleViewMode === "daily_cards"
                    ? "bg-[#002D1E] text-white shadow-2xs"
                    : "text-[#445140] hover:bg-white"
                }`}
              >
                <LayoutGrid size={13} className="shrink-0" />
                <span>روزانه ({todayInfo.dayLabel})</span>
              </button>
              <button
                type="button"
                onClick={() => setScheduleViewMode("weekly_cards")}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition ${
                  scheduleViewMode === "weekly_cards"
                    ? "bg-[#002D1E] text-white shadow-2xs"
                    : "text-[#445140] hover:bg-white"
                }`}
              >
                <Rows3 size={13} className="shrink-0" />
                <span>هفتگی پرسنل</span>
              </button>
              <button
                type="button"
                onClick={() => setScheduleViewMode("matrix")}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition ${
                  scheduleViewMode === "matrix"
                    ? "bg-[#002D1E] text-white shadow-2xs"
                    : "text-[#445140] hover:bg-white"
                }`}
              >
                <Table2 size={13} className="shrink-0" />
                <span>جدول هفته</span>
              </button>
            </div>

            {scheduleViewMode === "daily_cards" && (
              <div className="grid grid-cols-4 gap-1 w-full sm:w-auto">
                {[
                  {
                    id: "all",
                    label: `همه (${todayInfo.allList.length})`,
                  },
                  {
                    id: "on_shift",
                    label: `حاضر (${todayInfo.onShift.length})`,
                  },
                  {
                    id: "with_duty",
                    label: `با وظیفه (${
                      todayInfo.allList.filter((x) => x.duties.length > 0)
                        .length
                    })`,
                  },
                  {
                    id: "off",
                    label: `مرخصی (${todayInfo.offList.length})`,
                  },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDailyFilter(f.id as any)}
                    className={`min-h-[32px] px-2 py-1 rounded-lg text-[11px] font-bold border whitespace-nowrap text-center transition ${
                      dailyFilter === f.id
                        ? "bg-[#3F7D4C] text-white border-[#3F7D4C]"
                        : "bg-white text-[#445140] border-[#DCE6D3]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* -----------------------------------------------------------------
              حالت ۱: نمای روزانه با آیتم‌های آکاردئونی و دکمه ویرایش فقط آیکون
          ----------------------------------------------------------------- */}
          {scheduleViewMode === "daily_cards" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {filteredDailyList.map((item) => {
                const { emp, shift, duties, isOff, note } = item;
                const isExpanded = expandedDailyIds.has(emp.id);
                return (
                  <div
                    key={emp.id}
                    className={`rounded-2xl border overflow-hidden transition shadow-2xs ${
                      isOff
                        ? "bg-gray-50/80 border-gray-200 opacity-85"
                        : duties.length > 0
                        ? "bg-[#F7FBF4] border-[#BFD4B3]"
                        : "bg-white border-[#DCE6D3]"
                    }`}
                  >
                    {/* هدر آکاردئون نمای روزانه (نام کامل پرسنل در خط اول و تگ‌های وظیفه در خط زیرین تا نام هرگز بریده نشود) */}
                    <div
                      onClick={() => toggleSetItem(setExpandedDailyIds, emp.id)}
                      className="p-2.5 sm:p-3 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div
                          className={`w-8 h-8 rounded-xl border shadow-2xs flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 ${
                            isOff
                              ? "bg-gray-100 border-gray-300 text-gray-500"
                              : "bg-[#002D1E] border-[#002D1E] text-white"
                          }`}
                        >
                          {emp.name
                            .replace("آقا ", "")
                            .replace("خانم ", "")
                            .slice(0, 2)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-xs sm:text-sm text-[#002D1E] leading-snug break-words">
                            {emp.name}
                          </div>
                          {duties.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-1 mt-1">
                              {duties.map((d) => (
                                <DutyBadge key={d.id} duty={d} size="xs" />
                              ))}
                            </div>
                          ) : (
                            <div className="text-[10px] sm:text-[11px] text-[#445140] truncate mt-0.5">
                              {emp.roleTitle}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                        <span
                          className={`px-2 py-1 rounded-xl text-[11px] font-bold tabular-nums border shadow-2xs flex items-center gap-1 ${
                            isOff
                              ? "bg-gray-100 text-gray-500 border-gray-200"
                              : "bg-white text-[#002D1E] border-[#DCE6D3]"
                          }`}
                        >
                          <Clock size={11} className="text-[#3F7D4C]" />
                          <span>{isOff ? "OFF" : shift}</span>
                        </span>
                        {canManage && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenCellEditor(emp, selectedTodayKey);
                            }}
                            aria-label={`ویرایش شیفت ${emp.name}`}
                            title="ویرایش ساعت شیفت و وظیفه"
                            className="w-7 h-7 rounded-lg border border-[#DCE6D3] bg-white hover:bg-[#F7FBF4] text-[#002D1E] flex items-center justify-center shadow-2xs"
                          >
                            <Pencil size={12} />
                          </button>
                        )}
                        <span className="text-gray-400">
                          {isExpanded ? (
                            <ChevronUp size={15} />
                          ) : (
                            <ChevronDown size={15} />
                          )}
                        </span>
                      </div>
                    </div>

                    {/* بدنهٔ بازشونده آکاردئون نمای روزانه */}
                    {isExpanded && (
                      <div className="px-3 pb-3 pt-2 border-t border-[#DCE6D3]/70 bg-white/80 space-y-2 text-xs">
                        <div className="flex items-center justify-between text-[11px] text-[#445140]">
                          <span>سمت: {emp.roleTitle}</span>
                          {emp.personnelCode && (
                            <span className="tabular-nums font-bold">
                              کد پرسنلی: {emp.personnelCode}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {duties.length > 0 ? (
                            duties.map((d) => (
                              <DutyBadge
                                key={d.id}
                                duty={d}
                                size="sm"
                                showFullLabel
                              />
                            ))
                          ) : (
                            <span className="text-[11px] text-gray-400">
                              {isOff
                                ? "در این روز شیفت ندارد"
                                : "شیفت عادی (بدون وظیفهٔ ویژه)"}
                            </span>
                          )}
                        </div>
                        {note && (
                          <div className="text-[11px] bg-amber-50 text-amber-900 border border-amber-200 px-2.5 py-1 rounded-lg">
                            یادداشت: {note}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* -----------------------------------------------------------------
              حالت ۲: کارت هفتگی هر پرسنل (به‌صورت آکاردئون باز و بسته شونده)
          ----------------------------------------------------------------- */}
          {scheduleViewMode === "weekly_cards" && (
            <div className="space-y-2">
              {activeEmployees.map((emp) => {
                const empSched = hrData.schedule?.[emp.id] || ({} as any);
                let activeDaysCount = 0;
                let dutiesCount = 0;
                const weeklyDutyMap = new Map<string, HrDutySymbol>();
                DAYS_OF_WEEK.forEach((d) => {
                  const c = empSched[d.key];
                  const s = (c?.shift || "off").trim().toLowerCase();
                  if (s && s !== "off" && s !== "مرخصی") activeDaysCount += 1;
                  const cellDuties: string[] = c?.duties || [];
                  dutiesCount += cellDuties.length;
                  cellDuties.forEach((dId) => {
                    const sym = dutySymbolsMap.get(dId);
                    if (sym && !weeklyDutyMap.has(sym.id)) {
                      weeklyDutyMap.set(sym.id, sym);
                    }
                  });
                });
                const uniqueWeeklyDuties = Array.from(weeklyDutyMap.values());
                const isExpanded = expandedWeeklyIds.has(emp.id);

                return (
                  <div
                    key={emp.id}
                    className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-2xl overflow-hidden shadow-2xs"
                  >
                    {/* هدر آکاردئون کارت هفتگی پرسنل (نام کامل در خط اول بدون بریدگی + تگ‌های وظیفه در خط زیرین) */}
                    <div
                      onClick={() =>
                        toggleSetItem(setExpandedWeeklyIds, emp.id)
                      }
                      className="p-3 flex items-center justify-between gap-2 cursor-pointer hover:bg-white/60 transition"
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div className="w-8 h-8 rounded-xl bg-[#002D1E] text-white flex items-center justify-center font-bold text-xs shadow-2xs shrink-0 mt-0.5">
                          {emp.name
                            .replace("آقا ", "")
                            .replace("خانم ", "")
                            .slice(0, 2)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-xs sm:text-sm text-[#002D1E] leading-snug">
                              {emp.name}
                            </span>
                            <span className="text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-md bg-white border border-[#DCE6D3] text-[#002D1E]">
                              {activeDaysCount} روز شیفت
                            </span>
                          </div>
                          <div className="text-[10px] sm:text-[11px] text-[#445140] mt-0.5">
                            {emp.roleTitle}
                            {dutiesCount > 0
                              ? ` · ${dutiesCount} نوبت وظیفه در هفته`
                              : ""}
                          </div>
                          {uniqueWeeklyDuties.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 mt-1">
                              {uniqueWeeklyDuties.map((sym) => (
                                <DutyBadge key={sym.id} duty={sym} size="xs" />
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {canManage && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditEmployeeModal(emp);
                            }}
                            aria-label={`ویرایش ${emp.name}`}
                            title="ویرایش مشخصات پرسنل"
                            className="w-8 h-8 rounded-xl bg-white border border-[#DCE6D3] text-[#002D1E] flex items-center justify-center shadow-2xs"
                          >
                            <Pencil size={13} />
                          </button>
                        )}
                        <span className="w-8 h-8 rounded-xl bg-white border border-[#DCE6D3] text-[#002D1E] flex items-center justify-center shadow-2xs">
                          {isExpanded ? (
                            <ChevronUp size={15} />
                          ) : (
                            <ChevronDown size={15} />
                          )}
                        </span>
                      </div>
                    </div>

                    {/* شبکهٔ ۷ روز هفته در صورت باز بودن آکاردئون */}
                    {isExpanded && (
                      <div className="p-3 pt-2 border-t border-[#DCE6D3] bg-white grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-1.5">
                        {DAYS_OF_WEEK.map((d) => {
                          const cell = empSched[d.key] || {
                            shift: "off",
                            duties: [],
                          };
                          const shift = (cell.shift || "off").trim();
                          const isOff =
                            !shift ||
                            shift.toLowerCase() === "off" ||
                            shift === "مرخصی";
                          const duties = (cell.duties || [])
                            .map((id: string) => dutySymbolsMap.get(id))
                            .filter(Boolean) as HrDutySymbol[];

                          return (
                            <button
                              key={d.key}
                              type="button"
                              onClick={() =>
                                canManage && handleOpenCellEditor(emp, d.key)
                              }
                              className={`p-2 rounded-xl border text-right transition flex flex-col justify-between gap-1.5 min-h-[68px] shadow-2xs ${
                                isOff
                                  ? "bg-gray-50 border-gray-200 text-gray-400"
                                  : "bg-[#F7FBF4] border-[#DCE6D3] hover:border-[#3F7D4C]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 w-full">
                                <span className="text-[11px] font-bold text-[#002D1E]">
                                  {d.label}
                                </span>
                                <span
                                  className={`text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                                    isOff
                                      ? "bg-gray-100 text-gray-500"
                                      : "bg-white text-[#002D1E] border border-[#DCE6D3]"
                                  }`}
                                >
                                  {isOff ? "OFF" : shift}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {duties.map((sym) => (
                                  <DutyBadge
                                    key={sym.id}
                                    duty={sym}
                                    size="xs"
                                  />
                                ))}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* -----------------------------------------------------------------
              حالت ۳: جدول ماتریسی کل هفته
          ----------------------------------------------------------------- */}
          {scheduleViewMode === "matrix" && (
            <div className="overflow-x-auto border border-[#DCE6D3] rounded-2xl">
              <table className="w-full text-xs border-collapse min-w-[680px]">
                <thead>
                  <tr className="bg-[#002D1E] text-white">
                    <th className="p-2.5 text-right font-bold border-l border-white/15 sticky right-0 bg-[#002D1E] z-10 min-w-[130px]">
                      نام پرسنل / روز هفته
                    </th>
                    {DAYS_OF_WEEK.map((d) => (
                      <th
                        key={d.key}
                        onClick={() => setSelectedTodayKey(d.key)}
                        className={`p-2 text-center font-bold border-l border-white/15 cursor-pointer transition ${
                          selectedTodayKey === d.key
                            ? "bg-[#3F7D4C]"
                            : "hover:bg-white/10"
                        }`}
                      >
                        {d.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE6D3]">
                  {activeEmployees.map((emp) => (
                    <tr key={emp.id} className="hover:bg-[#F7FBF4]/60">
                      <td className="p-2.5 font-bold text-[#002D1E] border-l border-[#DCE6D3] sticky right-0 bg-white z-10">
                        <div className="flex items-center justify-between gap-1">
                          <div>
                            <div className="text-xs font-bold">{emp.name}</div>
                            <div className="text-[10px] font-normal text-gray-500">
                              {emp.roleTitle}
                            </div>
                          </div>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => openEditEmployeeModal(emp)}
                              aria-label={`ویرایش ${emp.name}`}
                              className="w-6 h-6 rounded-lg border border-[#DCE6D3] flex items-center justify-center text-gray-500 hover:bg-[#F7FBF4]"
                              title="ویرایش پرسنل"
                            >
                              <Pencil size={11} />
                            </button>
                          )}
                        </div>
                      </td>
                      {DAYS_OF_WEEK.map((d) => {
                        const cell = hrData.schedule?.[emp.id]?.[d.key];
                        const shift = (cell?.shift || "off").trim();
                        const isOff =
                          !shift ||
                          shift.toLowerCase() === "off" ||
                          shift === "مرخصی";
                        const duties = (cell?.duties || [])
                          .map((id) => dutySymbolsMap.get(id))
                          .filter(Boolean) as HrDutySymbol[];

                        return (
                          <td
                            key={d.key}
                            onClick={() =>
                              canManage && handleOpenCellEditor(emp, d.key)
                            }
                            className={`p-2 text-center border-l border-[#DCE6D3] align-top transition ${
                              canManage
                                ? "cursor-pointer hover:bg-emerald-50/70"
                                : ""
                            } ${isOff ? "bg-gray-50/70 text-gray-400" : ""}`}
                          >
                            <div className="flex flex-col items-center justify-center gap-1 min-h-[44px]">
                              <span
                                className={`font-bold tabular-nums text-xs ${
                                  isOff ? "text-gray-400" : "text-[#002D1E]"
                                }`}
                              >
                                {isOff ? "مرخصی" : shift}
                              </span>
                              {duties.length > 0 && (
                                <div className="flex flex-wrap items-center justify-center gap-1">
                                  {duties.map((sym) => (
                                    <DutyBadge
                                      key={sym.id}
                                      duty={sym}
                                      size="xs"
                                    />
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          تب ۲: چک‌لیست بستن فروشگاه (طبقات آکاردئونی + انتقال خودکار تیک‌خورده‌ها به پایین)
      ===================================================================== */}
      {subTab === "checklist" && (
        <div className="space-y-3">
          <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3 sm:p-4 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] text-[#002D1E] shadow-2xs flex items-center justify-center shrink-0">
                  <CheckSquare size={16} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-xs sm:text-sm font-bold text-[#002D1E] truncate">
                    چک‌لیست بستن فروشگاه (پایان شیفت شب)
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {canManage && (
                  <button
                    type="button"
                    onClick={() => {
                      setChecklistDraft(
                        JSON.parse(
                          JSON.stringify(hrData.checklistSections || [])
                        )
                      );
                      setEditChecklistModal(true);
                    }}
                    aria-label="ویرایش طبقات و آیتم‌های چک‌لیست"
                    title="ویرایش چک‌لیست"
                    className="w-8 h-8 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] hover:bg-white text-[#002D1E] flex items-center justify-center shadow-2xs"
                  >
                    <Pencil size={14} />
                  </button>
                )}
                <SectionHelpPopover
                  title="راهنمای چک‌لیست هوشمند طبقات"
                  tips={[
                    "با زدن روی عنوان هر طبقه، موارد آن طبقه به‌صورت آکاردئون باز یا بسته می‌شود.",
                    "هر موردی که تیک بزنید به‌طور خودکار به پایین لیست همان طبقه منتقل می‌شود تا فقط موارد باقی‌مانده جلوی چشم باشد.",
                    "وقتی تمام موارد یک طبقه تکمیل شود، آن طبقه جمع شده و به پایین لیست طبقات می‌رود.",
                  ]}
                />
              </div>
            </div>

            {/* انتخاب مسئول چک‌لیست امشب + نوار پیشرفت */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-[#F7FBF4] border border-[#DCE6D3] rounded-2xl p-3">
              <div>
                <label className="block text-[11px] font-bold text-[#002D1E] mb-1">
                  مسئول اصلی تکمیل چک‌لیست امشب:
                </label>
                <select
                  value={activeResponsibleId}
                  onChange={(e) => setActiveResponsibleId(e.target.value)}
                  className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs font-bold bg-white text-[#002D1E]"
                >
                  {activeEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.roleTitle})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col justify-center">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-bold text-[#002D1E]">پیشرفت کل:</span>
                  <span className="font-bold tabular-nums text-[#3F7D4C]">
                    {checklistStats.checked} از {checklistStats.total} (
                    {checklistStats.percent}%)
                  </span>
                </div>
                <div className="w-full h-2.5 bg-gray-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#3F7D4C] transition-all duration-300"
                    style={{ width: `${checklistStats.percent}%` }}
                  />
                </div>
                <div className="flex items-center justify-between mt-1.5">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#445140] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyUnchecked}
                      onChange={(e) => setOnlyUnchecked(e.target.checked)}
                      className="rounded accent-[#002D1E]"
                    />
                    <span>فقط باقی‌مانده‌ها</span>
                  </label>
                  {checklistStats.missingCritical > 0 ? (
                    <span className="text-[11px] text-red-700 font-bold tabular-nums">
                      {checklistStats.missingCritical} مورد حیاتی مانده
                    </span>
                  ) : (
                    <span className="text-[11px] text-emerald-700 font-bold">
                      ✓ موارد حیاتی کامل شد
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* آکاردئون طبقات چک‌لیست (طبقات ناقص بالا + موارد تیک‌خورده در پایین هر طبقه) */}
            <div className="space-y-2">
              {sortedChecklistSections.map((sec) => {
                const secItems = sec.items || [];
                const secDone = secItems.filter((i) =>
                  checkedItems.has(i.id)
                ).length;
                const remainingCount = secItems.length - secDone;
                const allSecDone =
                  secItems.length > 0 && secDone === secItems.length;
                const isExpanded = expandedChecklistSecs.has(sec.id);

                // مرتب‌سازی آیتم‌های داخل طبقه: اول موارد تیک‌نخورده (باقی‌مانده)، سپس موارد تیک‌خورده در پایین
                const sortedItems = [...secItems].sort((a, b) => {
                  const aChecked = checkedItems.has(a.id);
                  const bChecked = checkedItems.has(b.id);
                  if (aChecked === bChecked) return 0;
                  return aChecked ? 1 : -1;
                });

                const visibleItems = onlyUnchecked
                  ? sortedItems.filter((i) => !checkedItems.has(i.id))
                  : sortedItems;

                return (
                  <div
                    key={sec.id}
                    className={`border rounded-2xl overflow-hidden transition shadow-2xs ${
                      allSecDone
                        ? "border-emerald-300 bg-emerald-50/40 opacity-85"
                        : "border-[#DCE6D3] bg-white"
                    }`}
                  >
                    {/* هدر آکاردئون طبقه */}
                    <div
                      onClick={() =>
                        toggleSetItem(setExpandedChecklistSecs, sec.id)
                      }
                      className="p-3 bg-[#F7FBF4] flex items-center justify-between gap-2 cursor-pointer hover:bg-[#EAF6F3]/60 transition"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                            allSecDone
                              ? "bg-emerald-700 text-white"
                              : "bg-white border border-[#DCE6D3] text-[#002D1E]"
                          }`}
                        >
                          {allSecDone ? <Check size={13} /> : remainingCount}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span
                            className={`font-bold text-xs sm:text-sm leading-snug ${
                              allSecDone
                                ? "line-through text-emerald-900"
                                : "text-[#002D1E]"
                            }`}
                          >
                            {sec.title}
                          </span>
                          <span
                            className={`text-[10px] font-bold tabular-nums px-2 py-0.5 rounded-lg shrink-0 ${
                              allSecDone
                                ? "bg-emerald-700 text-white"
                                : "bg-white border border-[#DCE6D3] text-[#445140]"
                            }`}
                          >
                            {allSecDone
                              ? "تکمیل شد"
                              : `${remainingCount} مانده از ${secItems.length}`}
                          </span>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => toggleEntireSection(sec)}
                          className="px-2 py-1 rounded-xl border border-[#DCE6D3] bg-white hover:bg-gray-50 text-[10px] font-bold text-[#002D1E] shadow-2xs"
                        >
                          {allSecDone ? "لغو همه" : "تیک طبقه"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            toggleSetItem(setExpandedChecklistSecs, sec.id)
                          }
                          className="w-7 h-7 rounded-lg border border-[#DCE6D3] bg-white text-[#002D1E] flex items-center justify-center"
                        >
                          {isExpanded ? (
                            <ChevronUp size={14} />
                          ) : (
                            <ChevronDown size={14} />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* لیست آیتم‌های طبقه در حالت باز بودن آکاردئون */}
                    {isExpanded && (
                      <div className="border-t border-[#DCE6D3]">
                        <div className="px-3 py-2 bg-white border-b border-[#DCE6D3]/60 flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[#445140] font-medium">
                            مسئول این طبقه:
                          </span>
                          <select
                            value={sectionAssignees[sec.id] || ""}
                            onChange={(e) =>
                              setSectionAssignees({
                                ...sectionAssignees,
                                [sec.id]: e.target.value,
                              })
                            }
                            aria-label={`مسئول ${sec.title}`}
                            className="border border-[#DCE6D3] rounded-xl px-2.5 py-1 text-[11px] font-bold bg-[#F7FBF4] text-[#002D1E]"
                          >
                            <option value="">مسئول اصلی شیفت شب</option>
                            {activeEmployees.map((emp) => (
                              <option key={emp.id} value={emp.name}>
                                {emp.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="divide-y divide-[#DCE6D3]/60">
                          {visibleItems.length === 0 ? (
                            <div className="p-3 text-center text-xs font-bold text-emerald-700">
                              ✓ تمامی موارد این طبقه تکمیل شده است.
                            </div>
                          ) : (
                            visibleItems.map((item) => {
                              const isChecked = checkedItems.has(item.id);
                              return (
                                <label
                                  key={item.id}
                                  className={`p-3 flex items-center justify-between gap-2 cursor-pointer transition ${
                                    isChecked
                                      ? "bg-gray-50/80 text-gray-400"
                                      : "hover:bg-[#F7FBF4]/50 text-[#002D1E]"
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={() =>
                                        toggleChecklistItem(sec, item.id)
                                      }
                                      className="w-4 h-4 rounded accent-[#002D1E] shrink-0"
                                    />
                                    <span
                                      className={`text-xs font-medium ${
                                        isChecked
                                          ? "line-through text-gray-400"
                                          : "text-[#002D1E]"
                                      }`}
                                    >
                                      {item.text}
                                    </span>
                                  </div>
                                  {item.critical && (
                                    <span
                                      className={`text-[10px] font-bold px-2 py-0.5 rounded-lg shrink-0 ${
                                        isChecked
                                          ? "bg-emerald-100 text-emerald-800"
                                          : "bg-red-50 text-red-700 border border-red-200"
                                      }`}
                                    >
                                      {isChecked ? "ایمن شد" : "حیاتی"}
                                    </span>
                                  )}
                                </label>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* ثبت نهایی چک‌لیست امشب */}
            <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-2xl p-3 space-y-2.5">
              <input
                value={checklistNote}
                onChange={(e) => setChecklistNote(e.target.value)}
                placeholder="توضیح یا گزارش شیفت شب (اختیاری)..."
                className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs bg-white"
              />
              <button
                type="button"
                disabled={checklistStats.checked === 0}
                onClick={handleSubmitChecklist}
                className="w-full min-h-[44px] bg-[#002D1E] disabled:opacity-40 text-white rounded-xl py-2.5 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-sm"
              >
                <CheckCircle2 size={16} />
                <span>
                  ثبت نهایی چک‌لیست پایان شیفت شب ({checklistStats.percent}% تکمیل)
                </span>
              </button>
            </div>
          </div>

          {/* تاریخچهٔ چک‌لیست‌های ثبت‌شده (به‌صورت آکاردئون جمع‌شونده در موبایل) */}
          <div className="bg-white border border-[#DCE6D3] rounded-2xl overflow-hidden shadow-2xs">
            <div
              onClick={() => setChecklistHistoryOpen((v) => !v)}
              className="p-3 sm:p-3.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-[#F7FBF4]/70 transition"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] flex items-center justify-center text-[#002D1E] shrink-0">
                  <CheckSquare size={14} />
                </span>
                <h3 className="text-xs sm:text-sm font-bold text-[#002D1E] leading-snug">
                  سابقهٔ چک‌لیست‌های ثبت‌شده
                </h3>
                <span className="text-[10px] font-bold tabular-nums px-2 py-0.5 rounded-lg bg-[#F7FBF4] border border-[#DCE6D3] text-[#445140] shrink-0">
                  {(hrData.checklistSubmissions || []).length} مورد
                </span>
              </div>
              <span className="w-7 h-7 rounded-lg border border-[#DCE6D3] bg-[#F7FBF4] flex items-center justify-center text-[#002D1E] shrink-0">
                {checklistHistoryOpen ? (
                  <ChevronUp size={14} />
                ) : (
                  <ChevronDown size={14} />
                )}
              </span>
            </div>

            {checklistHistoryOpen && (
              <div className="p-3 pt-2.5 border-t border-[#DCE6D3] bg-[#F7FBF4]/40">
                {(hrData.checklistSubmissions || []).length === 0 ? (
                  <div className="text-xs text-gray-500 py-3 text-center">
                    هنوز چک‌لیستی ثبت نشده است.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {(hrData.checklistSubmissions || []).map((sub) => (
                      <div
                        key={sub.id}
                        className="border border-[#DCE6D3] rounded-xl p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2 bg-white shadow-2xs"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-xs text-[#002D1E]">
                              مسئول: {sub.responsibleEmployeeName}
                            </span>
                            <span className="text-[10px] font-bold tabular-nums text-[#445140] bg-[#F7FBF4] px-1.5 py-0.5 rounded-md border border-[#DCE6D3]">
                              {sub.dateLabel}
                            </span>
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-lg font-bold tabular-nums ${
                                sub.completionPercent === 100
                                  ? "bg-emerald-700 text-white"
                                  : "bg-amber-100 text-amber-900"
                              }`}
                            >
                              {sub.completionPercent}% (
                              {sub.checkedItemIds.length}/{sub.totalItems})
                            </span>
                          </div>
                          {sub.note && (
                            <div className="text-[11px] text-[#445140]">
                              یادداشت: {sub.note}
                            </div>
                          )}
                          {sub.supervisorStatus === "approved" && (
                            <div className="text-[11px] text-emerald-700 font-bold">
                              ✓ تأییدشده توسط {sub.supervisorBy} (+۵ امتیاز تشویقی)
                            </div>
                          )}
                          {sub.supervisorStatus === "issue_logged" && (
                            <div className="text-[11px] text-red-700 font-bold">
                              ⚠️ دارای نقص — ثبت‌شده توسط {sub.supervisorBy} (-۴ امتیاز)
                            </div>
                          )}
                        </div>

                        {canManage && sub.supervisorStatus === "pending" && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleVerifySubmission(sub, "approved")
                              }
                              className="min-h-[32px] px-2.5 py-1 rounded-xl bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 shadow-2xs"
                            >
                              <Check size={12} />
                              <span>تأیید (+۵)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleVerifySubmission(sub, "issue_logged")
                              }
                              className="min-h-[32px] px-2.5 py-1 rounded-xl bg-red-600 text-white text-[11px] font-bold flex items-center gap-1 shadow-2xs"
                            >
                              <AlertTriangle size={12} />
                              <span>ثبت نقص (-۴)</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          تب ۳: پرونده پرسنلی و ثبت تشویق، تذکر و اخطار (طراحی بهینه و جمع‌وجور موبایل)
      ===================================================================== */}
      {subTab === "dossiers" && (
        <div className="space-y-2.5">
          {canManage && (
            <div className="bg-white border border-[#DCE6D3] rounded-2xl overflow-hidden shadow-2xs">
              {/* هدر قابل جمع‌شدن فرم ثبت تشویق/تذکر */}
              <div
                onClick={() => setDossierFormOpen((v) => !v)}
                className="p-3 sm:p-3.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-[#F7FBF4]/60 transition"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[#002D1E] text-white shadow-2xs flex items-center justify-center shrink-0">
                    <Sparkles size={15} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-xs sm:text-sm font-bold text-[#002D1E] leading-snug">
                      ثبت تشویق، تذکر یا اخطار در پرونده
                    </h2>
                  </div>
                </div>
                <div
                  className="flex items-center gap-1.5 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={handleOpenReasonsModal}
                    aria-label="ویرایش و افزودن علت‌ها"
                    title="ویرایش و افزودن علت‌های تشویق، تذکر و اخطار"
                    className="w-8 h-8 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] hover:bg-white text-[#002D1E] flex items-center justify-center shadow-2xs transition"
                  >
                    <Pencil size={14} />
                  </button>
                  <SectionHelpPopover
                    title="راهنمای ثبت تشویق و تذکر"
                    tips={[
                      "مدیرعامل و سرپرست شعبه می‌توانند عملکرد مثبت پرسنل را با امتیاز تشویقی (+) و خطاهای کاری را با تذکر یا اخطار (-) ثبت کنند.",
                      "با زدن روی آیکون مداد می‌توانید علت‌های جدید اضافه کنید یا علت‌های فعلی را ویرایش کنید.",
                      "با زدن روی کارت هر پرسنل در پایین، سوابق تشویقی و تنبیهی او به‌صورت آکاردئون باز می‌شود.",
                    ]}
                  />
                  <button
                    type="button"
                    onClick={() => setDossierFormOpen((v) => !v)}
                    aria-label="باز و بسته کردن فرم ثبت"
                    className="w-8 h-8 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] text-[#002D1E] flex items-center justify-center shadow-2xs"
                  >
                    {dossierFormOpen ? (
                      <ChevronUp size={15} />
                    ) : (
                      <ChevronDown size={15} />
                    )}
                  </button>
                </div>
              </div>

              {dossierFormOpen && (
                <div className="px-3 pb-3 pt-2.5 border-t border-[#DCE6D3] space-y-2.5 bg-[#F7FBF4]/30">
                  {/* سوییچر یکپارچه ۳ حالت (تشویق / تذکر / اخطار) */}
                  <div className="grid grid-cols-3 gap-1 bg-[#F7FBF4] p-1 rounded-xl border border-[#DCE6D3]">
                    {[
                      {
                        id: "reward",
                        label: "تشویق مثبت",
                        activeClass: "bg-emerald-700 text-white shadow-2xs",
                      },
                      {
                        id: "notice",
                        label: "تذکر کاری",
                        activeClass: "bg-amber-600 text-white shadow-2xs",
                      },
                      {
                        id: "warning",
                        label: "اخطار انضباطی",
                        activeClass: "bg-red-700 text-white shadow-2xs",
                      },
                    ].map((k) => (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => {
                          const defaultCat =
                            k.id === "reward"
                              ? activeRewardCats[0] || REWARD_CATEGORIES[0]
                              : k.id === "notice"
                              ? activeNoticeCats[0] || NOTICE_CATEGORIES[0]
                              : activeWarningCats[0] || WARNING_CATEGORIES[0];
                          setLogForm({
                            ...logForm,
                            kind: k.id as HrLogKind,
                            category: defaultCat.label,
                            points: Math.abs(defaultCat.points),
                          });
                        }}
                        className={`min-h-[34px] px-1.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition ${
                          logForm.kind === k.id
                            ? k.activeClass
                            : "text-[#445140] hover:bg-white"
                        }`}
                      >
                        {k.label}
                      </button>
                    ))}
                  </div>

                  {/* ردیف جمع‌وجور: در موبایل انتخاب پرسنل و امتیاز KPI در یک خط قرار می‌گیرند */}
                  <div className="grid grid-cols-12 gap-2">
                    <div className="col-span-8 sm:col-span-4">
                      <label className="block text-[10px] sm:text-[11px] font-bold text-[#445140] mb-1">
                        انتخاب پرسنل
                      </label>
                      <select
                        value={logForm.employeeId}
                        onChange={(e) =>
                          setLogForm({ ...logForm, employeeId: e.target.value })
                        }
                        className="w-full h-9 border border-[#DCE6D3] rounded-xl px-2.5 text-xs font-bold bg-white text-[#002D1E]"
                      >
                        {activeEmployees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name} ({emp.roleTitle})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-span-4 sm:col-span-2 sm:order-3">
                      <label className="block text-[10px] sm:text-[11px] font-bold text-[#445140] mb-1">
                        امتیاز KPI
                      </label>
                      <div className="flex items-center h-9 border border-[#DCE6D3] rounded-xl bg-white px-2">
                        <span
                          className={`text-xs font-bold select-none ${
                            logForm.kind === "reward"
                              ? "text-emerald-700"
                              : "text-red-600"
                          }`}
                        >
                          {logForm.kind === "reward" ? "+" : "-"}
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={logForm.points}
                          onChange={(e) =>
                            setLogForm({
                              ...logForm,
                              points: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="w-full text-center text-xs font-bold tabular-nums bg-transparent text-[#002D1E] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="col-span-12 sm:col-span-6 sm:order-2">
                      <label className="block text-[10px] sm:text-[11px] font-bold text-[#445140] mb-1">
                        علت / سرفصل ارزیابی
                      </label>
                      <select
                        value={logForm.category}
                        onChange={(e) => {
                          const list =
                            logForm.kind === "reward"
                              ? activeRewardCats
                              : logForm.kind === "notice"
                              ? activeNoticeCats
                              : activeWarningCats;
                          const found = list.find(
                            (x) => x.label === e.target.value
                          );
                          setLogForm({
                            ...logForm,
                            category: e.target.value,
                            points: found
                              ? Math.abs(found.points)
                              : logForm.points,
                          });
                        }}
                        className="w-full h-9 border border-[#DCE6D3] rounded-xl px-2.5 text-xs font-medium bg-white text-[#002D1E]"
                      >
                        {(logForm.kind === "reward"
                          ? activeRewardCats
                          : logForm.kind === "notice"
                          ? activeNoticeCats
                          : activeWarningCats
                        ).map((c) => (
                          <option key={c.label} value={c.label}>
                            {c.label} (
                            {logForm.kind === "reward"
                              ? `+${Math.abs(c.points)}`
                              : `-${Math.abs(c.points)}`}
                            )
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* ردیف توضیح تکمیلی و دکمه ثبت در یک خط حتی در موبایل */}
                  <div className="flex items-center gap-2">
                    <input
                      value={logForm.note}
                      onChange={(e) =>
                        setLogForm({ ...logForm, note: e.target.value })
                      }
                      placeholder="توضیح تکمیلی (اختیاری)..."
                      className="flex-1 h-9 border border-[#DCE6D3] rounded-xl px-3 text-xs bg-white text-[#002D1E]"
                    />
                    <button
                      type="button"
                      onClick={handleAddBehaviorLog}
                      className="h-9 bg-[#002D1E] text-white rounded-xl px-3.5 text-xs font-bold whitespace-nowrap shadow-2xs shrink-0 flex items-center gap-1.5"
                    >
                      <Check size={13} />
                      <span>ثبت در پرونده</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* کارت‌های آکاردئونی پروندهٔ پرسنل (چیدمان بهینه‌شده برای موبایل) */}
          <div className="space-y-2">
            {kpiList.map((k, idx) => {
              const empLogs = (hrData.behaviorLogs || []).filter(
                (l) =>
                  l.employeeId === k.employee.id ||
                  l.employeeName === k.employee.name
              );
              const isExpanded = expandedDossierIds.has(k.employee.id);

              return (
                <div
                  key={k.employee.id}
                  className="bg-white border border-[#DCE6D3] rounded-2xl overflow-hidden transition shadow-2xs"
                >
                  {/* هدر آکاردئون پرونده پرسنل */}
                  <div
                    onClick={() =>
                      toggleSetItem(setExpandedDossierIds, k.employee.id)
                    }
                    className="p-2.5 sm:p-3 flex items-center justify-between gap-2 cursor-pointer hover:bg-[#F7FBF4]/60 transition"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-[#002D1E] text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs">
                        {k.employee.name
                          .replace("آقا ", "")
                          .replace("خانم ", "")
                          .slice(0, 2)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="font-bold text-xs sm:text-sm text-[#002D1E] leading-snug">
                            {k.employee.name}
                          </span>
                          {k.rewardsCount > 0 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold tabular-nums">
                              +{k.rewardsCount}
                            </span>
                          )}
                          {(k.noticesCount > 0 || k.warningsCount > 0) && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-red-50 text-red-700 border border-red-200 font-bold tabular-nums">
                              -{k.noticesCount + k.warningsCount}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] sm:text-[11px] text-[#445140] truncate">
                          #{idx + 1} · {k.employee.roleTitle}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                      <div
                        className={`px-2 py-1 rounded-xl border text-center leading-none ${
                          k.gradeTone === "green"
                            ? "bg-emerald-50 text-emerald-900 border-emerald-200"
                            : k.gradeTone === "blue"
                            ? "bg-blue-50 text-blue-900 border-blue-200"
                            : k.gradeTone === "orange"
                            ? "bg-amber-50 text-amber-900 border-amber-200"
                            : "bg-red-50 text-red-900 border-red-200"
                        }`}
                      >
                        <span className="text-[9px] font-medium opacity-75 ml-0.5">
                          KPI
                        </span>
                        <span className="text-xs font-extrabold tabular-nums">
                          {k.totalScore}
                        </span>
                      </div>
                      {canManage && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditEmployeeModal(k.employee);
                          }}
                          aria-label={`ویرایش ${k.employee.name}`}
                          title="ویرایش مشخصات پرسنل"
                          className="w-7 h-7 rounded-lg border border-[#DCE6D3] bg-[#F7FBF4] flex items-center justify-center text-[#002D1E] hover:bg-white"
                        >
                          <Pencil size={12} />
                        </button>
                      )}
                      <span className="w-7 h-7 rounded-lg border border-[#DCE6D3] bg-[#F7FBF4] flex items-center justify-center text-[#002D1E]">
                        {isExpanded ? (
                          <ChevronUp size={14} />
                        ) : (
                          <ChevronDown size={14} />
                        )}
                      </span>
                    </div>
                  </div>

                  {/* جزئیات پرونده در صورت باز بودن آکاردئون */}
                  {isExpanded && (
                    <div className="p-2.5 sm:p-3 border-t border-[#DCE6D3] bg-[#F7FBF4]/50 space-y-2">
                      <div className="grid grid-cols-3 gap-1.5 text-center">
                        <div className="bg-white border border-[#DCE6D3] rounded-xl py-1.5 px-2">
                          <div className="text-[10px] text-[#445140]">
                            شیفت هفتگی
                          </div>
                          <div className="text-xs font-bold text-[#002D1E] tabular-nums">
                            {k.activeShiftDays} روز
                          </div>
                        </div>
                        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl py-1.5 px-2">
                          <div className="text-[10px] text-emerald-800">
                            تشویق‌ها
                          </div>
                          <div className="text-xs font-bold text-emerald-900 tabular-nums">
                            {k.rewardsCount} مورد (+{k.rewardPoints})
                          </div>
                        </div>
                        <div className="bg-amber-50/70 border border-amber-200 rounded-xl py-1.5 px-2">
                          <div className="text-[10px] text-amber-900">
                            تذکر / اخطار
                          </div>
                          <div className="text-xs font-bold text-amber-950 tabular-nums">
                            {k.noticesCount + k.warningsCount} مورد
                          </div>
                        </div>
                      </div>

                      {empLogs.length === 0 ? (
                        <div className="text-[11px] text-gray-400 py-1.5 text-center bg-white/70 rounded-xl border border-[#DCE6D3]/60">
                          هنوز مورد تشویق یا تذکری در پرونده ثبت نشده است.
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {empLogs.slice(0, 4).map((l) => (
                            <div
                              key={l.id}
                              className={`p-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                                l.kind === "reward"
                                  ? "bg-emerald-50/70 border-emerald-200"
                                  : l.kind === "notice"
                                  ? "bg-amber-50/70 border-amber-200"
                                  : "bg-red-50/70 border-red-200"
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-[#002D1E] leading-snug">
                                  {l.kind === "reward"
                                    ? "🌟 تشویق: "
                                    : l.kind === "notice"
                                    ? "⚠️ تذکر: "
                                    : "🚨 اخطار: "}
                                  {l.category} (
                                  {l.points > 0 ? `+${l.points}` : l.points})
                                </div>
                                {(l.note || l.dateLabel) && (
                                  <div className="text-[10px] sm:text-[11px] text-[#445140]">
                                    {l.note ? `${l.note} · ` : ""}
                                    {l.dateLabel}
                                  </div>
                                )}
                              </div>
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteBehaviorLog(l.id)}
                                  className="w-6 h-6 rounded-lg border border-red-200 bg-white text-red-500 flex items-center justify-center shrink-0"
                                >
                                  <Trash2 size={11} />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => setSelectedDossierEmpId(k.employee.id)}
                        className="w-full py-1.5 rounded-xl bg-white border border-[#DCE6D3] hover:bg-[#F7FBF4] text-[11px] font-bold text-[#002D1E] text-center shadow-2xs"
                      >
                        مشاهده پرونده کامل ({empLogs.length} سابقه ثبت‌شده)
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
          تب ۴: کارنامه و ارزیابی عملکرد KPI (کارت‌های موبایل + جدول دسکتاپ)
      ===================================================================== */}
      {subTab === "kpi" && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {/* آکاردئون ستاره‌های عملکرد دوره */}
            <div className="bg-white border border-emerald-200 rounded-2xl overflow-hidden shadow-2xs">
              <div
                onClick={() => setKpiStarsOpen((v) => !v)}
                className="p-2.5 sm:p-3 bg-emerald-50/60 flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="flex items-center gap-2 text-emerald-950 font-bold text-xs sm:text-sm min-w-0">
                  <span className="w-7 h-7 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0 shadow-2xs">
                    <Award size={14} />
                  </span>
                  <span className="leading-snug">ستاره‌های عملکرد دوره</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-white border border-emerald-200 text-emerald-800 font-bold tabular-nums shrink-0">
                    ۳ نفر برتر
                  </span>
                </div>
                <span className="w-7 h-7 rounded-lg bg-white border border-emerald-200 flex items-center justify-center text-emerald-800 shrink-0">
                  {kpiStarsOpen ? (
                    <ChevronUp size={14} />
                  ) : (
                    <ChevronDown size={14} />
                  )}
                </span>
              </div>
              {kpiStarsOpen && (
                <div className="p-2.5 space-y-1.5 border-t border-emerald-100 bg-white">
                  {kpiList.slice(0, 3).map((k, i) => (
                    <div
                      key={k.employee.id}
                      onClick={() => setSelectedDossierEmpId(k.employee.id)}
                      className="flex items-center justify-between gap-2 bg-emerald-50/50 hover:bg-emerald-50 border border-emerald-200/80 rounded-xl px-2.5 py-2 text-xs cursor-pointer transition"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-6 h-6 rounded-lg bg-emerald-700 text-white font-bold text-[11px] flex items-center justify-center shrink-0 tabular-nums">
                          {i + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-emerald-950 leading-snug">
                            {k.employee.name}
                          </div>
                          <div className="text-[10px] text-emerald-700 truncate">
                            {k.employee.roleTitle}
                          </div>
                        </div>
                      </div>
                      <span className="font-extrabold tabular-nums text-xs px-2 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-900 shrink-0">
                        {k.totalScore} / ۱۰۰
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* آکاردئون موارد نیازمند بررسی (تذکر و اخطار) */}
            <div className="bg-white border border-amber-200 rounded-2xl overflow-hidden shadow-2xs">
              <div
                onClick={() => setKpiReviewOpen((v) => !v)}
                className="p-2.5 sm:p-3 bg-amber-50/60 flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="flex items-center gap-2 text-amber-950 font-bold text-xs sm:text-sm min-w-0">
                  <span className="w-7 h-7 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
                    <ShieldAlert size={14} />
                  </span>
                  <span className="leading-snug">موارد نیازمند بررسی</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-white border border-amber-200 text-amber-900 font-bold tabular-nums shrink-0">
                    {
                      kpiList.filter(
                        (k) =>
                          k.noticesCount > 0 ||
                          k.warningsCount > 0 ||
                          k.totalScore < 75
                      ).length
                    }{" "}
                    مورد
                  </span>
                </div>
                <span className="w-7 h-7 rounded-lg bg-white border border-amber-200 flex items-center justify-center text-amber-800 shrink-0">
                  {kpiReviewOpen ? (
                    <ChevronUp size={14} />
                  ) : (
                    <ChevronDown size={14} />
                  )}
                </span>
              </div>
              {kpiReviewOpen && (
                <div className="p-2.5 space-y-1.5 border-t border-amber-100 bg-white">
                  {kpiList.filter(
                    (k) =>
                      k.noticesCount > 0 ||
                      k.warningsCount > 0 ||
                      k.totalScore < 75
                  ).length === 0 ? (
                    <div className="text-xs text-emerald-700 font-medium py-2.5 text-center bg-emerald-50/40 rounded-xl border border-emerald-100">
                      ✓ در این دوره هیچ تذکر یا اخطاری ثبت نشده است.
                    </div>
                  ) : (
                    kpiList
                      .filter(
                        (k) =>
                          k.noticesCount > 0 ||
                          k.warningsCount > 0 ||
                          k.totalScore < 75
                      )
                      .map((k) => (
                        <div
                          key={k.employee.id}
                          onClick={() => setSelectedDossierEmpId(k.employee.id)}
                          className="flex items-center justify-between gap-2 bg-amber-50/50 border border-amber-200 rounded-xl px-2.5 py-2 text-xs cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-amber-950 leading-snug">
                              {k.employee.name}
                            </div>
                            <div className="text-[10px] text-amber-800 tabular-nums">
                              {k.noticesCount} تذکر · {k.warningsCount} اخطار
                            </div>
                          </div>
                          <span className="font-extrabold tabular-nums text-xs px-2 py-1 rounded-lg bg-white border border-red-200 text-red-700 shrink-0">
                            KPI: {k.totalScore}
                          </span>
                        </div>
                      ))
                  )}
                </div>
              )}
            </div>
          </div>

          {/* کارنامهٔ KPI (کارت‌های تعاملی در موبایل + جدول کامل در دسکتاپ) */}
          <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3 sm:p-4 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#002D1E] text-white flex items-center justify-center shadow-2xs shrink-0">
                  <Award size={15} />
                </div>
                <h2 className="text-xs sm:text-sm font-bold text-[#002D1E] leading-snug">
                  کارنامه ارزیابی عملکرد پرسنل (KPI)
                </h2>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleExportKpiCsv}
                  className="min-h-[32px] px-2.5 py-1 rounded-xl bg-[#002D1E] text-white text-[11px] font-bold flex items-center gap-1 shadow-2xs"
                >
                  <FileSpreadsheet size={13} />
                  <span>خروجی اکسل</span>
                </button>
                <SectionHelpPopover
                  title="فرمول محاسبه امتیاز KPI"
                  tips={[
                    "امتیاز پایه هر پرسنل ۷۵ از ۱۰۰ است.",
                    "انجام وظایف ویژه هفتگی، تکمیل چک‌لیست‌های شب و دریافت تشویق باعث افزایش امتیاز تا سقف ۱۰۰ می‌شود.",
                    "تذکرها و اخطارها از امتیاز کل کسر می‌شوند.",
                  ]}
                />
              </div>
            </div>

            {/* نمای کارت‌های آکاردئونی مخصوص موبایل (بدون نیاز به اسکرول افقی جدول) */}
            <div className="sm:hidden space-y-2">
              {kpiList.map((k, idx) => {
                const isExpanded = expandedKpiIds.has(k.employee.id);
                return (
                  <div
                    key={k.employee.id}
                    className="border border-[#DCE6D3] rounded-xl overflow-hidden bg-[#F7FBF4]/50"
                  >
                    <div
                      onClick={() =>
                        toggleSetItem(setExpandedKpiIds, k.employee.id)
                      }
                      className="p-2.5 bg-white flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-lg font-bold text-[11px] flex items-center justify-center shrink-0 tabular-nums ${
                            idx < 3
                              ? "bg-[#002D1E] text-white"
                              : "bg-[#F7FBF4] border border-[#DCE6D3] text-[#002D1E]"
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-[#002D1E] leading-snug">
                            {k.employee.name}
                          </div>
                          <div className="text-[10px] text-[#445140] truncate">
                            {k.gradeLabel}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="w-16 bg-gray-200 h-1.5 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              k.gradeTone === "green"
                                ? "bg-emerald-600"
                                : k.gradeTone === "blue"
                                ? "bg-[#3F7D4C]"
                                : k.gradeTone === "orange"
                                ? "bg-amber-500"
                                : "bg-red-600"
                            }`}
                            style={{ width: `${k.totalScore}%` }}
                          />
                        </div>
                        <span className="text-xs font-extrabold tabular-nums text-[#002D1E] w-7 text-left">
                          {k.totalScore}
                        </span>
                        <span className="w-6 h-6 rounded-lg border border-[#DCE6D3] bg-[#F7FBF4] flex items-center justify-center text-[#002D1E]">
                          {isExpanded ? (
                            <ChevronUp size={13} />
                          ) : (
                            <ChevronDown size={13} />
                          )}
                        </span>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="p-2.5 border-t border-[#DCE6D3] bg-[#F7FBF4] space-y-2">
                        <div className="grid grid-cols-4 gap-1.5 text-center">
                          <div className="bg-white border border-[#DCE6D3] rounded-lg p-1.5">
                            <div className="text-[9px] text-[#445140]">شیفت</div>
                            <div className="text-xs font-bold tabular-nums text-[#002D1E]">
                              {k.activeShiftDays}
                            </div>
                          </div>
                          <div className="bg-white border border-[#DCE6D3] rounded-lg p-1.5">
                            <div className="text-[9px] text-[#445140]">وظایف</div>
                            <div className="text-xs font-bold tabular-nums text-[#002D1E]">
                              {k.assignedDutiesCount}
                            </div>
                          </div>
                          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-1.5">
                            <div className="text-[9px] text-emerald-800">تشویق</div>
                            <div className="text-xs font-bold tabular-nums text-emerald-900">
                              +{k.rewardPoints}
                            </div>
                          </div>
                          <div className="bg-red-50 border border-red-200 rounded-lg p-1.5">
                            <div className="text-[9px] text-red-800">کسر تذکر</div>
                            <div className="text-xs font-bold tabular-nums text-red-700">
                              {k.penaltyPoints > 0 ? `-${k.penaltyPoints}` : "۰"}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedDossierEmpId(k.employee.id)}
                          className="w-full py-1.5 rounded-lg bg-white border border-[#DCE6D3] text-[11px] font-bold text-[#002D1E] text-center"
                        >
                          باز کردن جزئیات پرونده ←
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* جدول کامل ۸ ستونه مخصوص دسکتاپ */}
            <div className="hidden sm:block overflow-x-auto border border-[#DCE6D3] rounded-2xl">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F7FBF4] text-[#002D1E] border-b border-[#DCE6D3]">
                    <th className="p-2.5 text-right font-bold">رتبه</th>
                    <th className="p-2.5 text-right font-bold">نام پرسنل</th>
                    <th className="p-2.5 text-center font-bold">شیفت</th>
                    <th className="p-2.5 text-center font-bold">وظایف</th>
                    <th className="p-2.5 text-center font-bold">چک‌لیست</th>
                    <th className="p-2.5 text-center font-bold">تشویق</th>
                    <th className="p-2.5 text-center font-bold">کسر تذکر</th>
                    <th className="p-2.5 text-center font-bold">امتیاز KPI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE6D3]">
                  {kpiList.map((k, idx) => (
                    <tr
                      key={k.employee.id}
                      onClick={() => setSelectedDossierEmpId(k.employee.id)}
                      className="hover:bg-[#F7FBF4]/60 cursor-pointer"
                    >
                      <td className="p-2.5 font-bold tabular-nums text-[#002D1E]">
                        {idx + 1}
                      </td>
                      <td className="p-2.5">
                        <div className="font-bold text-[#002D1E]">
                          {k.employee.name}
                        </div>
                        <div className="text-[10px] text-gray-500">
                          {k.employee.roleTitle}
                        </div>
                      </td>
                      <td className="p-2.5 text-center font-bold tabular-nums">
                        {k.activeShiftDays}
                      </td>
                      <td className="p-2.5 text-center font-bold tabular-nums">
                        {k.assignedDutiesCount}
                      </td>
                      <td className="p-2.5 text-center font-bold tabular-nums">
                        {k.checklistsCompleted}
                      </td>
                      <td className="p-2.5 text-center font-bold tabular-nums text-emerald-700">
                        +{k.rewardPoints}
                      </td>
                      <td className="p-2.5 text-center font-bold tabular-nums text-red-600">
                        {k.penaltyPoints > 0 ? `-${k.penaltyPoints}` : "۰"}
                      </td>
                      <td className="p-2.5 text-center">
                        <span className="font-bold tabular-nums text-sm text-[#002D1E]">
                          {k.totalScore}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          تب ۵: محاسبه حقوق، اضافه‌کاری و پاداش متصل به شیفت و KPI
      ===================================================================== */}
      {subTab === "payroll" && canAccessPayroll && (
        <HrPayrollTab
          hrData={hrData}
          brandName={brandName}
          canManage={canManage || identity.role === "accountant"}
          context="hr"
          onOpenInFinance={
            showFinanceDepartment && onOpenFinancePayroll
              ? onOpenFinancePayroll
              : undefined
          }
          onTotalChange={onPayrollTotalChange}
        />
      )}

      {/* =====================================================================
          تب ۶: فرهنگ سازمانی و منشور اخلاقی و کاری (دکمه ویرایش فقط آیکون)
      ===================================================================== */}
      {subTab === "culture" && (
        <div className="space-y-3">
          <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3 sm:p-4 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] text-[#002D1E] shadow-2xs flex items-center justify-center shrink-0">
                  <BookOpen size={16} />
                </div>
                <h2 className="text-xs sm:text-sm font-bold text-[#002D1E] truncate">
                  منشور فرهنگ سازمانی و استانداردهای کاری ({brandName})
                </h2>
              </div>
              {canManage && (
                <button
                  type="button"
                  onClick={() => {
                    const newSec: HrCultureSection = {
                      id: "cul-" + uid(),
                      title: "فصل جدید فرهنگ سازمانی",
                      icon: "shield",
                      bullets: ["بند اول...", "بند دوم..."],
                    };
                    setEditingCultureSec(newSec);
                    setCultureItemsText(newSec.bullets.join("\n"));
                  }}
                  aria-label="افزودن فصل جدید فرهنگ سازمانی"
                  title="افزودن فصل جدید"
                  className="min-h-[34px] px-2.5 py-1 rounded-xl bg-[#002D1E] text-white text-[11px] font-bold flex items-center gap-1 shadow-2xs shrink-0"
                >
                  <Plus size={14} />
                  <span>فصل جدید</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(hrData.cultureSections || []).map((sec) => (
                <div
                  key={sec.id}
                  className="border border-[#DCE6D3] rounded-2xl p-3.5 bg-[#F7FBF4] flex flex-col justify-between gap-3 shadow-2xs"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#DCE6D3]">
                      <div className="flex items-center gap-2 font-bold text-xs sm:text-sm text-[#002D1E]">
                        <span className="w-7 h-7 rounded-lg bg-white border border-[#DCE6D3] shadow-2xs flex items-center justify-center shrink-0">
                          {sec.icon === "heart" && (
                            <Heart size={14} className="text-red-600" />
                          )}
                          {sec.icon === "shield" && (
                            <ShieldCheck
                              size={14}
                              className="text-emerald-700"
                            />
                          )}
                          {sec.icon === "sparkles" && (
                            <Sparkles size={14} className="text-amber-600" />
                          )}
                          {sec.icon === "award" && (
                            <Star size={14} className="text-blue-700" />
                          )}
                        </span>
                        <span>{sec.title}</span>
                      </div>
                      {canManage && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCultureSec(sec);
                              setCultureItemsText(
                                (sec.bullets || []).join("\n")
                              );
                            }}
                            className="w-7 h-7 rounded-lg border border-[#DCE6D3] bg-white hover:bg-gray-50 flex items-center justify-center text-[#002D1E] shadow-2xs"
                            aria-label={`ویرایش ${sec.title}`}
                            title="ویرایش فصل"
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCultureSection(sec.id)}
                            className="w-7 h-7 rounded-lg border border-red-200 bg-white hover:bg-red-50 flex items-center justify-center text-red-600 shadow-2xs"
                            aria-label={`حذف ${sec.title}`}
                            title="حذف فصل"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      )}
                    </div>

                    <ul className="space-y-2 text-xs text-[#002D1E] leading-6 pr-4 list-disc">
                      {(sec.bullets || []).map((item: string, i: number) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          مودال ۱: تنظیم دستی ساعت شیفت (از ساعت ... تا ساعت ...) و وظایف روزانه
      ===================================================================== */}
      {editingCell && (
        <HrModal
          title={`تنظیم شیفت و وظایف — ${editingCell.employeeName} (${editingCell.dayLabel})`}
          onClose={() => setEditingCell(null)}
        >
          <div className="space-y-3.5">
            {/* انتخاب وضعیت حضور یا مرخصی */}
            <div className="grid grid-cols-2 gap-2 bg-[#F7FBF4] p-1 rounded-xl border border-[#DCE6D3]">
              <button
                type="button"
                onClick={() =>
                  setEditingCell({ ...editingCell, isOff: false })
                }
                className={`py-2 rounded-lg text-xs font-bold transition ${
                  !editingCell.isOff
                    ? "bg-[#002D1E] text-white shadow-2xs"
                    : "text-[#445140]"
                }`}
              >
                حاضر در شیفت
              </button>
              <button
                type="button"
                onClick={() => setEditingCell({ ...editingCell, isOff: true })}
                className={`py-2 rounded-lg text-xs font-bold transition ${
                  editingCell.isOff
                    ? "bg-red-600 text-white shadow-2xs"
                    : "text-[#445140]"
                }`}
              >
                مرخصی / OFF
              </button>
            </div>

            {/* انتخاب دستی ساعت شروع و پایان شیفت (از ساعت ... تا ساعت ...) */}
            {!editingCell.isOff && (
              <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-2xl p-3 space-y-2.5">
                <div className="text-xs font-bold text-[#002D1E]">
                  تعیین دستی ساعت کار (از ساعت ... تا ساعت ...):
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-[#445140] mb-1">
                      از ساعت (شروع شیفت):
                    </label>
                    <input
                      list="boteh-hour-list"
                      value={editingCell.fromHour}
                      onChange={(e) =>
                        setEditingCell({
                          ...editingCell,
                          fromHour: e.target.value,
                        })
                      }
                      placeholder="مثلاً: ۸ یا ۷:۳۰ یا ۱۶"
                      className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs font-bold tabular-nums bg-white text-center text-[#002D1E]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#445140] mb-1">
                      تا ساعت (پایان شیفت):
                    </label>
                    <input
                      list="boteh-hour-list"
                      value={editingCell.toHour}
                      onChange={(e) =>
                        setEditingCell({
                          ...editingCell,
                          toHour: e.target.value,
                        })
                      }
                      placeholder="مثلاً: ۱۶ یا ۲۴ یا ۱"
                      className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs font-bold tabular-nums bg-white text-center text-[#002D1E]"
                    />
                  </div>
                </div>
                <datalist id="boteh-hour-list">
                  {MANUAL_HOUR_OPTIONS.map((h) => (
                    <option key={h} value={h} />
                  ))}
                </datalist>
                <div className="text-[11px] text-[#3F7D4C] font-bold text-center">
                  نمایش در برنامه: ساعت {editingCell.fromHour || "—"} تا{" "}
                  {editingCell.toHour || "—"}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#002D1E] mb-1.5">
                وظایف روزانهٔ محول‌شده در این روز:
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(hrData.dutySymbols || []).map((sym) => {
                  const selected = editingCell.duties.includes(sym.id);
                  return (
                    <button
                      key={sym.id}
                      type="button"
                      onClick={() => {
                        const next = selected
                          ? editingCell.duties.filter((id) => id !== sym.id)
                          : [...editingCell.duties, sym.id];
                        setEditingCell({ ...editingCell, duties: next });
                      }}
                      className={`p-2 rounded-xl border text-xs flex items-center justify-between gap-2 transition ${
                        selected
                          ? "bg-[#002D1E] text-white border-[#002D1E] font-bold shadow-2xs"
                          : "bg-white text-[#002D1E] border-[#DCE6D3]"
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        {renderDutyIcon(sym.iconKey, 13)}
                        <span className="truncate">{sym.label}</span>
                      </span>
                      {selected && <Check size={14} className="shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#002D1E] mb-1">
                یادداشت روز (اختیاری):
              </label>
              <input
                value={editingCell.note}
                onChange={(e) =>
                  setEditingCell({ ...editingCell, note: e.target.value })
                }
                placeholder="مثلاً: جابه‌جایی شیفت با همکار..."
                className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <button
              type="button"
              onClick={handleSaveCell}
              className="w-full min-h-[42px] bg-[#002D1E] text-white rounded-xl py-2.5 text-sm font-bold shadow-sm"
            >
              ذخیره شیفت و وظایف
            </button>
          </div>
        </HrModal>
      )}

      {/* =====================================================================
          مودال ۲: تعریف پرسنل جدید / ویرایش مشخصات پرسنل (با ساعت دستی از ... تا ...)
      ===================================================================== */}
      {empModalOpen && (
        <HrModal
          title={
            editingEmployee
              ? `ویرایش مشخصات — ${editingEmployee.name}`
              : "تعریف پرسنل و کاربر جدید"
          }
          onClose={() => {
            setEmpModalOpen(false);
            setEditingEmployee(null);
          }}
        >
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-[#002D1E] mb-1">
                نام و نام خانوادگی پرسنل:
              </label>
              <input
                value={empForm.name}
                onChange={(e) =>
                  setEmpForm({ ...empForm, name: e.target.value })
                }
                placeholder="مثلاً: آقا رضا یا خانم محمدی"
                className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs font-bold"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-[#002D1E] mb-1">
                  سمت / مسئولیت در فروشگاه:
                </label>
                <input
                  value={empForm.roleTitle}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, roleTitle: e.target.value })
                  }
                  placeholder="مثلاً: بار سرد و اسکوپ‌زن"
                  className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#002D1E] mb-1">
                  کد پرسنلی / کد کاربری:
                </label>
                <input
                  value={empForm.personnelCode}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, personnelCode: e.target.value })
                  }
                  placeholder="مثلاً: 225"
                  className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs font-bold tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#002D1E] mb-1">
                شماره موبایل (اختیاری):
              </label>
              <input
                value={empForm.phone}
                onChange={(e) =>
                  setEmpForm({ ...empForm, phone: e.target.value })
                }
                placeholder="0912xxxxxxx"
                className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs tabular-nums"
              />
            </div>

            {!editingEmployee && (
              <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-2xl p-3 space-y-2">
                <div className="text-xs font-bold text-[#002D1E]">
                  ساعت کار پیش‌فرض روزانه (انتخاب دستی):
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-[#445140] mb-1">
                      از ساعت:
                    </label>
                    <input
                      value={empForm.fromHourDefault}
                      onChange={(e) =>
                        setEmpForm({
                          ...empForm,
                          fromHourDefault: e.target.value,
                        })
                      }
                      placeholder="مثلاً: ۱۶"
                      className="w-full border border-[#DCE6D3] rounded-xl px-2.5 py-1.5 text-xs font-bold text-center bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#445140] mb-1">
                      تا ساعت:
                    </label>
                    <input
                      value={empForm.toHourDefault}
                      onChange={(e) =>
                        setEmpForm({
                          ...empForm,
                          toHourDefault: e.target.value,
                        })
                      }
                      placeholder="مثلاً: ۱"
                      className="w-full border border-[#DCE6D3] rounded-xl px-2.5 py-1.5 text-xs font-bold text-center bg-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {!editingEmployee && onCreateSystemUser && (
              <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-2xl p-3 space-y-2.5">
                <label className="flex items-center gap-2 text-xs font-bold text-[#002D1E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={empForm.alsoCreateSystemUser}
                    onChange={(e) =>
                      setEmpForm({
                        ...empForm,
                        alsoCreateSystemUser: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded accent-[#002D1E]"
                  />
                  <span>
                    ساخت هم‌زمان حساب کاربری ورود به سامانه برای این پرسنل
                  </span>
                </label>

                {empForm.alsoCreateSystemUser && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="block text-[11px] font-bold text-[#445140] mb-1">
                        سطح دسترسی:
                      </label>
                      <select
                        value={empForm.systemRole}
                        onChange={(e) =>
                          setEmpForm({ ...empForm, systemRole: e.target.value })
                        }
                        className="w-full border border-[#DCE6D3] rounded-xl px-2.5 py-1.5 text-xs bg-white"
                      >
                        <option value="staff">کارمند شعبه</option>
                        {identity.role === "ceo" && (
                          <option value="branch_manager">سرپرست شعبه</option>
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#445140] mb-1">
                        رمز عبور اولیه (حداقل ۶ کاراکتر):
                      </label>
                      <input
                        type="text"
                        value={empForm.tempPassword}
                        onChange={(e) =>
                          setEmpForm({
                            ...empForm,
                            tempPassword: e.target.value,
                          })
                        }
                        placeholder="مثلاً: 123456"
                        className="w-full border border-[#DCE6D3] rounded-xl px-2.5 py-1.5 text-xs tabular-nums bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleSaveEmployee}
              className="w-full min-h-[42px] bg-[#002D1E] text-white rounded-xl py-2.5 text-sm font-bold shadow-sm"
            >
              {editingEmployee
                ? "ذخیره تغییرات پرسنل"
                : "ثبت و افزودن به لیست پرسنل"}
            </button>
          </div>
        </HrModal>
      )}

      {/* =====================================================================
          مودال ۲-ب: مدیریت جامع لیست پرسنل
      ===================================================================== */}
      {personnelListModalOpen && (
        <HrModal
          title={`مدیریت لیست پرسنل و کاربران (${
            hrData.employees?.length || 0
          } نفر)`}
          onClose={() => setPersonnelListModalOpen(false)}
          wide
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F7FBF4] border border-[#DCE6D3] rounded-2xl p-3">
              <div className="text-xs font-bold text-[#002D1E]">
                تعریف پرسنل جدید یا همگام‌سازی با کاربران سامانه
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {systemUsers.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSyncFromSystemUsers}
                    className="min-h-[34px] px-2.5 py-1.5 rounded-xl border border-[#DCE6D3] bg-white hover:bg-gray-50 text-[11px] font-bold text-[#002D1E] flex items-center gap-1 shadow-2xs"
                  >
                    <RefreshCw size={12} className="text-[#3F7D4C]" />
                    <span>همگام‌سازی کاربران</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPersonnelListModalOpen(false);
                    openAddEmployeeModal();
                  }}
                  className="min-h-[34px] px-3 py-1.5 rounded-xl bg-[#002D1E] text-white text-[11px] font-bold flex items-center gap-1 shadow-2xs"
                >
                  <UserPlus size={13} />
                  <span>+ پرسنل جدید</span>
                </button>
              </div>
            </div>

            <div className="divide-y divide-[#DCE6D3] border border-[#DCE6D3] rounded-2xl max-h-96 overflow-y-auto">
              {(hrData.employees || []).map((emp) => (
                <div
                  key={emp.id}
                  className="p-3 flex items-center justify-between gap-2 bg-white hover:bg-[#F7FBF4]/50"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${
                        emp.active === false
                          ? "bg-gray-100 text-gray-400"
                          : "bg-[#002D1E] text-white"
                      }`}
                    >
                      {emp.name
                        .replace("آقا ", "")
                        .replace("خانم ", "")
                        .slice(0, 2)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-xs font-bold truncate ${
                            emp.active === false
                              ? "line-through text-gray-400"
                              : "text-[#002D1E]"
                          }`}
                        >
                          {emp.name}
                        </span>
                        {emp.personnelCode && (
                          <span className="text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-md bg-[#F7FBF4] border border-[#DCE6D3] text-[#445140]">
                            کد {emp.personnelCode}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#445140] truncate">
                        {emp.roleTitle}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPersonnelListModalOpen(false);
                        openEditEmployeeModal(emp);
                      }}
                      aria-label={`ویرایش ${emp.name}`}
                      title="ویرایش"
                      className="w-7 h-7 rounded-lg border border-[#DCE6D3] bg-[#F7FBF4] text-[#002D1E] flex items-center justify-center"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleEmployeeActive(emp)}
                      className={`px-2 py-1 rounded-lg border text-[10px] font-bold ${
                        emp.active === false
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                          : "border-amber-200 bg-amber-50 text-amber-800"
                      }`}
                    >
                      {emp.active === false ? "فعال" : "غیرفعال"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteEmployee(emp.id)}
                      aria-label={`حذف ${emp.name}`}
                      title="حذف کامل"
                      className="w-7 h-7 rounded-lg border border-red-200 bg-red-50 text-red-600 flex items-center justify-center"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </HrModal>
      )}

      {/* =====================================================================
          مودال ۳: تعریف و ویرایش تگ‌های رنگی وظایف روزانه
      ===================================================================== */}
      {symbolsModalOpen && (
        <HrModal
          title="شخصی‌سازی عنوان برنامه و تگ‌های وظایف روزانه"
          onClose={() => setSymbolsModalOpen(false)}
          wide
        >
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-[#002D1E] mb-1">
                عنوان بالای برنامهٔ شیفت:
              </label>
              <input
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#002D1E] mb-1.5">
                تگ‌های وظایف فعلی:
              </label>
              <div className="space-y-2 max-h-60 overflow-y-auto border border-[#DCE6D3] rounded-2xl p-2.5 bg-[#F7FBF4]">
                {symbolsDraft.map((sym, idx) => (
                  <div
                    key={sym.id}
                    className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-xl border border-[#DCE6D3]"
                  >
                    <DutyBadge duty={sym} size="sm" />
                    <input
                      value={sym.label}
                      onChange={(e) => {
                        const next = [...symbolsDraft];
                        next[idx] = {
                          ...sym,
                          label: e.target.value,
                          shortLabel: e.target.value,
                        };
                        setSymbolsDraft(next);
                      }}
                      className="flex-1 min-w-[120px] border border-[#DCE6D3] rounded-lg px-2.5 py-1 text-xs font-bold"
                      placeholder="عنوان وظیفه"
                    />
                    <select
                      value={sym.iconKey || "sparkles"}
                      onChange={(e) => {
                        const next = [...symbolsDraft];
                        next[idx] = {
                          ...sym,
                          iconKey: e.target.value as DutyIconKey,
                        };
                        setSymbolsDraft(next);
                      }}
                      className="border border-[#DCE6D3] rounded-lg px-2 py-1 text-[11px] bg-white"
                    >
                      {DUTY_ICON_OPTIONS.map((ic) => (
                        <option key={ic.key} value={ic.key}>
                          آیکون: {ic.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setSymbolsDraft(
                          symbolsDraft.filter((s) => s.id !== sym.id)
                        )
                      }
                      className="w-7 h-7 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 flex items-center justify-center"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-2xl p-3 space-y-2.5">
              <div className="text-xs font-bold text-[#002D1E]">
                افزودن تگ وظیفهٔ روزانه جدید:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  value={newSymbol.label}
                  onChange={(e) =>
                    setNewSymbol({
                      ...newSymbol,
                      label: e.target.value,
                      shortLabel: e.target.value,
                    })
                  }
                  placeholder="عنوان وظیفه (مثلاً: نظافت بار گرم)"
                  className="border border-[#DCE6D3] rounded-xl px-2.5 py-2 text-xs bg-white font-bold"
                />
                <select
                  value={newSymbol.iconKey}
                  onChange={(e) =>
                    setNewSymbol({
                      ...newSymbol,
                      iconKey: e.target.value as DutyIconKey,
                    })
                  }
                  className="border border-[#DCE6D3] rounded-xl px-2.5 py-2 text-xs bg-white"
                >
                  {DUTY_ICON_OPTIONS.map((ic) => (
                    <option key={ic.key} value={ic.key}>
                      آیکون: {ic.label}
                    </option>
                  ))}
                </select>
                <select
                  value={newSymbol.themeId}
                  onChange={(e) =>
                    setNewSymbol({ ...newSymbol, themeId: e.target.value })
                  }
                  className="border border-[#DCE6D3] rounded-xl px-2.5 py-2 text-xs bg-white"
                >
                  {DUTY_COLOR_THEMES.map((th) => (
                    <option key={th.id} value={th.id}>
                      رنگ: {th.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={handleAddDutySymbol}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#3F7D4C] text-white text-xs font-bold flex items-center gap-1"
              >
                <Plus size={14} />
                <span>افزودن تگ وظیفه</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleSaveSymbolsAndTitle}
              className="w-full min-h-[42px] bg-[#002D1E] text-white rounded-xl py-2.5 text-sm font-bold"
            >
              ذخیره تغییرات
            </button>
          </div>
        </HrModal>
      )}

      {/* =====================================================================
          مودال ۴: ویرایش طبقات و آیتم‌های چک‌لیست شب
      ===================================================================== */}
      {editChecklistModal && (
        <HrModal
          title="شخصی‌سازی طبقات و آیتم‌های چک‌لیست شب"
          onClose={() => setEditChecklistModal(false)}
          wide
        >
          <div className="space-y-3">
            <div className="flex gap-2">
              <input
                value={newSectionTitle}
                onChange={(e) => setNewSectionTitle(e.target.value)}
                placeholder="نام طبقه یا بخش جدید (مثلاً: تراس یا انبار سرد)"
                className="flex-1 border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newSectionTitle.trim()) return;
                  setChecklistDraft([
                    ...checklistDraft,
                    {
                      id: "sec-" + uid(),
                      title: newSectionTitle.trim(),
                      items: [],
                    },
                  ]);
                  setNewSectionTitle("");
                }}
                className="px-3 py-2 rounded-xl bg-[#002D1E] text-white text-xs font-bold flex items-center gap-1"
              >
                <Plus size={14} /> افزودن بخش
              </button>
            </div>

            <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
              {checklistDraft.map((sec, sIdx) => (
                <div
                  key={sec.id}
                  className="border border-[#DCE6D3] rounded-2xl p-3 bg-[#F7FBF4] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      value={sec.title}
                      onChange={(e) => {
                        const next = [...checklistDraft];
                        next[sIdx] = { ...sec, title: e.target.value };
                        setChecklistDraft(next);
                      }}
                      className="flex-1 border border-[#DCE6D3] rounded-lg px-2.5 py-1 text-xs font-bold bg-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setChecklistDraft(
                          checklistDraft.filter((_, i) => i !== sIdx)
                        )
                      }
                      className="w-7 h-7 rounded-lg border border-red-200 bg-white text-red-600 flex items-center justify-center"
                      title="حذف بخش"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  <div className="space-y-1">
                    {(sec.items || []).map((it, iIdx) => (
                      <div
                        key={it.id}
                        className="flex items-center justify-between gap-2 bg-white p-1.5 rounded-lg border border-[#DCE6D3] text-xs"
                      >
                        <span className="truncate flex-1">{it.text}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <label className="text-[10px] flex items-center gap-1 text-red-700 cursor-pointer font-bold">
                            <input
                              type="checkbox"
                              checked={!!it.critical}
                              onChange={(e) => {
                                const next = [...checklistDraft];
                                const items = [...(sec.items || [])];
                                items[iIdx] = {
                                  ...it,
                                  critical: e.target.checked,
                                };
                                next[sIdx] = { ...sec, items };
                                setChecklistDraft(next);
                              }}
                            />
                            حیاتی
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...checklistDraft];
                              next[sIdx] = {
                                ...sec,
                                items: sec.items.filter((_, j) => j !== iIdx),
                              };
                              setChecklistDraft(next);
                            }}
                            className="text-red-500 p-1"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      value={newItemTexts[sec.id] || ""}
                      onChange={(e) =>
                        setNewItemTexts({
                          ...newItemTexts,
                          [sec.id]: e.target.value,
                        })
                      }
                      placeholder="مورد جدید برای این طبقه..."
                      className="flex-1 border border-[#DCE6D3] rounded-lg px-2.5 py-1 text-xs bg-white"
                    />
                    <label className="text-[10px] flex items-center gap-1 text-red-700 bg-white px-2 py-1 rounded-lg border border-[#DCE6D3] font-bold">
                      <input
                        type="checkbox"
                        checked={!!newItemCritical[sec.id]}
                        onChange={(e) =>
                          setNewItemCritical({
                            ...newItemCritical,
                            [sec.id]: e.target.checked,
                          })
                        }
                      />
                      حیاتی
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const txt = (newItemTexts[sec.id] || "").trim();
                        if (!txt) return;
                        const next = [...checklistDraft];
                        next[sIdx] = {
                          ...sec,
                          items: [
                            ...(sec.items || []),
                            {
                              id: "it-" + uid(),
                              text: txt,
                              critical: !!newItemCritical[sec.id],
                            },
                          ],
                        };
                        setChecklistDraft(next);
                        setNewItemTexts({ ...newItemTexts, [sec.id]: "" });
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#3F7D4C] text-white text-xs font-bold"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleSaveCustomChecklist}
              className="w-full min-h-[42px] bg-[#002D1E] text-white rounded-xl py-2.5 text-sm font-bold"
            >
              ذخیره ساختار چک‌لیست
            </button>
          </div>
        </HrModal>
      )}

      {/* =====================================================================
          مودال ۵: مشاهده پروندهٔ کامل یک پرسنل
      ===================================================================== */}
      {selectedDossierKpi && (
        <HrModal
          title={`پرونده پرسنلی و کارنامه — ${selectedDossierKpi.employee.name}`}
          onClose={() => setSelectedDossierEmpId(null)}
          wide
        >
          <div className="space-y-3">
            <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-sm text-[#002D1E]">
                  {selectedDossierKpi.employee.name}
                </div>
                <div className="text-xs text-[#445140]">
                  {selectedDossierKpi.employee.roleTitle} · کد پرسنلی:{" "}
                  {selectedDossierKpi.employee.personnelCode || "—"}
                </div>
              </div>
              <div className="text-left">
                <div className="text-base font-bold tabular-nums text-[#002D1E]">
                  امتیاز KPI: {selectedDossierKpi.totalScore} / ۱۰۰
                </div>
                <div className="text-xs text-[#3F7D4C] font-bold">
                  {selectedDossierKpi.gradeLabel}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="border border-[#DCE6D3] rounded-xl p-2 bg-white">
                <div className="text-[11px] text-gray-500">شیفت هفتگی</div>
                <div className="font-bold tabular-nums text-sm text-[#002D1E]">
                  {selectedDossierKpi.activeShiftDays} روز
                </div>
              </div>
              <div className="border border-emerald-200 rounded-xl p-2 bg-emerald-50/50">
                <div className="text-[11px] text-emerald-800">مجموع تشویق</div>
                <div className="font-bold tabular-nums text-sm text-emerald-900">
                  +{selectedDossierKpi.rewardPoints} امتیاز
                </div>
              </div>
              <div className="border border-red-200 rounded-xl p-2 bg-red-50/50">
                <div className="text-[11px] text-red-800">کسر تذکر/اخطار</div>
                <div className="font-bold tabular-nums text-sm text-red-900">
                  -{selectedDossierKpi.penaltyPoints} امتیاز
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-[#002D1E]">
                تاریخچهٔ تشویق‌ها، تذکرها و اخطارها:
              </div>
              {(hrData.behaviorLogs || []).filter(
                (l) =>
                  l.employeeId === selectedDossierKpi.employee.id ||
                  l.employeeName === selectedDossierKpi.employee.name
              ).length === 0 ? (
                <div className="text-xs text-gray-400 py-4 text-center border border-[#DCE6D3] rounded-xl">
                  هنوز موردی در پروندهٔ این پرسنل ثبت نشده است.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-64 overflow-y-auto">
                  {(hrData.behaviorLogs || [])
                    .filter(
                      (l) =>
                        l.employeeId === selectedDossierKpi.employee.id ||
                        l.employeeName === selectedDossierKpi.employee.name
                    )
                    .map((l) => (
                      <div
                        key={l.id}
                        className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                          l.kind === "reward"
                            ? "bg-emerald-50/60 border-emerald-200"
                            : l.kind === "notice"
                            ? "bg-amber-50/60 border-amber-200"
                            : "bg-red-50/60 border-red-200"
                        }`}
                      >
                        <div className="space-y-0.5">
                          <div className="font-bold text-[#002D1E]">
                            {l.kind === "reward"
                              ? "🌟 تشویق: "
                              : l.kind === "notice"
                              ? "⚠️ تذکر: "
                              : "🚨 اخطار: "}
                            {l.category} (
                            {l.points > 0 ? `+${l.points}` : l.points} امتیاز)
                          </div>
                          <div className="text-[11px] text-[#445140]">
                            {l.note}
                          </div>
                          <div className="text-[10px] text-gray-500">
                            {l.dateLabel} · ثبت توسط: {l.recordedBy}
                          </div>
                        </div>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => handleDeleteBehaviorLog(l.id)}
                            className="text-red-500 p-1 hover:bg-red-100 rounded-lg"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </HrModal>
      )}

      {/* =====================================================================
          مودال ۶: ویرایش فصل‌های فرهنگ سازمانی
      ===================================================================== */}
      {editingCultureSec && (
        <HrModal
          title="ویرایش فصل فرهنگ سازمانی"
          onClose={() => setEditingCultureSec(null)}
        >
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-[#002D1E] mb-1">
                عنوان فصل:
              </label>
              <input
                value={editingCultureSec.title}
                onChange={(e) =>
                  setEditingCultureSec({
                    ...editingCultureSec,
                    title: e.target.value,
                  })
                }
                className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#002D1E] mb-1">
                بندها و استانداردهای این فصل (هر خط یک مورد):
              </label>
              <textarea
                rows={6}
                value={cultureItemsText}
                onChange={(e) => setCultureItemsText(e.target.value)}
                className="w-full border border-[#DCE6D3] rounded-xl p-3 text-xs leading-6"
              />
            </div>
            <button
              type="button"
              onClick={handleSaveCultureSection}
              className="w-full min-h-[42px] bg-[#002D1E] text-white rounded-xl py-2.5 text-sm font-bold"
            >
              ذخیره در منشور فرهنگ سازمانی
            </button>
          </div>
        </HrModal>
      )}

      {/* =====================================================================
          مودال ۷: ویرایش و افزودن علت‌های تشویق، تذکر و اخطار
      ===================================================================== */}
      {reasonsModalOpen && (
        <HrModal
          title="ویرایش و افزودن علت‌های تشویق، تذکر و اخطار"
          onClose={() => setReasonsModalOpen(false)}
          wide
        >
          <div className="space-y-3">
            {/* تب‌های انتخاب نوع علت */}
            <div className="grid grid-cols-3 gap-1.5 bg-[#F7FBF4] p-1 rounded-xl border border-[#DCE6D3]">
              {[
                {
                  id: "reward" as HrLogKind,
                  label: "تشویق مثبت (+)",
                  activeClass: "bg-emerald-700 text-white shadow-2xs",
                  defaultPts: 6,
                },
                {
                  id: "notice" as HrLogKind,
                  label: "تذکر خطای کاری (-)",
                  activeClass: "bg-amber-600 text-white shadow-2xs",
                  defaultPts: 3,
                },
                {
                  id: "warning" as HrLogKind,
                  label: "اخطار انضباطی (-)",
                  activeClass: "bg-red-700 text-white shadow-2xs",
                  defaultPts: 12,
                },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setReasonsModalTab(t.id);
                    setNewReasonPoints(t.defaultPts);
                  }}
                  className={`py-2 px-2 rounded-lg text-[11px] sm:text-xs font-bold transition ${
                    reasonsModalTab === t.id
                      ? t.activeClass
                      : "text-[#445140] hover:bg-white"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* افزودن علت جدید */}
            <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl p-2.5 space-y-2">
              <div className="text-[11px] font-bold text-[#002D1E]">
                افزودن علت جدید به لیست{" "}
                {reasonsModalTab === "reward"
                  ? "تشویق‌ها"
                  : reasonsModalTab === "notice"
                  ? "تذکرها"
                  : "اخطارها"}
                :
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={newReasonLabel}
                  onChange={(e) => setNewReasonLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddReasonToDraft();
                    }
                  }}
                  placeholder="عنوان علت جدید (مثلاً: نظافت عالی، تأخیر در شیفت و...)"
                  className="flex-1 border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs bg-white text-[#002D1E]"
                />
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 bg-white border border-[#DCE6D3] rounded-xl px-2.5 py-1.5">
                    <span className="text-[11px] text-[#445140] whitespace-nowrap">
                      امتیاز:
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={newReasonPoints}
                      onChange={(e) =>
                        setNewReasonPoints(
                          Math.max(1, Number(e.target.value) || 1)
                        )
                      }
                      className="w-12 text-center text-xs font-bold tabular-nums text-[#002D1E] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddReasonToDraft}
                    aria-label="افزودن علت جدید"
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#002D1E] text-white text-xs font-bold flex items-center gap-1 shrink-0 shadow-2xs"
                  >
                    <Plus size={14} />
                    <span>افزودن</span>
                  </button>
                </div>
              </div>
            </div>

            {/* فهرست علت‌های فعلی با امکان ویرایش درجا یا حذف */}
            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
              {reasonsDraft[reasonsModalTab].map((cat, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-1.5 bg-white border border-[#DCE6D3] rounded-xl p-2"
                >
                  <input
                    value={cat.label}
                    onChange={(e) => {
                      const val = e.target.value;
                      setReasonsDraft((prev) => ({
                        ...prev,
                        [reasonsModalTab]: prev[reasonsModalTab].map((c, i) =>
                          i === idx ? { ...c, label: val } : c
                        ),
                      }));
                    }}
                    aria-label={`عنوان علت ${idx + 1}`}
                    className="flex-1 border border-[#DCE6D3] rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#002D1E] bg-[#F7FBF4]/50 focus:bg-white"
                  />
                  <div className="flex items-center gap-1 bg-[#F7FBF4] border border-[#DCE6D3] rounded-lg px-2 py-1 shrink-0">
                    <span className="text-[10px] font-bold text-[#445140]">
                      {reasonsModalTab === "reward" ? "+" : "-"}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={Math.abs(cat.points)}
                      onChange={(e) => {
                        const pts = Math.max(1, Number(e.target.value) || 1);
                        setReasonsDraft((prev) => ({
                          ...prev,
                          [reasonsModalTab]: prev[reasonsModalTab].map((c, i) =>
                            i === idx ? { ...c, points: pts } : c
                          ),
                        }));
                      }}
                      aria-label={`امتیاز علت ${idx + 1}`}
                      className="w-10 text-center text-xs font-bold tabular-nums text-[#002D1E] bg-transparent focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setReasonsDraft((prev) => ({
                        ...prev,
                        [reasonsModalTab]: prev[reasonsModalTab].filter(
                          (_, i) => i !== idx
                        ),
                      }))
                    }
                    aria-label="حذف علت"
                    title="حذف این علت"
                    className="w-7 h-7 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 flex items-center justify-center shrink-0"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleSaveReasonsModal}
              className="w-full min-h-[42px] bg-[#002D1E] text-white rounded-xl py-2.5 text-sm font-bold shadow-2xs"
            >
              ذخیره تغییرات علت‌ها
            </button>
          </div>
        </HrModal>
      )}
      </div>
    </div>
  );
}
export default HrDepartment;
