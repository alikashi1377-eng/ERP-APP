/**
 * ماژول منطق و داده‌های پیش‌فرض دپارتمان «منابع انسانی و ارزیابی عملکرد (HR & KPI)»
 * طراحی‌شده بر اساس تختهٔ برنامهٔ کاری واقعی فروشگاه بستنی بوته و چک‌لیست ۵ طبقهٔ پایان شیفت شب
 * کاملاً قابل ویرایش و شخصی‌سازی برای بوته و هر کسب‌وکار دیگر (ERP White-Label)
 */

export type DayOfWeekKey =
  | "sat"
  | "sun"
  | "mon"
  | "tue"
  | "wed"
  | "thu"
  | "fri";

export const DAYS_OF_WEEK: Array<{ key: DayOfWeekKey; label: string }> = [
  { key: "sat", label: "شنبه" },
  { key: "sun", label: "یکشنبه" },
  { key: "mon", label: "دوشنبه" },
  { key: "tue", label: "سه‌شنبه" },
  { key: "wed", label: "چهارشنبه" },
  { key: "thu", label: "پنجشنبه" },
  { key: "fri", label: "جمعه" },
];

export type DutyIconKey =
  | "bath"
  | "mop"
  | "elevator"
  | "waste"
  | "inventory"
  | "vitrine"
  | "coffee"
  | "shield"
  | "sparkles";

export interface HrDutySymbol {
  id: string;
  symbol: string; // برای سازگاری با نسخه‌های قبلی
  iconKey?: DutyIconKey;
  label: string;
  shortLabel?: string;
  color: string;
  bgColor?: string;
  borderColor?: string;
  linkedInventoryAction?: "inventory" | "waste";
}

export interface HrEmployee {
  id: string;
  name: string;
  roleTitle: string;
  location: string;
  phone?: string;
  personnelCode?: string;
  joinedAt?: string;
  baseNote?: string;
  active: boolean;
}

export interface HrScheduleCell {
  shift: string; // مثلاً "16-1", "8-16", "7:30-16", "15-24", "off"
  duties: string[]; // آرایه‌ای از HrDutySymbol.id
  note?: string;
}

export type HrWeeklySchedule = Record<
  string, // employeeId
  Record<DayOfWeekKey, HrScheduleCell>
>;

export interface HrChecklistItem {
  id: string;
  text: string;
  critical?: boolean;
}

export interface HrChecklistSection {
  id: string;
  title: string;
  subtitle?: string;
  defaultAssigneeId?: string;
  items: HrChecklistItem[];
}

export interface HrChecklistSubmission {
  id: string;
  dateLabel: string;
  createdAtMs: number;
  location: string;
  submittedBy: string;
  responsibleEmployeeId: string;
  responsibleEmployeeName: string;
  sectionAssignees?: Record<string, string>; // sectionId -> employeeName
  checkedItemIds: string[];
  totalItems: number;
  completionPercent: number;
  missingCriticalCount: number;
  note?: string;
  supervisorStatus?: "pending" | "approved" | "issue_logged";
  supervisorBy?: string;
  supervisorNote?: string;
}

export type HrLogKind = "reward" | "notice" | "warning";

export interface HrBehaviorLog {
  id: string;
  employeeId: string;
  employeeName: string;
  kind: HrLogKind;
  category: string;
  points: number; // مثبت برای تشویق، منفی برای تذکر و اخطار
  note: string;
  dateLabel: string;
  createdAtMs: number;
  recordedBy: string;
  location: string;
}

export interface HrCultureSection {
  id: string;
  title: string;
  icon: "heart" | "shield" | "sparkles" | "award";
  bullets: string[];
}

export interface HrReasonCategory {
  label: string;
  points: number;
}

export interface HrStateData {
  scheduleTitle: string;
  dutySymbols: HrDutySymbol[];
  employees: HrEmployee[];
  schedule: HrWeeklySchedule;
  checklistSections: HrChecklistSection[];
  checklistSubmissions: HrChecklistSubmission[];
  behaviorLogs: HrBehaviorLog[];
  cultureSections: HrCultureSection[];
  rewardCategories?: HrReasonCategory[];
  noticeCategories?: HrReasonCategory[];
  warningCategories?: HrReasonCategory[];
}

export const SHIFT_PRESETS: string[] = [
  "۸-۱۶",
  "۷:۳۰-۱۶",
  "۱۶-۱",
  "۱۷-۱",
  "۱۵-۲۴",
  "۱۶-۲۴",
  "۹-۱۵",
  "۹-۱۶",
  "۹-۱۸",
  "۹-۲۱",
  "۸-۱۸",
  "off",
];

export const DEFAULT_DUTY_SYMBOLS: HrDutySymbol[] = [
  {
    id: "restroom",
    symbol: "سرویس",
    iconKey: "bath",
    label: "سرویس بهداشتی",
    shortLabel: "سرویس بهداشتی",
    color: "#0369A1",
    bgColor: "#E0F2FE",
    borderColor: "#7DD3FC",
  },
  {
    id: "mop",
    symbol: "طی",
    iconKey: "mop",
    label: "طی زدن و نظافت کف",
    shortLabel: "طی و کف",
    color: "#1D4ED8",
    bgColor: "#DBEAFE",
    borderColor: "#93C5FD",
  },
  {
    id: "elevator",
    symbol: "آسانسور",
    iconKey: "elevator",
    label: "نظافت و کنترل آسانسور",
    shortLabel: "آسانسور",
    color: "#B45309",
    bgColor: "#FEF3C7",
    borderColor: "#FCD34D",
  },
  {
    id: "waste",
    symbol: "ضایعات",
    iconKey: "waste",
    label: "ثبت و تفکیک ضایعات",
    shortLabel: "ضایعات",
    color: "#BE123C",
    bgColor: "#FFE4E6",
    borderColor: "#FDA4AF",
    linkedInventoryAction: "waste",
  },
  {
    id: "inventory",
    symbol: "انبار",
    iconKey: "inventory",
    label: "چیدمان و کنترل انبار",
    shortLabel: "انبار",
    color: "#047857",
    bgColor: "#D1FAE5",
    borderColor: "#6EE7B7",
    linkedInventoryAction: "inventory",
  },
  {
    id: "vitrine",
    symbol: "ویترین",
    iconKey: "vitrine",
    label: "ویترین و محوطه بیرونی",
    shortLabel: "ویترین و محوطه",
    color: "#6D28D9",
    bgColor: "#EDE9FE",
    borderColor: "#C4B5FD",
  },
];

export const DEFAULT_BOTEH_EMPLOYEES: HrEmployee[] = [
  {
    id: "emp-reza",
    name: "آقا رضا",
    roleTitle: "مسئول شیفت و فروش",
    location: "branch1",
    personnelCode: "211",
    joinedAt: "۱۴۰۳/۰۱",
    active: true,
  },
  {
    id: "emp-amir",
    name: "آقا امیر",
    roleTitle: "سرپرست و هماهنگ‌کننده شعبه",
    location: "branch1",
    personnelCode: "200",
    joinedAt: "۱۴۰۲/۰۶",
    active: true,
  },
  {
    id: "emp-abedi",
    name: "خانم عابدی",
    roleTitle: "صندوق و سفارش‌گیری",
    location: "branch1",
    personnelCode: "212",
    joinedAt: "۱۴۰۳/۰۳",
    active: true,
  },
  {
    id: "emp-habibi",
    name: "خانم حبیبی",
    roleTitle: "صندوق و پذیرش",
    location: "branch1",
    personnelCode: "213",
    joinedAt: "۱۴۰۳/۰۴",
    active: true,
  },
  {
    id: "emp-sina",
    name: "آقا سینا",
    roleTitle: "بار سرد و اسکوپ‌زن",
    location: "branch1",
    personnelCode: "214",
    joinedAt: "۱۴۰۳/۰۲",
    active: true,
  },
  {
    id: "emp-amiramini",
    name: "آقا امیرامینی",
    roleTitle: "آماده‌سازی و بار",
    location: "branch1",
    personnelCode: "215",
    joinedAt: "۱۴۰۳/۰۵",
    active: true,
  },
  {
    id: "emp-mehdi",
    name: "آقا مهدی",
    roleTitle: "بار گرم و سرد",
    location: "branch1",
    personnelCode: "216",
    joinedAt: "۱۴۰۳/۰۲",
    active: true,
  },
  {
    id: "emp-sajjad",
    name: "آقا سجاد",
    roleTitle: "مسئول انبار شعبه و بار",
    location: "branch1",
    personnelCode: "217",
    joinedAt: "۱۴۰۲/۱۱",
    active: true,
  },
  {
    id: "emp-alimardiha",
    name: "آقا علی مردیها",
    roleTitle: "تولید، بار و انبار",
    location: "branch1",
    personnelCode: "218",
    joinedAt: "۱۴۰۲/۰۹",
    active: true,
  },
  {
    id: "emp-mohsenpanahi",
    name: "آقا محسن پناهی",
    roleTitle: "اسکوپ و سرویس‌دهی",
    location: "branch1",
    personnelCode: "219",
    joinedAt: "۱۴۰۳/۰۱",
    active: true,
  },
  {
    id: "emp-alikarimi",
    name: "آقا علی کریمی",
    roleTitle: "شیفت شب و بستن فروشگاه",
    location: "branch1",
    personnelCode: "220",
    joinedAt: "۱۴۰۳/۰۳",
    active: true,
  },
];

/**
 * برنامهٔ هفتگی پیش‌فرض مطابق عکس تختهٔ آذرماه ۱۴۰۴ فروشگاه بستنی بوته
 */
export const DEFAULT_BOTEH_SCHEDULE: HrWeeklySchedule = {
  "emp-reza": {
    sat: { shift: "۸-۱۶", duties: [] },
    sun: { shift: "۱۶-۱", duties: [] },
    mon: { shift: "۸-۱۶", duties: [] },
    tue: { shift: "۱۶-۱", duties: [] },
    wed: { shift: "۸-۱۶", duties: [] },
    thu: { shift: "۱۶-۱", duties: [] },
    fri: { shift: "۸-۱۶", duties: [] },
  },
  "emp-amir": {
    sat: { shift: "۱۶-۱", duties: [] },
    sun: { shift: "۸-۱۶", duties: [] },
    mon: { shift: "۱۶-۱", duties: [] },
    tue: { shift: "۸-۱۶", duties: [] },
    wed: { shift: "۱۶-۱", duties: [] },
    thu: { shift: "۸-۱۶", duties: [] },
    fri: { shift: "۱۶-۱", duties: [] },
  },
  "emp-abedi": {
    sat: { shift: "۱۵-۲۴", duties: [] },
    sun: { shift: "۱۵-۲۴", duties: [] },
    mon: { shift: "۱۵-۲۴", duties: [] },
    tue: { shift: "off", duties: [] },
    wed: { shift: "۹-۱۸", duties: [] },
    thu: { shift: "۹-۱۶", duties: [] },
    fri: { shift: "۹-۱۶", duties: [] },
  },
  "emp-habibi": {
    sat: { shift: "۹-۱۵", duties: [] },
    sun: { shift: "۹-۱۵", duties: [] },
    mon: { shift: "off", duties: [] },
    tue: { shift: "۱۵-۲۴", duties: [] },
    wed: { shift: "۱۸-۲۴", duties: [] },
    thu: { shift: "۱۶-۲۴", duties: [] },
    fri: { shift: "۱۶-۲۴", duties: [] },
  },
  "emp-sina": {
    sat: { shift: "off", duties: [] },
    sun: { shift: "۱۶-۱", duties: ["mop"] },
    mon: { shift: "۱۶-۱", duties: ["vitrine"] },
    tue: { shift: "۸-۱۶", duties: ["inventory", "elevator"] },
    wed: { shift: "۷:۳۰-۱۶", duties: ["inventory", "waste"] },
    thu: { shift: "۱۶-۱", duties: [] },
    fri: { shift: "۱۶-۱", duties: ["vitrine"] },
  },
  "emp-amiramini": {
    sat: { shift: "off", duties: [] },
    sun: { shift: "off", duties: [] },
    mon: { shift: "off", duties: [] },
    tue: { shift: "off", duties: [] },
    wed: { shift: "off", duties: [] },
    thu: { shift: "۱۶-۱", duties: [] },
    fri: { shift: "۱۶-۱", duties: [] },
  },
  "emp-mehdi": {
    sat: { shift: "۱۶-۱", duties: ["mop"] },
    sun: { shift: "۱۶-۱", duties: [] },
    mon: { shift: "۷:۳۰-۱۶", duties: [] },
    tue: { shift: "۱۶-۱", duties: ["vitrine"] },
    wed: { shift: "off", duties: [] },
    thu: { shift: "۱۶-۱", duties: [] },
    fri: { shift: "۱۶-۱", duties: [] },
  },
  "emp-sajjad": {
    sat: { shift: "۸-۱۶", duties: ["inventory", "waste"] },
    sun: { shift: "۱۶-۱", duties: ["vitrine"] },
    mon: { shift: "۱۶-۱", duties: ["mop"] },
    tue: { shift: "off", duties: [] },
    wed: { shift: "۱۶-۱", duties: [] },
    thu: { shift: "۱۶-۱", duties: [] },
    fri: { shift: "۷:۳۰-۱۶", duties: ["inventory"] },
  },
  "emp-alimardiha": {
    sat: { shift: "۱۶-۱", duties: ["vitrine"] },
    sun: { shift: "۷:۳۰-۱۶", duties: ["inventory", "restroom"] },
    mon: { shift: "۹-۲۱", duties: ["inventory"] },
    tue: { shift: "۹-۲۱", duties: [] },
    wed: { shift: "۱۶-۱", duties: ["vitrine"] },
    thu: { shift: "۸-۱۸", duties: ["inventory", "elevator"] },
    fri: { shift: "۱۶-۱", duties: ["vitrine", "mop"] },
  },
  "emp-mohsenpanahi": {
    sat: { shift: "۱۶-۱", duties: [] },
    sun: { shift: "۱۶-۱", duties: [] },
    mon: { shift: "off", duties: [] },
    tue: { shift: "۱۶-۱", duties: ["mop"] },
    wed: { shift: "۱۶-۱", duties: ["mop"] },
    thu: { shift: "۸-۱۶", duties: ["restroom"] },
    fri: { shift: "۸-۱۶", duties: [] },
  },
  "emp-alikarimi": {
    sat: { shift: "۱۶-۱", duties: [] },
    sun: { shift: "off", duties: [] },
    mon: { shift: "۱۶-۱", duties: [] },
    tue: { shift: "۱۷-۱", duties: [] },
    wed: { shift: "۱۷-۱", duties: [] },
    thu: { shift: "۱۶-۱", duties: ["vitrine", "mop"] },
    fri: { shift: "۱۶-۱", duties: [] },
  },
};

/**
 * چک‌لیست کامل بستن فروشگاه (پایان شیفت شب) بر اساس استاندارد واقعی ۵ طبقهٔ بوته
 */
export const DEFAULT_CLOSING_CHECKLIST: HrChecklistSection[] = [
  {
    id: "sec-floor3",
    title: "طبقه سوم",
    subtitle: "سرویس بهداشتی و نظافت طبقه سوم",
    items: [
      { id: "f3-1", text: "خاموش بودن لامپ سرویس بهداشتی" },
      { id: "f3-2", text: "خاموش بودن هواکش سرویس بهداشتی" },
      { id: "f3-3", text: "خالی بودن سطل زباله" },
    ],
  },
  {
    id: "sec-floor2",
    title: "طبقه دوم (بار گرم و سالن)",
    subtitle: "دستگاه اسپرسو، آسیاب، فریزرها و نظافت طبقه دوم",
    items: [
      { id: "f2-1", text: "خاموش بودن دستگاه اسپرسو", critical: true },
      { id: "f2-2", text: "خاموش بودن آسیاب" },
      { id: "f2-3", text: "تمیز بودن دستگاه اسپرسو" },
      { id: "f2-4", text: "تمیز بودن ادوات بار گرم" },
      { id: "f2-5", text: "تمیز بودن پیچرها" },
      { id: "f2-6", text: "تمیز بودن کف زمین" },
      { id: "f2-7", text: "شستشوی دستمال‌ها" },
      { id: "f2-8", text: "قرار دادن تمامی متریال یخچالی داخل یخچال", critical: true },
      { id: "f2-9", text: "روشن بودن هر سه فریزر طبقه دوم", critical: true },
      { id: "f2-10", text: "خاموش کردن کولر طبقه دوم" },
    ],
  },
  {
    id: "sec-back",
    title: "طبقه بک (آشپزخانه و آماده‌سازی)",
    subtitle: "تجهیزات تولید، سردخانه‌ها، شیر گاز و نظافت کارگاه",
    items: [
      { id: "fb-1", text: "تمیز بودن وان" },
      { id: "fb-2", text: "تمیز بودن اسکاج‌ها" },
      { id: "fb-3", text: "شستن تمامی ظروف" },
      { id: "fb-4", text: "قرار دادن تمامی ظروف (بشکه‌ها، بنماری‌ها، قابلمه‌ها و…) در محل مخصوص" },
      { id: "fb-5", text: "تعویض کیسه سطل زباله و قرار دادن سطل در جای خود" },
      { id: "fb-6", text: "بستن شیر گاز", critical: true },
      { id: "fb-7", text: "بستن پنجره‌ها" },
      { id: "fb-8", text: "قرار دادن تمامی اقلام فریزری داخل فریزرها", critical: true },
      { id: "fb-9", text: "قرار دادن تمامی اقلام یخچالی داخل یخچال‌ها", critical: true },
      { id: "fb-10", text: "روشن بودن فریزر صندوقی", critical: true },
      { id: "fb-11", text: "روشن بودن فریزر اسکوپ", critical: true },
      { id: "fb-12", text: "روشن بودن یخچال میوه", critical: true },
      { id: "fb-13", text: "روشن بودن یخچال شیر", critical: true },
      { id: "fb-14", text: "روشن بودن فریزر فالوده", critical: true },
      { id: "fb-15", text: "خاموش بودن شوک‌فریز", critical: true },
      { id: "fb-16", text: "خاموش بودن خشک‌کن" },
      { id: "fb-17", text: "خالی کردن، شستن و خاموش کردن شیر سردکن", critical: true },
      { id: "fb-18", text: "تمیز بودن هر چهار میز" },
      { id: "fb-19", text: "تمیز کردن کف طبقه" },
      { id: "fb-20", text: "قرار دادن میزها و صندلی‌ها در محل مخصوص" },
    ],
  },
  {
    id: "sec-ground-equip",
    title: "طبقه همکف (فروشگاه — تجهیزات)",
    subtitle: "بررسی وضعیت فریزرها، یخچال‌ها، کولر و صندوق",
    items: [
      { id: "fg-e1", text: "قرار دادن کولر آبی روی درجه کم" },
      { id: "fg-e2", text: "روشن بودن فریزر راه‌پله", critical: true },
      { id: "fg-e3", text: "روشن بودن یخچال میوه", critical: true },
      { id: "fg-e4", text: "روشن بودن فریزر اسکوپ (لامپ خاموش باشد)", critical: true },
      { id: "fg-e5", text: "روشن بودن تاپینگ شیرموز", critical: true },
      { id: "fg-e6", text: "روشن بودن فریزر ایستاده", critical: true },
      { id: "fg-e7", text: "روشن بودن فریزر پیشخوان", critical: true },
      { id: "fg-e8", text: "خاموش کردن کولر گازی فروشگاه" },
      { id: "fg-e9", text: "خاموش کردن اسپیکر" },
      { id: "fg-e10", text: "خاموش کردن تجهیزات صندوق (پیجر، لامپ زیر صندوق)" },
    ],
  },
  {
    id: "sec-ground-clean",
    title: "طبقه همکف (فروشگاه — نظافت و ویترین)",
    subtitle: "نظافت کامل سالن، دستگاه‌های بستنی، اسکوپ و ویترین کیک",
    items: [
      { id: "fg-c1", text: "طی زدن راه‌پله‌ها" },
      { id: "fg-c2", text: "شستشوی سرویس بهداشتی" },
      { id: "fg-c3", text: "انتقال ضایعات زیرزمین و راه‌پله‌ها به پشت‌بام" },
      { id: "fg-c4", text: "قرار دادن تمامی اقلام فریزری داخل فریزر (فالوده در فریزر بالا)", critical: true },
      { id: "fg-c5", text: "قرار دادن تمامی اقلام یخچالی داخل یخچال (سس‌ها، شربت، آبلیمو، شیرها و کیک‌های شیری)", critical: true },
      { id: "fg-c6", text: "شستشو و بستن دستگاه‌ها با دقت و احتیاط کامل", critical: true },
      { id: "fg-c7", text: "تمیز بودن کامل میزهای کار" },
      { id: "fg-c8", text: "تمیز بودن دیوارها" },
      { id: "fg-c9", text: "تمیز بودن زیر میزهای کار" },
      { id: "fg-c10", text: "تمیز بودن کف فروشگاه" },
      { id: "fg-c11", text: "شستن اسکاج‌ها و دستمال‌ها و پهن کردن آن‌ها روی میز" },
      { id: "fg-c12", text: "قرار دادن دستگاه‌های بستنی روی نگهدارنده" },
      { id: "fg-c13", text: "جمع‌آوری تمامی وسایل پیاده‌رو و انتقال آن‌ها به داخل فروشگاه" },
      { id: "fg-c14", text: "خاموش بودن مه‌پاش" },
      { id: "fg-c15", text: "شستن دسته‌های اسکوپ" },
      { id: "fg-c16", text: "خالی کردن سطل اسکوپ" },
      { id: "fg-c17", text: "طی زدن پشت اسکوپ" },
      { id: "fg-c18", text: "خالی کردن سطل‌های زباله" },
      { id: "fg-c19", text: "قرار دادن تفاله‌ها دم در" },
      { id: "fg-c20", text: "شستن طی‌ها و قرار دادن آن‌ها در محل مخصوص" },
      { id: "fg-c21", text: "تمیز کردن داخل ویترین کیک" },
      { id: "fg-c22", text: "سلفون کردن کیک‌های باقی‌مانده", critical: true },
    ],
  },
  {
    id: "sec-final",
    title: "بررسی نهایی قبل از خروج",
    subtitle: "چک‌لیست ایمنی و قفل فروشگاه پیش از ترک مجموعه",
    items: [
      { id: "ff-1", text: "تمامی چراغ‌های غیرضروری خاموش هستند", critical: true },
      { id: "ff-2", text: "تمامی درها و پنجره‌ها بسته هستند", critical: true },
      { id: "ff-3", text: "تمامی تجهیزات موردنیاز روشن و تجهیزات غیرضروری خاموش هستند", critical: true },
      { id: "ff-4", text: "درب فروشگاه قفل شده است", critical: true },
    ],
  },
];

export const REWARD_CATEGORIES: Array<{ label: string; points: number }> = [
  { label: "خوش‌برخوردی و جلب رضایت مشتری", points: 8 },
  { label: "اجرای بی‌نقص چک‌لیست شب و نظافت ایستگاه", points: 6 },
  { label: "همکاری تیمی در شیفت شلوغ / پوشش شیفت همکار", points: 10 },
  { label: "دقت در انبارگردانی و کاهش ضایعات", points: 8 },
  { label: "نظم، وقت‌شناسی و آراستگی ظاهری", points: 5 },
];

export const NOTICE_CATEGORIES: Array<{ label: string; points: number }> = [
  { label: "تأخیر در ورود به شیفت", points: -3 },
  { label: "جا انداختن موارد چک‌لیست بستن فروشگاه", points: -4 },
  { label: "نقص در نظافت ایستگاه کاری یا وظیفه روزانه", points: -4 },
  { label: "خطا در آماده‌سازی یا عدم ثبت ضایعات", points: -3 },
  { label: "عدم تحویل صحیح شیفت به همکار بعدی", points: -3 },
];

export const WARNING_CATEGORIES: Array<{ label: string; points: number }> = [
  { label: "غیبت غیرموجه بدون هماهنگی قبلی", points: -15 },
  { label: "بی‌احتیاطی منجر به خطر تجهیزات (فریزر، شیر گاز، اسپرسو)", points: -18 },
  { label: "رفتار نامناسب با مشتری یا همکاران", points: -15 },
  { label: "تکرار بیش از ۳ بار تذکر شفاهی در یک ماه", points: -12 },
];

export const DEFAULT_CULTURE_SECTIONS: HrCultureSection[] = [
  {
    id: "cult-values",
    title: "۱. ارزش‌های محوری و هویت سازمانی ما",
    icon: "heart",
    bullets: [
      "کیفیت و تازگی خط قرمز ماست: هر اسکوپ جلاتو و هر سفارش باید با همان کیفیتی سرو شود که برای خانوادهٔ خودمان می‌پسندیم.",
      "لبخند و احترام به مشتری: حتی در شلوغ‌ترین ساعات پنجشنبه و جمعه، آرامش، ادب و خوش‌رویی اولویت اول تیم است.",
      "هوای همکار را داشتن: شیفت صبح و شیفت شب دو نیمهٔ یک تیم هستند؛ تحویل تمیز و کامل ایستگاه کاری احترام به همکار بعدی است.",
    ],
  },
  {
    id: "cult-standards",
    title: "۲. استانداردهای حضور، آراستگی و بهداشت",
    icon: "shield",
    bullets: [
      "حضور در فروشگاه حداقل ۱۰ دقیقه پیش از شروع ساعت شیفت با لباس کار تمیز و آراسته.",
      "هماهنگی مرخصی یا جابه‌جایی شیفت حداقل ۴۸ ساعت قبل با سرپرست شعبه.",
      "رعایت کامل بهداشت فردی، استفاده از دستکش/توری مو در بخش تولید و شستشوی مداوم دست‌ها و ابزار کار.",
    ],
  },
  {
    id: "cult-closing",
    title: "۳. اصول حیاتی تحویل شیفت و بستن فروشگاه",
    icon: "sparkles",
    bullets: [
      "انجام دقیق وظایف ویژهٔ روزانه (سرویس بهداشتی، طی و کف، آسانسور، ثبت ضایعات، چیدمان انبار، ویترین و محوطه) طبق برنامهٔ هفتگی.",
      "تکمیل ۱۰۰٪ چک‌لیست بستن فروشگاه در پایان شیفت شب؛ به‌ویژه بررسی روشن بودن تمام فریزرها، بستن شیر گاز و سلفون کردن کیک‌ها.",
      "ثبت صادقانه و به‌موقع هرگونه ضایعات یا کسری کالا در سامانه جهت حفظ دقت موجودی انبار.",
    ],
  },
  {
    id: "cult-kpi",
    title: "۴. نظام شفاف تشویق، ارزیابی KPI و رشد پرسنل",
    icon: "award",
    bullets: [
      "هر کارمند دارای پروندهٔ عملکرد با امتیاز پایه ۷۵ از ۱۰۰ است که با تکمیل چک‌لیست‌ها و دریافت تشویق تا ۱۰۰ افزایش می‌یابد.",
      "در پایان هر هفته و هر ماه، پرسنل برتر بر اساس امتیاز KPI، نظم و بازخوردهای مثبت، مشمول تشویق و پاداش عملکرد می‌شوند.",
      "تذکرهای کاری صرفاً جهت اصلاح فرآیند و پیشگیری از تکرار خطا ثبت می‌شوند و با عملکرد مثبت در هفته‌های بعد کاملاً قابل جبران هستند.",
    ],
  },
];

export const DEFAULT_BEHAVIOR_LOGS: HrBehaviorLog[] = [
  {
    id: "log-init-1",
    employeeId: "emp-sajjad",
    employeeName: "آقا سجاد",
    kind: "reward",
    category: "دقت در انبارگردانی و کاهش ضایعات",
    points: 8,
    note: "ثبت منظم موجودی انبار و چیدمان دقیق سردخانه در شیفت صبح",
    dateLabel: "آذر ۱۴۰۴",
    createdAtMs: 1732000000000,
    recordedBy: "مدیرعامل",
    location: "branch1",
  },
  {
    id: "log-init-2",
    employeeId: "emp-alikarimi",
    employeeName: "آقا علی کریمی",
    kind: "reward",
    category: "اجرای بی‌نقص چک‌لیست شب و نظافت ایستگاه",
    points: 6,
    note: "تحویل فوق‌العاده تمیز طبقه همکف و چک کامل فریزرها در پایان شیفت شب",
    dateLabel: "آذر ۱۴۰۴",
    createdAtMs: 1732050000000,
    recordedBy: "آقا امیر",
    location: "branch1",
  },
  {
    id: "log-init-3",
    employeeId: "emp-alimardiha",
    employeeName: "آقا علی مردیها",
    kind: "reward",
    category: "همکاری تیمی در شیفت شلوغ / پوشش شیفت همکار",
    points: 10,
    note: "پوشش شیفت ۱۲ ساعته (۹ تا ۲۱) در روزهای دوشنبه و سه‌شنبه با کیفیت عالی",
    dateLabel: "آذر ۱۴۰۴",
    createdAtMs: 1732100000000,
    recordedBy: "مدیرعامل",
    location: "branch1",
  },
];

export const DEFAULT_HR_STATE: HrStateData = {
  scheduleTitle: "جدول ساعت کار پرسنل فروشگاه بستنی بوته در سال ۱۴۰۴ — آذر ماه",
  dutySymbols: DEFAULT_DUTY_SYMBOLS,
  employees: DEFAULT_BOTEH_EMPLOYEES,
  schedule: DEFAULT_BOTEH_SCHEDULE,
  checklistSections: DEFAULT_CLOSING_CHECKLIST,
  checklistSubmissions: [],
  behaviorLogs: DEFAULT_BEHAVIOR_LOGS,
  cultureSections: DEFAULT_CULTURE_SECTIONS,
  rewardCategories: REWARD_CATEGORIES,
  noticeCategories: NOTICE_CATEGORIES,
  warningCategories: WARNING_CATEGORIES,
};

export function resolveHrState(raw?: Partial<HrStateData> | null): HrStateData {
  if (!raw || typeof raw !== "object") return DEFAULT_HR_STATE;
  const defaultSymMap = new Map(DEFAULT_DUTY_SYMBOLS.map((s) => [s.id, s]));
  const resolvedSymbols =
    Array.isArray(raw.dutySymbols) && raw.dutySymbols.length
      ? raw.dutySymbols.map((sym) => {
          const def = defaultSymMap.get(sym.id);
          const isLegacyGeometric = ["●", "■", "◆", "✱", "▢", "◯"].includes(
            (sym.symbol || "").trim()
          );
          return {
            ...def,
            ...sym,
            symbol:
              isLegacyGeometric && def ? def.symbol : sym.symbol || sym.shortLabel || sym.label,
            iconKey: sym.iconKey || def?.iconKey || "sparkles",
            shortLabel: sym.shortLabel || def?.shortLabel || sym.label,
            color:
              isLegacyGeometric && def ? def.color : sym.color || def?.color || "#047857",
            bgColor: sym.bgColor || def?.bgColor || "#ECFDF5",
            borderColor: sym.borderColor || def?.borderColor || "#A7F3D0",
          };
        })
      : DEFAULT_HR_STATE.dutySymbols;

  return {
    scheduleTitle: raw.scheduleTitle || DEFAULT_HR_STATE.scheduleTitle,
    dutySymbols: resolvedSymbols,
    employees:
      Array.isArray(raw.employees) && raw.employees.length
        ? raw.employees
        : DEFAULT_HR_STATE.employees,
    schedule:
      raw.schedule && typeof raw.schedule === "object"
        ? raw.schedule
        : DEFAULT_HR_STATE.schedule,
    checklistSections:
      Array.isArray(raw.checklistSections) && raw.checklistSections.length
        ? raw.checklistSections
        : DEFAULT_HR_STATE.checklistSections,
    checklistSubmissions: Array.isArray(raw.checklistSubmissions)
      ? raw.checklistSubmissions
      : [],
    behaviorLogs: Array.isArray(raw.behaviorLogs)
      ? raw.behaviorLogs
      : DEFAULT_HR_STATE.behaviorLogs,
    cultureSections:
      Array.isArray(raw.cultureSections) && raw.cultureSections.length
        ? raw.cultureSections
        : DEFAULT_HR_STATE.cultureSections,
    rewardCategories:
      Array.isArray(raw.rewardCategories) && raw.rewardCategories.length
        ? raw.rewardCategories
        : REWARD_CATEGORIES,
    noticeCategories:
      Array.isArray(raw.noticeCategories) && raw.noticeCategories.length
        ? raw.noticeCategories
        : NOTICE_CATEGORIES,
    warningCategories:
      Array.isArray(raw.warningCategories) && raw.warningCategories.length
        ? raw.warningCategories
        : WARNING_CATEGORIES,
  };
}

/**
 * تشخیص روز هفتهٔ فعلی به فرمت کلیدهای جدول (شنبه = sat ... جمعه = fri)
 */
export function getCurrentPersianDayKey(date = new Date()): DayOfWeekKey {
  // JS getDay(): 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
  const map: Record<number, DayOfWeekKey> = {
    6: "sat",
    0: "sun",
    1: "mon",
    2: "tue",
    3: "wed",
    4: "thu",
    5: "fri",
  };
  return map[date.getDay()] || "sat";
}

export interface EmployeeKpiSummary {
  employee: HrEmployee;
  activeShiftDays: number;
  offDays: number;
  assignedDutiesCount: number;
  dutyBreakdown: Array<{ symbol: string; label: string; count: number }>;
  checklistsCompleted: number;
  rewardsCount: number;
  noticesCount: number;
  warningsCount: number;
  rewardPoints: number;
  penaltyPoints: number;
  checklistBonusPoints: number;
  totalScore: number; // از ۰ تا ۱۰۰
  gradeLabel: "عالی (ستاره ماه)" | "خوب و منظم" | "نیازمند توجه" | "نیازمند بررسی فوری";
  gradeTone: "green" | "blue" | "orange" | "red";
}

/**
 * محاسبهٔ کارنامهٔ KPI هر یک از پرسنل بر اساس:
 * - برنامهٔ شیفت هفتگی و تعداد وظایف ویژهٔ محول‌شده
 * - تعداد چک‌لیست‌های پایان شیفت تکمیل‌شده
 * - تشویق‌ها، تذکرها و اخطارهای ثبت‌شده در پرونده
 */
export function computeEmployeeKpiList(hr: HrStateData): EmployeeKpiSummary[] {
  const baseScore = 75;
  const symbolsMap = new Map<string, HrDutySymbol>();
  (hr.dutySymbols || []).forEach((s) => symbolsMap.set(s.id, s));

  return (hr.employees || [])
    .filter((e) => e.active !== false)
    .map((emp) => {
      const empSched = hr.schedule?.[emp.id] || ({} as Record<DayOfWeekKey, HrScheduleCell>);
      let activeShiftDays = 0;
      let offDays = 0;
      let assignedDutiesCount = 0;
      const dutyCounts = new Map<string, number>();

      for (const d of DAYS_OF_WEEK) {
        const cell = empSched[d.key];
        const shiftStr = (cell?.shift || "").trim().toLowerCase();
        if (!shiftStr || shiftStr === "off" || shiftStr === "مرخصی") {
          offDays += 1;
        } else {
          activeShiftDays += 1;
        }
        for (const dutyId of cell?.duties || []) {
          assignedDutiesCount += 1;
          dutyCounts.set(dutyId, (dutyCounts.get(dutyId) || 0) + 1);
        }
      }

      const dutyBreakdown: Array<{ symbol: string; label: string; count: number }> = [];
      dutyCounts.forEach((cnt, dutyId) => {
        const sym = symbolsMap.get(dutyId);
        if (sym) {
          dutyBreakdown.push({ symbol: sym.symbol, label: sym.label, count: cnt });
        }
      });

      const empChecklists = (hr.checklistSubmissions || []).filter(
        (c) =>
          c.responsibleEmployeeId === emp.id ||
          c.responsibleEmployeeName === emp.name
      );
      const checklistsCompleted = empChecklists.length;
      const checklistBonusPoints = Math.min(
        12,
        empChecklists.reduce(
          (acc, c) => acc + (c.completionPercent >= 95 ? 3 : c.completionPercent >= 75 ? 1 : 0),
          0
        )
      );

      const empLogs = (hr.behaviorLogs || []).filter(
        (l) => l.employeeId === emp.id || l.employeeName === emp.name
      );
      let rewardsCount = 0;
      let noticesCount = 0;
      let warningsCount = 0;
      let rewardPoints = 0;
      let penaltyPoints = 0;

      for (const l of empLogs) {
        const pts = Number(l.points) || 0;
        if (l.kind === "reward") {
          rewardsCount += 1;
          rewardPoints += Math.abs(pts);
        } else if (l.kind === "notice") {
          noticesCount += 1;
          penaltyPoints += Math.abs(pts);
        } else if (l.kind === "warning") {
          warningsCount += 1;
          penaltyPoints += Math.abs(pts);
        }
      }

      const rawScore =
        baseScore +
        checklistBonusPoints +
        Math.min(10, Math.floor(assignedDutiesCount * 1.5)) +
        rewardPoints -
        penaltyPoints;
      const totalScore = Math.max(0, Math.min(100, rawScore));

      let gradeLabel: EmployeeKpiSummary["gradeLabel"] = "خوب و منظم";
      let gradeTone: EmployeeKpiSummary["gradeTone"] = "blue";
      if (totalScore >= 85 && warningsCount === 0) {
        gradeLabel = "عالی (ستاره ماه)";
        gradeTone = "green";
      } else if (warningsCount > 0 || totalScore < 60) {
        gradeLabel = "نیازمند بررسی فوری";
        gradeTone = "red";
      } else if (noticesCount >= 2 || totalScore < 72) {
        gradeLabel = "نیازمند توجه";
        gradeTone = "orange";
      }

      return {
        employee: emp,
        activeShiftDays,
        offDays,
        assignedDutiesCount,
        dutyBreakdown,
        checklistsCompleted,
        rewardsCount,
        noticesCount,
        warningsCount,
        rewardPoints,
        penaltyPoints,
        checklistBonusPoints,
        totalScore,
        gradeLabel,
        gradeTone,
      };
    })
    .sort((a, b) => b.totalScore - a.totalScore);
}
