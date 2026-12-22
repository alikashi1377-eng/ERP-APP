/**
 * بسته بذر داده‌های نمونه وایت‌لیبل (کافه و رستوران چندشعبه‌ای)
 * برای نمایش زنده تمام قابلیت‌های سامانه بدون نام برند قبلی و بدون اطلاعات شخصی واقعی
 */

import {
  AuditEntry,
  BrandConfig,
  DEFAULT_BRAND_FEATURES,
  InventoryItem,
  OrderRecord,
  WasteEntry,
} from "./botehLogic";
import { FinanceStateData, isoDaysFromNow, persianDateFromIso } from "./financeLogic";
import {
  DEFAULT_DUTY_SYMBOLS,
  HrBehaviorLog,
  HrChecklistSection,
  HrChecklistSubmission,
  HrCultureSection,
  HrEmployee,
  HrStateData,
  HrWeeklySchedule,
  NOTICE_CATEGORIES,
  REWARD_CATEGORIES,
  WARNING_CATEGORIES,
} from "./hrLogic";

export const DEMO_SEED_VERSION = "whitelabel-cafe-v2";

export const DEMO_LOCATIONS: Record<string, string> = {
  branch1: "شعبه ولیعصر (۱)",
  central: "شعبه الهیه (مرکزی)",
  warehouse: "انبار و آشپزخانه مرکزی",
};

export const DEMO_BRAND_CONFIG: BrandConfig = {
  brandName: "تراز",
  tagline: "سامانه یکپارچه مدیریت شعب کافه و رستوران",
  primaryColor: "#2C1810",
  accentColor: "#9C5A32",
  themeId: "espresso",
  logoDataUrl: "",
  defaultDarkMode: false,
  features: { ...DEFAULT_BRAND_FEATURES },
  locations: { ...DEMO_LOCATIONS },
};

export const DEMO_CATEGORIES: string[] = [
  "قهوه و بار گرم",
  "لبنیات و شیر",
  "سیروپ و پودر",
  "کیک و دسر",
  "مواد آشپزخانه و پروتئین",
  "میوه و سبزیجات تازه",
  "ظروف بیرون‌بر و بسته‌بندی",
  "نوشیدنی‌های سرد",
  "مواد شوینده و بهداشتی",
];

export const DEMO_UNITS: string[] = [
  "کیلوگرم",
  "لیتر",
  "بطری",
  "عدد",
  "بسته",
  "کارتن",
  "سینی",
  "سبد",
  "بنماری",
];

export interface DemoRoleProfile {
  code: string;
  password: string;
  role: "ceo" | "accountant" | "branch_manager" | "cashier" | "staff";
  location: string;
  userLocation: string;
  name: string;
  shortLabel: string;
  title: string;
  accessHint: string;
  phone: string;
}

export const DEMO_ROLE_PROFILES: DemoRoleProfile[] = [
  {
    code: "100",
    password: "123456",
    role: "ceo",
    location: "central",
    userLocation: "all",
    name: "آرش نادری",
    shortLabel: "مدیرعامل",
    title: "مدیرعامل مجموعه",
    accessHint: "دسترسی کامل به سود و زیان تمام شعب، انبار، HR، پیامک و تنظیمات برند",
    phone: "09120001001",
  },
  {
    code: "101",
    password: "123456",
    role: "accountant",
    location: "central",
    userLocation: "central",
    name: "مهسا رضایی",
    shortLabel: "مسئول مالی",
    title: "مسئول مالی و حسابدار",
    accessHint: "بستن صندوق شعب، فاکتور خرید، تقویم چک صیادی، سود و زیان و فیش حقوقی",
    phone: "09120001002",
  },
  {
    code: "200",
    password: "123456",
    role: "branch_manager",
    location: "branch1",
    userLocation: "branch1",
    name: "سهیل مرادی",
    shortLabel: "سرپرست شعبه ۱",
    title: "سرپرست شعبه ولیعصر",
    accessHint: "انبارگردانی و ثبت سفارش شعبه، صندوق روزانه، گزارش ضایعات و تایید شیفت",
    phone: "09120001003",
  },
  {
    code: "202",
    password: "123456",
    role: "cashier",
    location: "branch1",
    userLocation: "branch1",
    name: "نگار شفیعی",
    shortLabel: "صندوقدار",
    title: "صندوقدار شعبه ولیعصر",
    accessHint: "ثبت بستن صندوق شب (کارتخوان، آنلاین، نقد و تنخواه) و مشاهده موجودی",
    phone: "09120001004",
  },
  {
    code: "201",
    password: "123456",
    role: "staff",
    location: "branch1",
    userLocation: "branch1",
    name: "کیانوش فرهادی",
    shortLabel: "باریستا / پرسنل",
    title: "باریستا و کارمند شعبه ولیعصر",
    accessHint: "شمارش سریع موجودی انبار، پیشنهاد سفارش و ثبت چک‌لیست پایان شیفت",
    phone: "09120001005",
  },
  {
    code: "300",
    password: "123456",
    role: "staff",
    location: "central",
    userLocation: "central",
    name: "فرهاد کریمی",
    shortLabel: "انبار مرکزی",
    title: "مسئول انبار و آشپزخانه مرکزی",
    accessHint: "بررسی سفارش‌های رسیده از شعب، بارگیری و ارسال حواله با کسر خودکار",
    phone: "09120001006",
  },
];

export function buildDemoUsers(
  hashFn: (password: string) => { hash: string; salt: string },
  nowMs = Date.now()
) {
  return DEMO_ROLE_PROFILES.map((p, idx) => {
    const pass = hashFn(p.password);
    return {
      id: `demo-user-${p.code}`,
      code: p.code,
      name: `${p.name} (${p.shortLabel})`,
      role: p.role,
      location: p.userLocation,
      active: true,
      phone: p.phone,
      passwordHash: pass.hash,
      passwordSalt: pass.salt,
      createdAt: nowMs - 86400000 * (10 - idx),
    };
  });
}

function daysOffsetIso(days: number, nowMs: number): string {
  const d = new Date(nowMs + days * 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function buildDemoInventory(location: string, nowMs = Date.now()): InventoryItem[] {
  const isWarehouse = location === "warehouse";
  const isCentral = location === "central";
  const mult = isWarehouse ? 4 : isCentral ? 1.5 : 1;
  const q = (base: number) => Math.max(0, Math.round(base * mult));

  const catalog: Array<{
    id: string;
    group: string;
    category: string;
    name: string;
    unit: string;
    baseQty: number;
    minThreshold: number;
    unitPrice: number;
    barcode: string;
    expiryOffsetDays?: number;
    batchNote?: string;
  }> = [
    {
      id: "قهوه و بار گرم__دانه اسپرسو عربیکا ۷۰/۳۰",
      group: "food",
      category: "قهوه و بار گرم",
      name: "دانه اسپرسو عربیکا ۷۰/۳۰",
      unit: "کیلوگرم",
      baseQty: isCentral ? 9 : 3, // کمبود در شعبه ولیعصر برای تست سفارش هوشمند
      minThreshold: 6,
      unitPrice: 1280000,
      barcode: "TZ-1001",
      batchNote: "رست تازه هفته جاری",
    },
    {
      id: "قهوه و بار گرم__دانه قهوه دمی اتیوپی",
      group: "food",
      category: "قهوه و بار گرم",
      name: "دانه قهوه دمی اتیوپی",
      unit: "کیلوگرم",
      baseQty: 4,
      minThreshold: 2,
      unitPrice: 1650000,
      barcode: "TZ-1002",
    },
    {
      id: "قهوه و بار گرم__پودر هات چاکلت بلژیکی",
      group: "food",
      category: "قهوه و بار گرم",
      name: "پودر هات چاکلت بلژیکی",
      unit: "کیلوگرم",
      baseQty: 5,
      minThreshold: 3,
      unitPrice: 690000,
      barcode: "TZ-1003",
    },
    {
      id: "قهوه و بار گرم__پودر ماچا ژاپنی گرید A",
      group: "food",
      category: "قهوه و بار گرم",
      name: "پودر ماچا ژاپنی گرید A",
      unit: "بسته",
      baseQty: 2,
      minThreshold: 3,
      unitPrice: 920000,
      barcode: "TZ-1004",
    },
    {
      id: "لبنیات و شیر__شیر پرچرب باریستا",
      group: "food",
      category: "لبنیات و شیر",
      name: "شیر پرچرب باریستا",
      unit: "لیتر",
      baseQty: 14,
      minThreshold: 20,
      unitPrice: 52000,
      barcode: "TZ-2001",
      expiryOffsetDays: 1, // هشدار انقضای ۲۴ ساعته FEFO
      batchNote: "بچ صبح — اولویت مصرف اول",
    },
    {
      id: "لبنیات و شیر__شیر جو دوسر (اوت میلک)",
      group: "food",
      category: "لبنیات و شیر",
      name: "شیر جو دوسر (اوت میلک)",
      unit: "لیتر",
      baseQty: 8,
      minThreshold: 6,
      unitPrice: 185000,
      barcode: "TZ-2002",
      expiryOffsetDays: 18,
    },
    {
      id: "لبنیات و شیر__خامه قنادی منجمد",
      group: "food",
      category: "لبنیات و شیر",
      name: "خامه قنادی منجمد",
      unit: "کیلوگرم",
      baseQty: 6,
      minThreshold: 4,
      unitPrice: 240000,
      barcode: "TZ-2003",
      expiryOffsetDays: 2, // هشدار انقضای ۴۸ ساعته FEFO
    },
    {
      id: "لبنیات و شیر__پنیر موزارلا رنده‌شده",
      group: "food",
      category: "لبنیات و شیر",
      name: "پنیر موزارلا رنده‌شده",
      unit: "کیلوگرم",
      baseQty: 7,
      minThreshold: 5,
      unitPrice: 430000,
      barcode: "TZ-2004",
      expiryOffsetDays: 9,
    },
    {
      id: "سیروپ و پودر__سیروپ کارامل نمکی",
      group: "food",
      category: "سیروپ و پودر",
      name: "سیروپ کارامل نمکی",
      unit: "بطری",
      baseQty: 3,
      minThreshold: 4,
      unitPrice: 460000,
      barcode: "TZ-3001",
    },
    {
      id: "سیروپ و پودر__سیروپ فندق و وانیل",
      group: "food",
      category: "سیروپ و پودر",
      name: "سیروپ فندق و وانیل",
      unit: "بطری",
      baseQty: 6,
      minThreshold: 3,
      unitPrice: 440000,
      barcode: "TZ-3002",
    },
    {
      id: "سیروپ و پودر__سس شکلات تلخ تاپینگ",
      group: "food",
      category: "سیروپ و پودر",
      name: "سس شکلات تلخ تاپینگ",
      unit: "بطری",
      baseQty: 5,
      minThreshold: 3,
      unitPrice: 380000,
      barcode: "TZ-3003",
    },
    {
      id: "کیک و دسر__کروسان کره‌ای کلاسیک",
      group: "food",
      category: "کیک و دسر",
      name: "کروسان کره‌ای کلاسیک",
      unit: "عدد",
      baseQty: 18,
      minThreshold: 12,
      unitPrice: 78000,
      barcode: "TZ-4001",
      expiryOffsetDays: 1,
      batchNote: "پخت صبح کارگاه مرکزی",
    },
    {
      id: "کیک و دسر__چیزکیک سن‌سباستین",
      group: "food",
      category: "کیک و دسر",
      name: "چیزکیک سن‌سباستین",
      unit: "سینی",
      baseQty: 2,
      minThreshold: 2,
      unitPrice: 1450000,
      barcode: "TZ-4002",
      expiryOffsetDays: 2,
    },
    {
      id: "کیک و دسر__براونی شکلاتی گردویی",
      group: "food",
      category: "کیک و دسر",
      name: "براونی شکلاتی گردویی",
      unit: "سینی",
      baseQty: 3,
      minThreshold: 2,
      unitPrice: 980000,
      barcode: "TZ-4003",
      expiryOffsetDays: 4,
    },
    {
      id: "مواد آشپزخانه و پروتئین__فیله مرغ مرینیت‌شده",
      group: "food",
      category: "مواد آشپزخانه و پروتئین",
      name: "فیله مرغ مرینیت‌شده",
      unit: "کیلوگرم",
      baseQty: 4,
      minThreshold: 6,
      unitPrice: 340000,
      barcode: "TZ-5001",
      expiryOffsetDays: 1,
    },
    {
      id: "مواد آشپزخانه و پروتئین__برگر دست‌ساز ۱۵۰ گرمی",
      group: "food",
      category: "مواد آشپزخانه و پروتئین",
      name: "برگر دست‌ساز ۱۵۰ گرمی",
      unit: "عدد",
      baseQty: 28,
      minThreshold: 20,
      unitPrice: 145000,
      barcode: "TZ-5002",
      expiryOffsetDays: 5,
    },
    {
      id: "مواد آشپزخانه و پروتئین__نان چاپاتا و ساندویچی",
      group: "food",
      category: "مواد آشپزخانه و پروتئین",
      name: "نان چاپاتا و ساندویچی",
      unit: "عدد",
      baseQty: 22,
      minThreshold: 18,
      unitPrice: 32000,
      barcode: "TZ-5003",
      expiryOffsetDays: 2,
    },
    {
      id: "میوه و سبزیجات تازه__توت‌فرنگی و بلوبری تازه",
      group: "food",
      category: "میوه و سبزیجات تازه",
      name: "توت‌فرنگی و بلوبری تازه",
      unit: "سبد",
      baseQty: 3,
      minThreshold: 4,
      unitPrice: 290000,
      barcode: "TZ-6001",
      expiryOffsetDays: 0, // انقضای امروز
    },
    {
      id: "ظروف بیرون‌بر و بسته‌بندی__لیوان دوجداره کرافت ۱۲ اونس",
      group: "packaging",
      category: "ظروف بیرون‌بر و بسته‌بندی",
      name: "لیوان دوجداره کرافت ۱۲ اونس",
      unit: "کارتن",
      baseQty: 2,
      minThreshold: 4,
      unitPrice: 1150000,
      barcode: "TZ-7001",
    },
    {
      id: "ظروف بیرون‌بر و بسته‌بندی__درب لیوان بیرون‌بر مشکی",
      group: "packaging",
      category: "ظروف بیرون‌بر و بسته‌بندی",
      name: "درب لیوان بیرون‌بر مشکی",
      unit: "بسته",
      baseQty: 9,
      minThreshold: 6,
      unitPrice: 165000,
      barcode: "TZ-7002",
    },
    {
      id: "ظروف بیرون‌بر و بسته‌بندی__جعبه کرافت ساندویچ و کیک",
      group: "packaging",
      category: "ظروف بیرون‌بر و بسته‌بندی",
      name: "جعبه کرافت ساندویچ و کیک",
      unit: "بسته",
      baseQty: 7,
      minThreshold: 5,
      unitPrice: 230000,
      barcode: "TZ-7003",
    },
    {
      id: "مواد شوینده و بهداشتی__پودر شستشوی گروپ اسپرسو",
      group: "cleaning",
      category: "مواد شوینده و بهداشتی",
      name: "پودر شستشوی گروپ اسپرسو",
      unit: "عدد",
      baseQty: 4,
      minThreshold: 2,
      unitPrice: 310000,
      barcode: "TZ-8001",
    },
  ];

  return catalog.map((it) => ({
    id: it.id,
    group: it.group,
    category: it.category,
    subcategory: null,
    name: it.name,
    unit: it.unit,
    quantity: isWarehouse ? q(it.baseQty) + 8 : it.baseQty,
    minThreshold: isWarehouse ? it.minThreshold * 2 : it.minThreshold,
    unitPrice: it.unitPrice,
    barcode: it.barcode,
    ...(it.expiryOffsetDays !== undefined
      ? { expiresAt: daysOffsetIso(it.expiryOffsetDays, nowMs) }
      : {}),
    ...(it.batchNote ? { batchNote: it.batchNote } : {}),
  }));
}

export function buildDemoOrders(nowMs = Date.now()): OrderRecord[] {
  const fmt = (ms: number) =>
    new Date(ms).toLocaleString("fa-IR", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });

  const t1 = nowMs - 3600000 * 1.5;
  const t2 = nowMs - 3600000 * 5;
  const t3 = nowMs - 86400000 * 1.2;

  return [
    {
      id: "ord-demo-a104f2",
      clientId: "cli-demo-101",
      sourceLocation: "branch1",
      sourceLabel: DEMO_LOCATIONS.branch1,
      requestedBy: "سهیل مرادی (سرپرست شعبه ۱)",
      createdAt: fmt(t1),
      createdAtMs: t1,
      status: "در انتظار بررسی",
      items: [
        {
          itemId: "قهوه و بار گرم__دانه اسپرسو عربیکا ۷۰/۳۰",
          name: "دانه اسپرسو عربیکا ۷۰/۳۰",
          unit: "کیلوگرم",
          quantity: 8,
        },
        {
          itemId: "لبنیات و شیر__شیر پرچرب باریستا",
          name: "شیر پرچرب باریستا",
          unit: "لیتر",
          quantity: 24,
        },
        {
          itemId: "سیروپ و پودر__سیروپ کارامل نمکی",
          name: "سیروپ کارامل نمکی",
          unit: "بطری",
          quantity: 4,
        },
        {
          itemId: "ظروف بیرون‌بر و بسته‌بندی__لیوان دوجداره کرافت ۱۲ اونس",
          name: "لیوان دوجداره کرافت ۱۲ اونس",
          unit: "کارتن",
          quantity: 3,
        },
      ],
      history: [{ status: "ثبت شد", at: fmt(t1), by: "سهیل مرادی (سرپرست شعبه ۱)" }],
    },
    {
      id: "ord-demo-b209c8",
      clientId: "cli-demo-102",
      sourceLocation: "branch1",
      sourceLabel: DEMO_LOCATIONS.branch1,
      requestedBy: "سهیل مرادی (سرپرست شعبه ۱)",
      createdAt: fmt(t2),
      createdAtMs: t2,
      status: "ارسال شد",
      shippedBy: "فرهاد کریمی (انبار مرکزی)",
      shipNote: "با خودروی یخچال‌دار شیفت عصر ارسال شد",
      items: [
        {
          itemId: "کیک و دسر__کروسان کره‌ای کلاسیک",
          name: "کروسان کره‌ای کلاسیک",
          unit: "عدد",
          quantity: 24,
          shippedQty: 24,
        },
        {
          itemId: "کیک و دسر__چیزکیک سن‌سباستین",
          name: "چیزکیک سن‌سباستین",
          unit: "سینی",
          quantity: 2,
          shippedQty: 2,
        },
        {
          itemId: "مواد آشپزخانه و پروتئین__فیله مرغ مرینیت‌شده",
          name: "فیله مرغ مرینیت‌شده",
          unit: "کیلوگرم",
          quantity: 6,
          shippedQty: 6,
        },
      ],
      history: [
        { status: "ثبت شد", at: fmt(t2), by: "سهیل مرادی (سرپرست شعبه ۱)" },
        { status: "در حال بارگیری", at: fmt(t2 + 1800000), by: "فرهاد کریمی (انبار مرکزی)" },
        { status: "ارسال شد", at: fmt(t2 + 3600000), by: "فرهاد کریمی (انبار مرکزی)" },
      ],
    },
    {
      id: "ord-demo-c315e1",
      clientId: "cli-demo-103",
      sourceLocation: "central",
      sourceLabel: DEMO_LOCATIONS.central,
      requestedBy: "آرش نادری (مدیرعامل)",
      createdAt: fmt(t3),
      createdAtMs: t3,
      status: "دریافت شد",
      shippedBy: "فرهاد کریمی (انبار مرکزی)",
      receivedBy: "آرش نادری (مدیرعامل)",
      stockOut: true,
      stockIn: true,
      items: [
        {
          itemId: "قهوه و بار گرم__دانه اسپرسو عربیکا ۷۰/۳۰",
          name: "دانه اسپرسو عربیکا ۷۰/۳۰",
          unit: "کیلوگرم",
          quantity: 10,
          shippedQty: 10,
          receivedQty: 10,
        },
        {
          itemId: "لبنیات و شیر__شیر پرچرب باریستا",
          name: "شیر پرچرب باریستا",
          unit: "لیتر",
          quantity: 30,
          shippedQty: 30,
          receivedQty: 30,
        },
        {
          itemId: "مواد آشپزخانه و پروتئین__برگر دست‌ساز ۱۵۰ گرمی",
          name: "برگر دست‌ساز ۱۵۰ گرمی",
          unit: "عدد",
          quantity: 35,
          shippedQty: 35,
          receivedQty: 35,
        },
      ],
      history: [
        { status: "ثبت شد", at: fmt(t3), by: "آرش نادری (مدیرعامل)" },
        { status: "ارسال شد", at: fmt(t3 + 3600000), by: "فرهاد کریمی (انبار مرکزی)" },
        { status: "دریافت شد", at: fmt(t3 + 7200000), by: "آرش نادری (مدیرعامل)" },
      ],
    },
  ];
}

export function buildDemoFinanceState(nowMs = Date.now()): FinanceStateData {
  const iso0 = isoDaysFromNow(0, nowMs);
  const iso1 = isoDaysFromNow(-1, nowMs);
  const iso2 = isoDaysFromNow(-2, nowMs);
  const iso3 = isoDaysFromNow(-3, nowMs);
  const isoPlus4 = isoDaysFromNow(4, nowMs);
  const isoPlus12 = isoDaysFromNow(12, nowMs);
  const isoMinus5 = isoDaysFromNow(-5, nowMs);

  return {
    targetCogsPercent: 33,
    maxWastePercent: 3,
    closings: [
      {
        id: "cls-demo-1",
        dateIso: iso0,
        dateLabel: persianDateFromIso(iso0),
        location: "branch1",
        posSales: 31800000,
        cardToCardSales: 3400000,
        cashSales: 4200000,
        onlineSales: 11600000,
        pettyCash: 850000,
        expectedTotal: 51000000,
        receiptCount: 142,
        note: "فروش عصر پنجشنبه بسیار خوب — بدون مغایرت صندوق",
        recordedBy: "نگار شفیعی (صندوقدار)",
        createdAtMs: nowMs - 3600000 * 3,
        locked: false,
      },
      {
        id: "cls-demo-2",
        dateIso: iso1,
        dateLabel: persianDateFromIso(iso1),
        location: "branch1",
        posSales: 27400000,
        cardToCardSales: 2100000,
        cashSales: 3550000,
        onlineSales: 9600000,
        pettyCash: 620000,
        expectedTotal: 43000000, // ۳۵۰ هزار تومان کسری برای نمایش هشدار مغایرت
        receiptCount: 118,
        note: "یک فاکتور اسنپ‌فود لغوشده نیاز به بررسی حسابدار دارد",
        recordedBy: "نگار شفیعی (صندوقدار)",
        createdAtMs: nowMs - 86400000,
        locked: true,
        lockedBy: "سهیل مرادی (سرپرست شعبه ۱)",
        lockedAtLabel: persianDateFromIso(iso1),
      },
      {
        id: "cls-demo-3",
        dateIso: iso2,
        dateLabel: persianDateFromIso(iso2),
        location: "branch1",
        posSales: 29100000,
        cardToCardSales: 1900000,
        cashSales: 4400000,
        onlineSales: 8900000,
        pettyCash: 500000,
        expectedTotal: 44300000,
        receiptCount: 126,
        note: "تسویه کامل کارتخوان و نقد",
        recordedBy: "سهیل مرادی (سرپرست شعبه ۱)",
        createdAtMs: nowMs - 86400000 * 2,
        locked: true,
        lockedBy: "مهسا رضایی (مسئول مالی)",
        lockedAtLabel: persianDateFromIso(iso2),
      },
      {
        id: "cls-demo-4",
        dateIso: iso0,
        dateLabel: persianDateFromIso(iso0),
        location: "central",
        posSales: 42500000,
        cardToCardSales: 4800000,
        cashSales: 5200000,
        onlineSales: 15900000,
        pettyCash: 1100000,
        expectedTotal: 68400000,
        receiptCount: 185,
        note: "شلوغی ناهار و عصرانه سالن VIP",
        recordedBy: "مهسا رضایی (مسئول مالی)",
        createdAtMs: nowMs - 3600000 * 4,
        locked: true,
        lockedBy: "آرش نادری (مدیرعامل)",
        lockedAtLabel: persianDateFromIso(iso0),
      },
      {
        id: "cls-demo-5",
        dateIso: iso1,
        dateLabel: persianDateFromIso(iso1),
        location: "central",
        posSales: 38200000,
        cardToCardSales: 3900000,
        cashSales: 4600000,
        onlineSales: 13800000,
        pettyCash: 950000,
        expectedTotal: 60500000,
        receiptCount: 164,
        recordedBy: "مهسا رضایی (مسئول مالی)",
        createdAtMs: nowMs - 86400000 - 3600000,
        locked: true,
        lockedBy: "آرش نادری (مدیرعامل)",
        lockedAtLabel: persianDateFromIso(iso1),
      },
    ],
    invoices: [
      {
        id: "inv-demo-1",
        supplierName: "رستر قهوه تخصصی سپهر",
        category: "مواد اولیه و طعم‌دهنده",
        invoiceNumber: "F-1404-882",
        dateIso: iso2,
        dateLabel: persianDateFromIso(iso2),
        dueDateIso: isoPlus12,
        totalAmount: 25600000,
        paidAmount: 15000000,
        isOfficial: true,
        vatPercent: 10,
        paymentMethod: "credit",
        syncedToInventory: true,
        linkedItems: [
          {
            itemId: "قهوه و بار گرم__دانه اسپرسو عربیکا ۷۰/۳۰",
            itemName: "دانه اسپرسو عربیکا ۷۰/۳۰",
            quantity: 20,
            unit: "کیلوگرم",
            unitPrice: 1280000,
          },
        ],
        payments: [
          {
            id: "pay-demo-1",
            amount: 15000000,
            method: "sheba",
            dateIso: iso2,
            dateLabel: persianDateFromIso(iso2),
            refCode: "IR40492184",
            recordedBy: "مهسا رضایی (مسئول مالی)",
          },
        ],
        location: "central",
        note: "خرید دانه رست تازه برای دو شعبه — مانده با چک یا پایا",
        recordedBy: "مهسا رضایی (مسئول مالی)",
        createdAtMs: nowMs - 86400000 * 2,
      },
      {
        id: "inv-demo-2",
        supplierName: "پخش لبنیات مزرعه سبز",
        category: "لبنیات و شیر",
        invoiceNumber: "F-1404-904",
        dateIso: iso1,
        dateLabel: persianDateFromIso(iso1),
        dueDateIso: iso1,
        totalAmount: 8400000,
        paidAmount: 8400000,
        isOfficial: false,
        paymentMethod: "cash",
        syncedToInventory: true,
        linkedItems: [
          {
            itemId: "لبنیات و شیر__شیر پرچرب باریستا",
            itemName: "شیر پرچرب باریستا",
            quantity: 120,
            unit: "لیتر",
            unitPrice: 52000,
          },
        ],
        payments: [
          {
            id: "pay-demo-2",
            amount: 8400000,
            method: "card",
            dateIso: iso1,
            dateLabel: persianDateFromIso(iso1),
            refCode: "6219-8410",
            recordedBy: "سهیل مرادی (سرپرست شعبه ۱)",
          },
        ],
        location: "branch1",
        note: "تحویل هفتگی شیر باریستا و خامه",
        recordedBy: "سهیل مرادی (سرپرست شعبه ۱)",
        createdAtMs: nowMs - 86400000,
      },
      {
        id: "inv-demo-3",
        supplierName: "صنایع بسته‌بندی و ظروف نگین",
        category: "بسته‌بندی و ظروف",
        invoiceNumber: "F-1404-911",
        dateIso: iso3,
        dateLabel: persianDateFromIso(iso3),
        dueDateIso: isoPlus4,
        totalAmount: 14950000,
        paidAmount: 0,
        isOfficial: true,
        vatPercent: 10,
        paymentMethod: "check",
        syncedToInventory: true,
        location: "branch1",
        note: "لیوان بیرون‌بر کرافت و جعبه کیک — پرداخت با چک صیادی",
        recordedBy: "مهسا رضایی (مسئول مالی)",
        createdAtMs: nowMs - 86400000 * 3,
      },
      {
        id: "inv-demo-4",
        supplierName: "پروتئین و گوشت تازه پارس",
        category: "سایر",
        invoiceNumber: "F-1404-919",
        dateIso: iso0,
        dateLabel: persianDateFromIso(iso0),
        dueDateIso: iso0,
        totalAmount: 11200000,
        paidAmount: 11200000,
        isOfficial: false,
        paymentMethod: "cash",
        syncedToInventory: false,
        location: "central",
        note: "فیله مرغ و برگر دست‌ساز آشپزخانه مرکزی",
        recordedBy: "مهسا رضایی (مسئول مالی)",
        createdAtMs: nowMs - 3600000 * 6,
      },
    ],
    checks: [
      {
        id: "chk-demo-1",
        type: "payable",
        payee: "صنایع بسته‌بندی و ظروف نگین",
        bankName: "بانک سامان",
        checkNumber: "482910",
        sayyadId: "4120987654321098",
        sayyadStatus: "confirmed",
        location: "branch1",
        linkedInvoiceId: "inv-demo-3",
        amount: 14950000,
        dueDateIso: isoPlus4,
        dueDateLabel: persianDateFromIso(isoPlus4),
        status: "pending",
        note: "سررسید نزدیک — در سامانه صیاد تأیید شده است",
        createdAtMs: nowMs - 86400000 * 3,
      },
      {
        id: "chk-demo-2",
        type: "payable",
        payee: "رستر قهوه تخصصی سپهر",
        bankName: "بانک ملت",
        checkNumber: "775104",
        sayyadId: "4120112233445566",
        sayyadStatus: "registered",
        location: "central",
        linkedInvoiceId: "inv-demo-1",
        amount: 10600000,
        dueDateIso: isoPlus12,
        dueDateLabel: persianDateFromIso(isoPlus12),
        status: "pending",
        note: "مانده فاکتور خرید دانه اسپرسو",
        createdAtMs: nowMs - 86400000 * 2,
      },
      {
        id: "chk-demo-3",
        type: "payable",
        payee: "تجهیزات کافه و سرویس دستگاه اسپرسو آریا",
        bankName: "بانک پاسارگاد",
        checkNumber: "319422",
        sayyadId: "4120998877665544",
        sayyadStatus: "confirmed",
        location: "all",
        amount: 9500000,
        dueDateIso: isoMinus5,
        dueDateLabel: persianDateFromIso(isoMinus5),
        status: "cleared",
        note: "سرویس دوره‌ای دستگاه اسپرسو و آسیاب‌ها — پاس شد",
        createdAtMs: nowMs - 86400000 * 14,
      },
    ],
    fixedExpenses: [
      {
        id: "fx-demo-1",
        title: "اجاره ماهانه شعبه ولیعصر",
        category: "اجاره",
        amount: 48000000,
        location: "branch1",
        dueDayOfMonth: 5,
        paidThisMonth: true,
        note: "پرداخت‌شده از حساب شرکتی",
      },
      {
        id: "fx-demo-2",
        title: "اجاره ماهانه شعبه الهیه (مرکزی)",
        category: "اجاره",
        amount: 62000000,
        location: "central",
        dueDayOfMonth: 5,
        paidThisMonth: true,
      },
      {
        id: "fx-demo-3",
        title: "قبوض آب، برق تجاری، گاز و اینترنت",
        category: "آب و برق و گاز",
        amount: 11500000,
        location: "all",
        dueDayOfMonth: 18,
        paidThisMonth: false,
      },
      {
        id: "fx-demo-4",
        title: "تبلیغات اینستاگرام و پلتفرم سفارش آنلاین",
        category: "تبلیغات و پیک",
        amount: 9000000,
        location: "all",
        dueDayOfMonth: 22,
        paidThisMonth: false,
      },
    ],
  };
}

export const DEMO_HR_EMPLOYEES: HrEmployee[] = [
  {
    id: "emp-soheil",
    name: "سهیل مرادی",
    roleTitle: "سرپرست شعبه ولیعصر",
    location: "branch1",
    personnelCode: "200",
    joinedAt: "۱۴۰۳/۰۲",
    active: true,
  },
  {
    id: "emp-negar",
    name: "نگار شفیعی",
    roleTitle: "صندوقدار و پذیرش",
    location: "branch1",
    personnelCode: "202",
    joinedAt: "۱۴۰۳/۰۵",
    active: true,
  },
  {
    id: "emp-kianoosh",
    name: "کیانوش فرهادی",
    roleTitle: "سرباریستا (بار گرم و سرد)",
    location: "branch1",
    personnelCode: "201",
    joinedAt: "۱۴۰۳/۰۱",
    active: true,
  },
  {
    id: "emp-parisa",
    name: "پریسا کاظمی",
    roleTitle: "باریستا و ویترین کیک",
    location: "branch1",
    personnelCode: "205",
    joinedAt: "۱۴۰۳/۰۶",
    active: true,
  },
  {
    id: "emp-farhad",
    name: "فرهاد کریمی",
    roleTitle: "مسئول انبار و آشپزخانه مرکزی",
    location: "central",
    personnelCode: "300",
    joinedAt: "۱۴۰۲/۱۰",
    active: true,
  },
  {
    id: "emp-arman",
    name: "آرمان حسینی",
    roleTitle: "سرآشپز خط گرم",
    location: "central",
    personnelCode: "304",
    joinedAt: "۱۴۰۳/۰۳",
    active: true,
  },
  {
    id: "emp-tara",
    name: "تارا بهرامی",
    roleTitle: "سالن‌دار و امور مشتریان",
    location: "central",
    personnelCode: "305",
    joinedAt: "۱۴۰۳/۰۷",
    active: true,
  },
];

export const DEMO_HR_SCHEDULE: HrWeeklySchedule = {
  "emp-soheil": {
    sat: { shift: "۸-۱۶", duties: ["inventory"] },
    sun: { shift: "۱۶-۲۴", duties: [] },
    mon: { shift: "۸-۱۶", duties: ["inventory"] },
    tue: { shift: "۱۶-۲۴", duties: [] },
    wed: { shift: "۸-۱۶", duties: ["waste"] },
    thu: { shift: "۱۶-۲۴", duties: [] },
    fri: { shift: "off", duties: [] },
  },
  "emp-negar": {
    sat: { shift: "۱۵-۲۴", duties: [] },
    sun: { shift: "۱۵-۲۴", duties: [] },
    mon: { shift: "off", duties: [] },
    tue: { shift: "۱۵-۲۴", duties: [] },
    wed: { shift: "۱۵-۲۴", duties: ["vitrine"] },
    thu: { shift: "۱۶-۲۴", duties: [] },
    fri: { shift: "۱۶-۲۴", duties: [] },
  },
  "emp-kianoosh": {
    sat: { shift: "۸-۱۶", duties: ["vitrine"] },
    sun: { shift: "۸-۱۶", duties: ["inventory"] },
    mon: { shift: "۱۶-۲۴", duties: ["mop"] },
    tue: { shift: "off", duties: [] },
    wed: { shift: "۸-۱۶", duties: ["inventory", "waste"] },
    thu: { shift: "۱۶-۲۴", duties: ["vitrine"] },
    fri: { shift: "۱۶-۲۴", duties: ["mop"] },
  },
  "emp-parisa": {
    sat: { shift: "۱۶-۲۴", duties: ["vitrine"] },
    sun: { shift: "off", duties: [] },
    mon: { shift: "۸-۱۶", duties: ["vitrine"] },
    tue: { shift: "۸-۱۶", duties: ["restroom"] },
    wed: { shift: "۱۶-۲۴", duties: ["mop"] },
    thu: { shift: "۸-۱۶", duties: ["vitrine"] },
    fri: { shift: "۱۶-۲۴", duties: [] },
  },
  "emp-farhad": {
    sat: { shift: "۷:۳۰-۱۶", duties: ["inventory", "waste"] },
    sun: { shift: "۷:۳۰-۱۶", duties: ["inventory"] },
    mon: { shift: "۷:۳۰-۱۶", duties: ["inventory"] },
    tue: { shift: "۷:۳۰-۱۶", duties: ["inventory", "waste"] },
    wed: { shift: "۷:۳۰-۱۶", duties: ["inventory"] },
    thu: { shift: "۷:۳۰-۱۶", duties: ["inventory"] },
    fri: { shift: "off", duties: [] },
  },
  "emp-arman": {
    sat: { shift: "۹-۱۸", duties: ["waste"] },
    sun: { shift: "۹-۱۸", duties: [] },
    mon: { shift: "۹-۱۸", duties: ["mop"] },
    tue: { shift: "۹-۱۸", duties: [] },
    wed: { shift: "off", duties: [] },
    thu: { shift: "۱۵-۲۴", duties: [] },
    fri: { shift: "۱۵-۲۴", duties: ["waste"] },
  },
  "emp-tara": {
    sat: { shift: "۱۵-۲۴", duties: ["restroom"] },
    sun: { shift: "۱۵-۲۴", duties: ["mop"] },
    mon: { shift: "۱۵-۲۴", duties: [] },
    tue: { shift: "۱۵-۲۴", duties: ["vitrine"] },
    wed: { shift: "۱۵-۲۴", duties: [] },
    thu: { shift: "off", duties: [] },
    fri: { shift: "۱۵-۲۴", duties: ["mop"] },
  },
};

export const DEMO_CLOSING_CHECKLIST: HrChecklistSection[] = [
  {
    id: "sec-bar",
    title: "بار گرم و سرد (اسپرسو و نوشیدنی)",
    subtitle: "بک‌واش دستگاه اسپرسو، آسیاب، یخچال بار و نظافت کانتر",
    items: [
      { id: "bar-1", text: "بک‌واش کامل گروپ‌های دستگاه اسپرسو و خاموش کردن بویلر", critical: true },
      { id: "bar-2", text: "خاموش کردن و تمیزکاری هاپر آسیاب‌ها" },
      { id: "bar-3", text: "شستشوی کامل پیچرها، تمپر و نازل بخار" },
      { id: "bar-4", text: "انتقال تمام شیرها و سیروپ‌های یخچالی به یخچال بار", critical: true },
      { id: "bar-5", text: "بررسی دمای یخچال زیرکانتری و یخ‌ساز", critical: true },
      { id: "bar-6", text: "ضدعفونی کانتر بار و شستشوی دستمال‌ها" },
    ],
  },
  {
    id: "sec-kitchen",
    title: "آشپزخانه و سردخانه",
    subtitle: "تجهیزات پخت، شیر گاز، برچسب تاریخ مصرف و فریزرها",
    items: [
      { id: "kit-1", text: "بستن شیر اصلی گاز و خاموش کردن گریل و فر", critical: true },
      { id: "kit-2", text: "سلفون‌کشی و برچسب تاریخ روی تمام مواد آماده‌سازی", critical: true },
      { id: "kit-3", text: "اطمینان از روشن بودن یخچال پروتئین و فریزر ایستاده", critical: true },
      { id: "kit-4", text: "شستشوی کامل ظروف، بنماری‌ها و تخته‌های کار" },
      { id: "kit-5", text: "تخلیه سطل‌های زباله و طی‌کشی کف آشپزخانه" },
    ],
  },
  {
    id: "sec-hall",
    title: "سالن، ویترین کیک و صندوق",
    subtitle: "بستن صندوق شب، نظافت سالن و نگهداری کیک‌ها",
    items: [
      { id: "hall-1", text: "ثبت نهایی بستن صندوق شب و تطبیق کارتخوان در سامانه", critical: true },
      { id: "hall-2", text: "سلفون‌کشی کیک‌ها و انتقال به یخچال ویترین", critical: true },
      { id: "hall-3", text: "نظافت میزها، صندلی‌ها و سرویس بهداشتی مهمان" },
      { id: "hall-4", text: "خاموش کردن سیستم صوتی، اسپیکر و تهویه سالن" },
    ],
  },
  {
    id: "sec-safety",
    title: "ایمنی و قفل نهایی قبل از خروج",
    subtitle: "کنترل نهایی پیش از ترک شعبه توسط مسئول شیفت شب",
    items: [
      { id: "saf-1", text: "خاموش بودن تمام روشنایی‌های غیرضروری", critical: true },
      { id: "saf-2", text: "فعال بودن دوربین‌ها و روشن ماندن تجهیزات سرمایشی حیاتی", critical: true },
      { id: "saf-3", text: "قفل بودن درب ورودی و کرکره شعبه", critical: true },
    ],
  },
];

export const DEMO_CULTURE_SECTIONS: HrCultureSection[] = [
  {
    id: "cult-quality",
    title: "۱. استاندارد کیفیت سرو و تازگی مواد اولیه",
    icon: "heart",
    bullets: [
      "رعایت اصل FEFO (مصرف زودتر اقلام با انقضای نزدیک‌تر) در بار و آشپزخانه الزامی است.",
      "هر نوشیدنی و غذا باید دقیقاً مطابق رسپی استاندارد مجموعه و با ظاهر آراسته سرو شود.",
      "احترام، آرامش و خوش‌برخوردی با مهمان در تمام ساعات شلوغ اولویت نخست تیم است.",
    ],
  },
  {
    id: "cult-ops",
    title: "۲. نظم شیفت، بهداشت و تحویل ایستگاه کاری",
    icon: "shield",
    bullets: [
      "حضور در شعبه حداقل ۱۰ دقیقه پیش از شروع شیفت با یونیفرم تمیز و آراسته.",
      "هماهنگی مرخصی یا تعویض شیفت حداقل ۴۸ ساعت قبل با سرپرست شعبه.",
      "تحویل تمیز و کامل بار و آشپزخانه به شیفت بعدی نشانه حرفه‌ای‌گری تیم است.",
    ],
  },
  {
    id: "cult-closing",
    title: "۳. چک‌لیست پایان شیفت و دقت در ثبت انبار",
    icon: "sparkles",
    bullets: [
      "تکمیل ۱۰۰٪ چک‌لیست بستن شعبه در پایان شب، به‌ویژه کنترل شیر گاز، اسپرسو و یخچال‌ها.",
      "ثبت شفاف و به‌موقع ضایعات در سامانه به جای پنهان‌کاری؛ هدف کاهش پرت و بهبود فرآیند است.",
    ],
  },
  {
    id: "cult-kpi",
    title: "۴. نظام شفاف ارزیابی عملکرد (KPI) و پاداش",
    icon: "award",
    bullets: [
      "امتیاز پایه عملکرد هر عضو تیم ۷۵ از ۱۰۰ است و با تکمیل چک‌لیست‌ها و تشویق‌ها افزایش می‌یابد.",
      "پاداش پایان ماه بر اساس امتیاز KPI، وقت‌شناسی و کاهش ضایعات به‌صورت شفاف محاسبه می‌شود.",
    ],
  },
];

export function buildDemoHrState(nowMs = Date.now()): HrStateData {
  const iso0 = isoDaysFromNow(0, nowMs);
  const iso1 = isoDaysFromNow(-1, nowMs);
  const iso2 = isoDaysFromNow(-2, nowMs);

  const allChecklistIds = DEMO_CLOSING_CHECKLIST.flatMap((s) => s.items.map((i) => i.id));
  const submissions: HrChecklistSubmission[] = [
    {
      id: "chk-sub-demo-1",
      dateLabel: persianDateFromIso(iso1),
      createdAtMs: nowMs - 86400000,
      location: "branch1",
      submittedBy: "کیانوش فرهادی (باریستا / پرسنل)",
      responsibleEmployeeId: "emp-kianoosh",
      responsibleEmployeeName: "کیانوش فرهادی",
      checkedItemIds: allChecklistIds,
      totalItems: allChecklistIds.length,
      completionPercent: 100,
      missingCriticalCount: 0,
      note: "تحویل کامل بار و آشپزخانه بدون نقص",
      supervisorStatus: "approved",
      supervisorBy: "سهیل مرادی (سرپرست شعبه ۱)",
      supervisorNote: "بسیار منظم و کامل",
    },
    {
      id: "chk-sub-demo-2",
      dateLabel: persianDateFromIso(iso0),
      createdAtMs: nowMs - 3600000 * 2,
      location: "branch1",
      submittedBy: "پریسا کاظمی",
      responsibleEmployeeId: "emp-parisa",
      responsibleEmployeeName: "پریسا کاظمی",
      checkedItemIds: allChecklistIds.slice(0, allChecklistIds.length - 1),
      totalItems: allChecklistIds.length,
      completionPercent: Math.round(((allChecklistIds.length - 1) / allChecklistIds.length) * 100),
      missingCriticalCount: 1,
      note: "در انتظار بررسی نهایی سرپرست",
      supervisorStatus: "pending",
    },
  ];

  const behaviorLogs: HrBehaviorLog[] = [
    {
      id: "hr-log-demo-1",
      employeeId: "emp-kianoosh",
      employeeName: "کیانوش فرهادی",
      kind: "reward",
      category: "اجرای بی‌نقص چک‌لیست شب و نظافت ایستگاه",
      points: 6,
      note: "بک‌واش دقیق دستگاه اسپرسو و چیدمان منظم بار در شیفت شلوغ",
      dateLabel: persianDateFromIso(iso1),
      createdAtMs: nowMs - 86400000,
      recordedBy: "سهیل مرادی (سرپرست شعبه ۱)",
      location: "branch1",
    },
    {
      id: "hr-log-demo-2",
      employeeId: "emp-farhad",
      employeeName: "فرهاد کریمی",
      kind: "reward",
      category: "دقت در انبارگردانی و کاهش ضایعات",
      points: 8,
      note: "کاهش ۱۵ درصدی پرت لبنیات با اجرای دقیق چیدمان FEFO",
      dateLabel: persianDateFromIso(iso2),
      createdAtMs: nowMs - 86400000 * 2,
      recordedBy: "آرش نادری (مدیرعامل)",
      location: "central",
    },
    {
      id: "hr-log-demo-3",
      employeeId: "emp-negar",
      employeeName: "نگار شفیعی",
      kind: "reward",
      category: "خوش‌برخوردی و جلب رضایت مشتری",
      points: 8,
      note: "بازخورد عالی مهمان‌ها در سرعت ثبت سفارش و مدیریت پیک عصر",
      dateLabel: persianDateFromIso(iso0),
      createdAtMs: nowMs - 3600000 * 5,
      recordedBy: "سهیل مرادی (سرپرست شعبه ۱)",
      location: "branch1",
    },
    {
      id: "hr-log-demo-4",
      employeeId: "emp-tara",
      employeeName: "تارا بهرامی",
      kind: "notice",
      category: "تأخیر در ورود به شیفت",
      points: -3,
      note: "۲۰ دقیقه تأخیر در شروع شیفت عصر",
      dateLabel: persianDateFromIso(iso2),
      createdAtMs: nowMs - 86400000 * 2,
      recordedBy: "آرش نادری (مدیرعامل)",
      location: "central",
    },
  ];

  return {
    scheduleTitle: "برنامه شیفت هفتگی پرسنل شعب — هفته جاری",
    dutySymbols: DEFAULT_DUTY_SYMBOLS,
    employees: DEMO_HR_EMPLOYEES,
    schedule: DEMO_HR_SCHEDULE,
    checklistSections: DEMO_CLOSING_CHECKLIST,
    checklistSubmissions: submissions,
    behaviorLogs,
    cultureSections: DEMO_CULTURE_SECTIONS,
    rewardCategories: REWARD_CATEGORIES,
    noticeCategories: NOTICE_CATEGORIES,
    warningCategories: WARNING_CATEGORIES,
  };
}

export function buildDemoWasteLog(nowMs = Date.now()): WasteEntry[] {
  const fmt = (ms: number) =>
    new Date(ms).toLocaleString("fa-IR", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });

  return [
    {
      id: "wst-demo-1",
      at: fmt(nowMs - 3600000 * 6),
      atMs: nowMs - 3600000 * 6,
      location: "branch1",
      locationLabel: DEMO_LOCATIONS.branch1,
      itemId: "لبنیات و شیر__شیر پرچرب باریستا",
      itemName: "شیر پرچرب باریستا",
      category: "لبنیات و شیر",
      unit: "لیتر",
      quantity: 3,
      unitPrice: 52000,
      reason: "گذشتن تاریخ انقضا",
      note: "پاکت‌های بازشده پایان شیفت شب",
      by: "کیانوش فرهادی (باریستا / پرسنل)",
    },
    {
      id: "wst-demo-2",
      at: fmt(nowMs - 86400000),
      atMs: nowMs - 86400000,
      location: "branch1",
      locationLabel: DEMO_LOCATIONS.branch1,
      itemId: "کیک و دسر__کروسان کره‌ای کلاسیک",
      itemName: "کروسان کره‌ای کلاسیک",
      category: "کیک و دسر",
      unit: "عدد",
      quantity: 4,
      unitPrice: 78000,
      reason: "گذشتن تاریخ انقضا",
      note: "باقی‌مانده ویترین پایان روز",
      by: "سهیل مرادی (سرپرست شعبه ۱)",
    },
    {
      id: "wst-demo-3",
      at: fmt(nowMs - 86400000 * 1.6),
      atMs: nowMs - 86400000 * 1.6,
      location: "central",
      locationLabel: DEMO_LOCATIONS.central,
      itemId: "میوه و سبزیجات تازه__توت‌فرنگی و بلوبری تازه",
      itemName: "توت‌فرنگی و بلوبری تازه",
      category: "میوه و سبزیجات تازه",
      unit: "سبد",
      quantity: 1,
      unitPrice: 290000,
      reason: "فساد یا خرابی کالا",
      note: "آسیب‌دیدگی حین حمل تأمین‌کننده",
      by: "فرهاد کریمی (انبار مرکزی)",
    },
    {
      id: "wst-demo-4",
      at: fmt(nowMs - 86400000 * 2.3),
      atMs: nowMs - 86400000 * 2.3,
      location: "branch1",
      locationLabel: DEMO_LOCATIONS.branch1,
      itemId: "قهوه و بار گرم__دانه اسپرسو عربیکا ۷۰/۳۰",
      itemName: "دانه اسپرسو عربیکا ۷۰/۳۰",
      category: "قهوه و بار گرم",
      unit: "کیلوگرم",
      quantity: 0.5,
      unitPrice: 1280000,
      reason: "خطای آماده‌سازی پرسنل",
      note: "تنظیم مجدد درجه آسیاب صبح",
      by: "کیانوش فرهادی (باریستا / پرسنل)",
    },
  ];
}

export function buildDemoAuditLog(nowMs = Date.now()): AuditEntry[] {
  const fmt = (ms: number) =>
    new Date(ms).toLocaleString("fa-IR", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });

  return [
    {
      id: "aud-demo-1",
      at: fmt(nowMs - 3600000 * 2),
      atMs: nowMs - 3600000 * 2,
      location: "branch1",
      locationLabel: DEMO_LOCATIONS.branch1,
      action: "qty_edit",
      label: "شمارش سریع موجودی بار گرم (۴ قلم)",
      summary: "به‌روزرسانی موجودی دانه اسپرسو و شیر باریستا",
      by: "کیانوش فرهادی (باریستا / پرسنل)",
    },
    {
      id: "aud-demo-2",
      at: fmt(nowMs - 3600000 * 4),
      atMs: nowMs - 3600000 * 4,
      location: "central",
      locationLabel: DEMO_LOCATIONS.central,
      action: "order_ship",
      label: "ارسال حواله سفارش B209C8 برای شعبه ولیعصر (۱)",
      summary: "۳ قلم کیک و پروتئین با خودروی یخچال‌دار ارسال شد",
      by: "فرهاد کریمی (انبار مرکزی)",
    },
    {
      id: "aud-demo-3",
      at: fmt(nowMs - 3600000 * 6),
      atMs: nowMs - 3600000 * 6,
      location: "branch1",
      locationLabel: DEMO_LOCATIONS.branch1,
      action: "waste",
      label: "ثبت ضایعات شیر پرچرب باریستا (۳ لیتر)",
      summary: "گذشتن تاریخ انقضا",
      by: "کیانوش فرهادی (باریستا / پرسنل)",
    },
    {
      id: "aud-demo-4",
      at: fmt(nowMs - 86400000),
      atMs: nowMs - 86400000,
      location: "central",
      locationLabel: DEMO_LOCATIONS.central,
      action: "order_receive",
      label: "تأیید دریافت کامل سفارش C315E1 و افزایش موجودی",
      summary: "۳ قلم با موجودی انبار همگام‌سازی شد",
      by: "آرش نادری (مدیرعامل)",
    },
    {
      id: "aud-demo-5",
      at: fmt(nowMs - 86400000 * 1.8),
      atMs: nowMs - 86400000 * 1.8,
      location: "branch1",
      locationLabel: DEMO_LOCATIONS.branch1,
      action: "stocktake",
      label: "ثبت انبارگردانی پایان هفته شعبه ولیعصر (۱)",
      summary: "مغایرت کمتر از ۱.۲ درصد",
      by: "سهیل مرادی (سرپرست شعبه ۱)",
    },
  ];
}

export function buildDemoSmsSettings() {
  return {
    enabled: true,
    autoOnShip: true,
    autoOnReceive: false,
    multiPartSms: true,
    partCharLimit: 140,
    templates: {
      order_created: "تراز | ثبت درخواست {branch} — {count} قلم، کد {code}",
      order_shipped: "تراز | سفارش {code} برای {branch} ارسال شد: {items}",
      order_received: "تراز | {branch} دریافت سفارش {code} را تأیید کرد.",
    },
    recipients: {
      branch1: ["09120001003"],
      central: ["09120001006"],
      warehouse: ["09120001006"],
    },
    extraNumbers: [],
    patterns: {
      order_created: { id: "", vars: ["code", "branch", "items"] },
      order_shipped: { id: "", vars: ["code", "branch", "items"] },
      order_received: { id: "", vars: ["code", "branch"] },
    },
  };
}

export function buildFullDemoStoreSnapshot(
  hashFn: (password: string) => { hash: string; salt: string },
  nowMs = Date.now()
): Record<string, { value: string; updatedAt: number }> {
  const snap: Record<string, { value: string; updatedAt: number }> = {
    "boteh-demo-seed-version": { value: DEMO_SEED_VERSION, updatedAt: nowMs },
    "boteh-users": { value: JSON.stringify(buildDemoUsers(hashFn, nowMs)), updatedAt: nowMs },
    "boteh-brand-config": { value: JSON.stringify(DEMO_BRAND_CONFIG), updatedAt: nowMs },
    "boteh-catalog-meta": {
      value: JSON.stringify({ categories: DEMO_CATEGORIES, units: DEMO_UNITS }),
      updatedAt: nowMs,
    },
    "boteh-central-orders": { value: JSON.stringify(buildDemoOrders(nowMs)), updatedAt: nowMs },
    "boteh-finance-data": { value: JSON.stringify(buildDemoFinanceState(nowMs)), updatedAt: nowMs },
    "boteh-hr-data": { value: JSON.stringify(buildDemoHrState(nowMs)), updatedAt: nowMs },
    "boteh-waste-log": { value: JSON.stringify(buildDemoWasteLog(nowMs)), updatedAt: nowMs },
    "boteh-audit-log": { value: JSON.stringify(buildDemoAuditLog(nowMs)), updatedAt: nowMs },
    "boteh-sms-settings": { value: JSON.stringify(buildDemoSmsSettings()), updatedAt: nowMs },
    "boteh-sms-log": { value: JSON.stringify([]), updatedAt: nowMs },
  };

  for (const loc of Object.keys(DEMO_LOCATIONS)) {
    snap[`boteh-inventory-items:${loc}`] = {
      value: JSON.stringify(buildDemoInventory(loc, nowMs)),
      updatedAt: nowMs,
    };
    snap[`boteh-order-suggestions:${loc}`] = {
      value: "[]",
      updatedAt: nowMs,
    };
  }

  snap["boteh-shift-note:branch1"] = {
    value: JSON.stringify({
      text: "شیفت عصر: سفارش دانه اسپرسو و شیر برای فردا صبح ثبت شده است؛ کروسان‌های تازه ساعت ۱۷ می‌رسند.",
      by: "سهیل مرادی (سرپرست شعبه ۱)",
      at: "امروز",
    }),
    updatedAt: nowMs,
  };

  return snap;
}
