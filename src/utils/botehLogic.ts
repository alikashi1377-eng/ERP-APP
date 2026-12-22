import crypto from "crypto";

export const LOCATIONS: Record<string, string> = {
  branch1: "شعبه ولیعصر (۱)",
  central: "شعبه الهیه (مرکزی)",
  warehouse: "انبار و آشپزخانه مرکزی",
};

export interface BrandFeatures {
  showVoiceSearch: boolean;
  showQrScanner: boolean;
  showPinnedAndFastCount: boolean;
  showShiftNote: boolean;
  showStocktake: boolean;
  showWasteAndKardex: boolean;
  showSmartOrderTools: boolean;
  showReportsTab: boolean;
  showHrDepartment: boolean;
  showFinanceDepartment?: boolean;
}

export const DEFAULT_BRAND_FEATURES: BrandFeatures = {
  showVoiceSearch: true,
  showQrScanner: true,
  showPinnedAndFastCount: true,
  showShiftNote: true,
  showStocktake: true,
  showWasteAndKardex: true,
  showSmartOrderTools: true,
  showReportsTab: true,
  showHrDepartment: true,
  showFinanceDepartment: true,
};

export interface BrandThemePreset {
  id: string;
  label: string;
  description: string;
  primary: string;
  accent: string;
  bg: string;
  subtle: string;
  border: string;
}

export const BRAND_THEMES: BrandThemePreset[] = [
  {
    id: "boteh",
    label: "سبز کلاسیک",
    description: "سبز تیره و نعنایی — مناسب کافه، نوشیدنی طبیعی و فروشگاه",
    primary: "#002D1E",
    accent: "#3F7D4C",
    bg: "#EAF6F3",
    subtle: "#F7FBF4",
    border: "#DCE6D3",
  },
  {
    id: "espresso",
    label: "قهوه و کافه‌رستوران",
    description: "قهوه‌ای اسپرسو و کرم گرم — مناسب کافه، بیکری و رستوران",
    primary: "#2C1810",
    accent: "#9C5A32",
    bg: "#F5EFEA",
    subtle: "#FCF9F6",
    border: "#E2D5C8",
  },
  {
    id: "ocean",
    label: "آبی کلاسیک و فروشگاهی",
    description: "سرمه‌ای و آبی روشن — مناسب لبنیات، پروتئینی و پخش مرکزی",
    primary: "#0F2942",
    accent: "#1D63B8",
    bg: "#EBF2F7",
    subtle: "#F5F9FC",
    border: "#CEDCE8",
  },
  {
    id: "berry",
    label: "زرشکی قنادی و شیرینی",
    description: "زرشکی تیره و رز ملایم — مناسب قنادی، شیرینی‌پزی و شکلات",
    primary: "#3B0D1E",
    accent: "#9D2853",
    bg: "#F7EDF1",
    subtle: "#FCF7F9",
    border: "#E5CCD5",
  },
];

export interface BrandConfig {
  brandName: string;
  tagline: string;
  primaryColor: string;
  accentColor: string;
  themeId?: string;
  logoDataUrl?: string;
  defaultDarkMode?: boolean;
  features?: Partial<BrandFeatures>;
  locations: Record<string, string>;
}

export const DEFAULT_BRAND_CONFIG: BrandConfig = {
  brandName: "تراز",
  tagline: "سامانه یکپارچه مدیریت شعب کافه و رستوران",
  primaryColor: "#2C1810",
  accentColor: "#9C5A32",
  themeId: "espresso",
  logoDataUrl: "",
  defaultDarkMode: false,
  features: { ...DEFAULT_BRAND_FEATURES },
  locations: { ...LOCATIONS },
};

export function resolveBrandFeatures(cfg?: Partial<BrandConfig> | null): BrandFeatures {
  return {
    ...DEFAULT_BRAND_FEATURES,
    ...(cfg?.features || {}),
  };
}

export function resolveBrandTheme(
  cfgOrId?: Partial<BrandConfig> | string | null
): BrandThemePreset {
  const id = typeof cfgOrId === "string" ? cfgOrId : cfgOrId?.themeId;
  const found = BRAND_THEMES.find((t) => t.id === id);
  return found || BRAND_THEMES[0];
}

export const WASTE_REASONS: string[] = [
  "فساد یا خرابی کالا",
  "گذشتن تاریخ انقضا",
  "شکستگی یا آسیب فیزیکی",
  "خطای آماده‌سازی پرسنل",
  "کیفیت نامناسب تأمین‌کننده",
  "سایر",
];

export interface WasteEntry {
  id: string;
  at: string;
  atMs: number;
  location: string;
  locationLabel: string;
  itemId: string;
  itemName: string;
  category: string;
  unit: string;
  quantity: number;
  unitPrice?: number;
  reason: string;
  reasonLabel?: string;
  note?: string;
  by: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  atMs: number;
  location: string;
  locationLabel?: string;
  action: "qty_edit" | "waste" | "stocktake" | "order_ship" | "order_receive" | "item_edit";
  label: string;
  summary?: string;
  details?: string;
  by: string;
}

export const ROLES: Record<string, string> = {
  ceo: "مدیرعامل",
  accountant: "مسئول مالی / حسابدار",
  branch_manager: "سرپرست شعبه",
  cashier: "صندوقدار",
  staff: "کارمند",
};

export const ACTION_TO_STATUS: Record<string, string> = {
  load: "در حال بارگیری",
  ship: "ارسال شد",
  quick_ship: "ارسال شد",
  receive: "دریافت شد",
};

export const DEFAULT_CATEGORY_ORDER: string[] = [
  "جلاتو",
  "سوربتو",
  "بستنی سنتی",
  "بستنی دستگاه",
  "فالوده",
  "کیک و شیرینی",
  "میوه تازه",
  "میوه منجمد",
  "مایه‌های آماده",
  "شیر",
  "سیروپ‌ها",
  "مواد خشک",
  "مواد تزئینی",
  "بسته‌بندی و ظروف",
  "اقلام مصرفی",
  "مواد شوینده",
  "نوشیدنی‌ها",
];

export const DEFAULT_UNITS: string[] = [
  "بنماری",
  "سبد",
  "لیتر",
  "عدد",
  "کارتن",
  "گونی",
  "بسته",
  "کیلو",
  "کیلوگرم",
  "سینی",
];

export function toEnglishDigits(s: unknown): string {
  if (s == null) return "";
  return String(s).replace(/[۰-۹٠-٩]/g, (c) => {
    const a = "۰۱۲۳۴۵۶۷۸۹";
    const b = "٠١٢٣٤٥٦٧٨٩";
    const i = a.indexOf(c);
    return i > -1 ? String(i) : String(b.indexOf(c));
  });
}

export function normalizePhone(v: unknown): string {
  let s = toEnglishDigits(v).replace(/[^\d+]/g, "");
  if (s.startsWith("+98")) s = "0" + s.slice(3);
  else if (s.startsWith("0098")) s = "0" + s.slice(4);
  else if (s.startsWith("98") && s.length === 12) s = "0" + s.slice(2);
  else if (s.length === 10 && s.startsWith("9")) s = "0" + s;
  return /^09\d{9}$/.test(s) ? s : "";
}

export function normalizeCode(v: unknown): string {
  return String(v || "").trim().toLowerCase().replace(/\s+/g, "");
}

export function orderCode(id: unknown): string {
  return String(id || "").slice(-6).toUpperCase();
}

export function renderTemplate(tpl: string, vars: Record<string, unknown>): string {
  return String(tpl || "").replace(/\{(\w+)\}/g, (_, k) =>
    vars[k] === undefined || vars[k] === null ? "" : String(vars[k])
  );
}

/**
 * پاک‌سازی نام شعبه برای پترن ۵۷۳۲۹۱ ملی‌پیامک («از شعبه {1}») تا عبارت «شعبه شعبه ۱» ایجاد نشود.
 */
export function shortBranchLabel(branchLabel: string): string {
  const s = String(branchLabel || "").trim();
  const stripped = s.replace(/^شعبه\s+/u, "").trim();
  return stripped || s;
}

export interface OrderItemLine {
  itemId: string;
  name: string;
  unit: string;
  quantity: number;
  shippedQty?: number;
  receivedQty?: number;
  discrepancyNote?: string;
}

export interface OrderRecord {
  id: string;
  clientId?: string;
  sourceLocation: string;
  sourceLabel?: string;
  requestedBy: string;
  createdAt: string;
  createdAtMs: number;
  status: string;
  items: OrderItemLine[];
  history: Array<{ status: string; at: string; by: string; note?: string }>;
  stockOut?: boolean;
  stockIn?: boolean;
  shippedBy?: string;
  receivedBy?: string;
  loadingBy?: string;
  shipNote?: string;
  receiveNote?: string;
  hasDiscrepancy?: boolean;
  updatedAt?: string;
  updatedAtMs?: number;
}

/**
 * تکه کردن هوشمند فهرست اقلام یک سفارش به چند بخش، به‌گونه‌ای که طول هر بخش
 * از maxChunkLen (مثلاً ۱۴۰ کاراکتر برای متغیر پترن ملی‌پیامک) بیشتر نشود
 * و اقلام با «...» حذف نشوند بلکه در پیامک دوم/سوم ادامه پیدا کنند.
 */
export function splitOrderItemsIntoChunks(
  items: OrderItemLine[] | undefined,
  maxChunkLen = 140
): string[] {
  const formatted = (items || []).map((l) => {
    const qty = l.shippedQty !== undefined ? l.shippedQty : l.quantity;
    return `${l.name} ×${qty}${l.unit ? " " + l.unit : ""}`;
  });
  if (!formatted.length) return ["—"];

  const rawChunks: string[] = [];
  let current = "";
  for (const part of formatted) {
    const candidate = current ? `${current}، ${part}` : part;
    if (candidate.length <= maxChunkLen) {
      current = candidate;
    } else {
      if (current) rawChunks.push(current);
      current = part.length <= maxChunkLen ? part : part.slice(0, maxChunkLen - 1) + "…";
    }
  }
  if (current) rawChunks.push(current);

  if (rawChunks.length <= 1) return rawChunks;
  return rawChunks.map((c, idx) => `(بخش ${idx + 1}/${rawChunks.length}) ${c}`);
}

/**
 * تکه کردن متن آزاد طولانی به چند پیامک متوالی روی مرز کلمه/ویرگول
 */
export function splitPlainMessage(text: string, maxChunkLen = 150): string[] {
  const clean = String(text || "").trim();
  if (!clean) return [];
  if (clean.length <= maxChunkLen) return [clean];

  const parts: string[] = [];
  let rest = clean;
  while (rest.length > 0) {
    if (rest.length <= maxChunkLen) {
      parts.push(rest);
      break;
    }
    let cut = rest.lastIndexOf("،", maxChunkLen);
    if (cut < Math.floor(maxChunkLen * 0.4)) {
      cut = rest.lastIndexOf(" ", maxChunkLen);
    }
    if (cut < Math.floor(maxChunkLen * 0.4)) {
      cut = maxChunkLen;
    } else {
      cut += 1;
    }
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (parts.length <= 1) return parts;
  return parts.map((p, i) => `(${i + 1}/${parts.length}) ${p}`);
}

export function orderVars(
  order: Partial<OrderRecord> | null | undefined,
  stripBranchPrefix = false,
  customItemsText?: string,
  locationsMap: Record<string, string> = LOCATIONS
) {
  const items = (order?.items || []).map((l) => {
    const qty = l.shippedQty !== undefined ? l.shippedQty : l.quantity;
    return `${l.name} ×${qty}${l.unit ? " " + l.unit : ""}`;
  });
  let itemsText = customItemsText !== undefined ? customItemsText : items.join("، ");
  if (customItemsText === undefined && itemsText.length > 160) {
    itemsText = itemsText.slice(0, 157) + "…";
  }
  const rawBranch =
    order?.sourceLabel ||
    (order?.sourceLocation ? locationsMap[order.sourceLocation] || LOCATIONS[order.sourceLocation] : "") ||
    "شعبه";
  return {
    branch: stripBranchPrefix ? shortBranchLabel(rawBranch) : rawBranch,
    code: orderCode(order?.id),
    count: (order?.items || []).length,
    items: itemsText,
    status: order?.status || "",
    date: new Date().toLocaleString("fa-IR", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
}

export interface InventoryItem {
  id: string;
  group?: string;
  category: string;
  subcategory?: string | null;
  name: string;
  unit: string;
  quantity: number;
  minThreshold: number;
  unitPrice?: number;
  barcode?: string;
  expiresAt?: string; // YYYY-MM-DD تاریخ انقضا برای کنترل FEFO
  batchNote?: string;
}

/**
 * تولید کد یکتای قفسه / بارکد (SKU) برای هر کالا جهت اسکن QR یا ورود سریع کد
 */
export function itemSkuCode(itemOrId: { id: string; barcode?: string } | string): string {
  if (typeof itemOrId === "object" && itemOrId?.barcode && String(itemOrId.barcode).trim()) {
    return String(itemOrId.barcode).trim().toUpperCase();
  }
  const rawId = typeof itemOrId === "string" ? itemOrId : String(itemOrId?.id || "");
  let hash = 2166136261;
  for (let i = 0; i < rawId.length; i++) {
    hash ^= rawId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = (Math.abs(hash) % 9000) + 1000;
  return `BT-${num}`;
}

/**
 * جستجو یا تطبیق کالا با کد اسکن‌شده (QR / بارکد / کد ۴ رقمی قفسه) یا عبارت صوتی
 */
export function matchItemByScanOrQuery(
  inventory: InventoryItem[],
  rawInput: string
): InventoryItem[] {
  const cleaned = toEnglishDigits(String(rawInput || ""))
    .replace(/[،,.؟?!]/g, " ")
    .trim();
  if (!cleaned) return [];
  const upper = cleaned.toUpperCase();

  // ۱. تطبیق دقیق با بارکد، SKU (مثل BT-1234 یا فقط 1234) یا شناسه کالا
  const exact = (inventory || []).filter((it) => {
    const sku = itemSkuCode(it);
    const numPart = sku.replace(/^BT-/i, "");
    return (
      String(it.id).toUpperCase() === upper ||
      sku === upper ||
      numPart === upper ||
      (it.barcode && String(it.barcode).trim().toUpperCase() === upper)
    );
  });
  if (exact.length > 0) return exact;

  // ۲. تطبیق با نام یا دسته‌بندی کالا (مناسب جستجوی صوتی فارسی)
  return (inventory || []).filter(
    (it) =>
      it.name.includes(cleaned) ||
      (it.category && it.category.includes(cleaned)) ||
      `${it.category} ${it.name}`.includes(cleaned)
  );
}

export interface KardexEvent {
  id: string;
  at: string;
  atMs: number;
  type: "in" | "out" | "waste";
  typeLabel: string;
  quantity: number;
  unit: string;
  reference: string;
  by: string;
  note?: string;
}

/**
 * استخراج کارتکس (تاریخچهٔ گردش ورود، خروج و ضایعات) یک کالا در شعبهٔ انتخابی
 */
export function computeItemKardex(
  item: { id: string; name: string; unit?: string },
  orders: OrderRecord[],
  wasteLog: WasteEntry[],
  activeLocation: string
): KardexEvent[] {
  const events: KardexEvent[] = [];

  for (const o of orders || []) {
    const line = (o.items || []).find((l) => l.itemId === item.id || l.name === item.name);
    if (!line) continue;

    // اگر شعبه مرکزی است و سفارش ارسال یا دریافت شده -> خروج از انبار مرکزی
    if (
      activeLocation === "central" &&
      (o.status === "ارسال شد" || o.status === "دریافت شد")
    ) {
      const qty = line.shippedQty !== undefined ? Number(line.shippedQty) : Number(line.quantity);
      events.push({
        id: `ord-out-${o.id}`,
        at: o.createdAt || "",
        atMs: o.createdAtMs || 0,
        type: "out",
        typeLabel: `ارسال به ${o.sourceLabel || o.sourceLocation}`,
        quantity: qty,
        unit: line.unit || item.unit || "",
        reference: `سفارش #${orderCode(o.id)}`,
        by: o.requestedBy || "",
        note: o.shipNote,
      });
    }

    // اگر شعبه است و سفارش دریافت شده -> ورود به انبار شعبه
    if (o.sourceLocation === activeLocation && o.status === "دریافت شد") {
      const qty =
        line.receivedQty !== undefined
          ? Number(line.receivedQty)
          : line.shippedQty !== undefined
          ? Number(line.shippedQty)
          : Number(line.quantity);
      events.push({
        id: `ord-in-${o.id}`,
        at: o.createdAt || "",
        atMs: o.createdAtMs || 0,
        type: "in",
        typeLabel: "ورود از شعبه مرکزی",
        quantity: qty,
        unit: line.unit || item.unit || "",
        reference: `سفارش #${orderCode(o.id)}`,
        by: o.requestedBy || "",
        note: o.receiveNote || o.shipNote,
      });
    }
  }

  for (const w of wasteLog || []) {
    if (w.location === activeLocation && (w.itemId === item.id || w.itemName === item.name)) {
      events.push({
        id: `waste-${w.id}`,
        at: w.at,
        atMs: w.atMs || 0,
        type: "waste",
        typeLabel: `ضایعات (${w.reason})`,
        quantity: Number(w.quantity) || 0,
        unit: w.unit || item.unit || "",
        reference: "ثبت ضایعات",
        by: w.by || "",
        note: w.note,
      });
    }
  }

  return events.sort((a, b) => (b.atMs || 0) - (a.atMs || 0));
}

export function applyInventoryDelta(
  inventory: InventoryItem[],
  items: OrderItemLine[],
  mode: "in" | "out"
): { next: InventoryItem[]; touched: number } {
  const list = Array.isArray(inventory) ? inventory : [];
  let touched = 0;
  const next = list.map((it) => {
    const line = (items || []).find((x) => x.itemId === it.id);
    if (!line) return it;
    const rawQty =
      mode === "out"
        ? line.shippedQty !== undefined
          ? line.shippedQty
          : line.quantity
        : line.receivedQty !== undefined
        ? line.receivedQty
        : line.shippedQty !== undefined
        ? line.shippedQty
        : line.quantity;
    const qty = Number(rawQty) || 0;
    if (!qty) return it;
    touched += 1;
    const current = Number(it.quantity) || 0;
    const value = mode === "out" ? Math.max(0, current - qty) : current + qty;
    return { ...it, quantity: value };
  });
  return { next, touched };
}

/**
 * محاسبهٔ مغایرت‌های انبارگردانی کور (Blind Stocktake)
 */
export function computeStocktakeDiffs(
  inventory: InventoryItem[],
  countedMap: Record<string, number>
): Array<{
  id: string;
  name: string;
  category: string;
  unit: string;
  systemQty: number;
  countedQty: number;
  diff: number;
  valueDiff: number;
}> {
  const out: Array<{
    id: string;
    name: string;
    category: string;
    unit: string;
    systemQty: number;
    countedQty: number;
    diff: number;
    valueDiff: number;
  }> = [];
  for (const it of inventory || []) {
    if (countedMap[String(it.id)] === undefined) continue;
    const sys = Number(it.quantity) || 0;
    const cnt = Math.max(0, Number(countedMap[String(it.id)]) || 0);
    const diff = Number((cnt - sys).toFixed(2));
    if (diff !== 0) {
      const price = Number(it.unitPrice) || 0;
      out.push({
        id: String(it.id),
        name: it.name,
        category: it.category,
        unit: it.unit,
        systemQty: sys,
        countedQty: cnt,
        diff,
        valueDiff: diff * price,
      });
    }
  }
  return out;
}

/**
 * پیشنهاد هوشمند سفارش بر اساس کسری موجودی نسبت به نقطهٔ سفارش و میانگین مصرف سفارش‌های قبلی
 */
export function computeSmartOrderSuggestions(
  inventory: InventoryItem[],
  orders: OrderRecord[],
  location: string
): Array<{ itemId: string; name: string; unit: string; quantity: number; reason: string }> {
  const usageCount = new Map<string, number>();
  const locOrders = (orders || []).filter((o) => o.sourceLocation === location).slice(0, 15);
  for (const o of locOrders) {
    for (const l of o.items || []) {
      usageCount.set(l.itemId, (usageCount.get(l.itemId) || 0) + (Number(l.quantity) || 0));
    }
  }

  const suggestions: Array<{
    itemId: string;
    name: string;
    unit: string;
    quantity: number;
    reason: string;
  }> = [];

  for (const it of inventory || []) {
    const qty = Number(it.quantity) || 0;
    const min = Number(it.minThreshold) || 0;
    const histTotal = usageCount.get(it.id) || 0;
    const avgOrder = locOrders.length > 0 ? Math.ceil(histTotal / locOrders.length) : 0;

    if (qty <= min) {
      const deficit = Math.max(1, min * 2 - qty);
      const recommended = Math.max(deficit, avgOrder);
      suggestions.push({
        itemId: it.id,
        name: it.name,
        unit: it.unit,
        quantity: recommended,
        reason:
          qty === 0
            ? "اتمام موجودی"
            : avgOrder > deficit
            ? `کمبود + پرمصرف (میانگین ${avgOrder} ${it.unit})`
            : `زیر حداقل (${qty} از ${min})`,
      });
    }
  }
  return suggestions;
}

export function hashPassword(
  password: string,
  salt = crypto.randomBytes(16).toString("hex")
): { salt: string; hash: string } {
  const hash = crypto
    .pbkdf2Sync(String(password), salt, 120000, 32, "sha256")
    .toString("hex");
  return { salt, hash };
}

export function verifyPassword(
  password: string,
  record: { hash?: string; salt?: string }
): boolean {
  if (!record?.hash || !record?.salt) return false;
  const { hash } = hashPassword(password, record.salt);
  try {
    return crypto.timingSafeEqual(
      Buffer.from(hash, "hex"),
      Buffer.from(record.hash, "hex")
    );
  } catch {
    return false;
  }
}
