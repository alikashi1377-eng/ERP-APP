/**
 * ماژول هوش انبار:
 * ۱) مدیریت تاریخ انقضا (FEFO: First Expired, First Out) با هشدار ۲۴ و ۴۸ ساعته
 * ۲) موتور پیشنهاد خودکار مقدار سفارش (Auto-Order) بر اساس میانگین ۱۴ روز گذشته + ضریب روز عادی و آخر هفته
 */

import { InventoryItem, OrderRecord } from "./botehLogic";

export const PERISHABLE_CATEGORIES = new Set<string>([
  "شیر",
  "لبنیات و شیر",
  "میوه تازه",
  "میوه و سبزیجات تازه",
  "مایه‌های آماده",
  "مواد آشپزخانه و پروتئین",
  "کیک و شیرینی",
  "کیک و دسر",
  "جلاتو",
  "سوربتو",
  "بستنی سنتی",
]);

export function isPerishableCategory(category?: string): boolean {
  return PERISHABLE_CATEGORIES.has(String(category || "").trim());
}

export type ExpiryStatus = "none" | "expired" | "urgent_24h" | "soon_48h" | "ok";

export interface ExpiryAssessment {
  status: ExpiryStatus;
  hoursLeft: number | null;
  daysLeft: number | null;
  label: string;
  shortLabel: string;
  tone: "none" | "red" | "orange" | "amber" | "green";
  isAlert: boolean; // true برای منقضی‌شده، زیر ۲۴ ساعت و زیر ۴۸ ساعت
}

/**
 * ارزیابی وضعیت تاریخ انقضای کالا (FEFO) نسبت به زمان فعلی
 */
export function classifyExpiryStatus(
  expiresAtIso?: string | null,
  nowMs = Date.now()
): ExpiryAssessment {
  const clean = String(expiresAtIso || "").trim();
  if (!clean) {
    return {
      status: "none",
      hoursLeft: null,
      daysLeft: null,
      label: "",
      shortLabel: "",
      tone: "none",
      isAlert: false,
    };
  }

  // پایان روز تاریخ انقضا (ساعت ۲۳:۵۹) مبنای محاسبه است مگر اینکه ساعت صریح داده شده باشد
  const targetMs = clean.includes("T")
    ? new Date(clean).getTime()
    : new Date(`${clean}T23:59:59`).getTime();

  if (Number.isNaN(targetMs)) {
    return {
      status: "none",
      hoursLeft: null,
      daysLeft: null,
      label: "",
      shortLabel: "",
      tone: "none",
      isAlert: false,
    };
  }

  const diffMs = targetMs - nowMs;
  const hoursLeft = Math.round(diffMs / 3600000);
  const daysLeft = Math.ceil(diffMs / 86400000);

  if (diffMs <= 0) {
    return {
      status: "expired",
      hoursLeft,
      daysLeft,
      label: "منقضی شده — نیاز به بررسی/ضایعات",
      shortLabel: "منقضی",
      tone: "red",
      isAlert: true,
    };
  }

  if (hoursLeft <= 24) {
    return {
      status: "urgent_24h",
      hoursLeft,
      daysLeft: 1,
      label: `کمتر از ۲۴ ساعت تا انقضا (${Math.max(1, hoursLeft)} ساعت)`,
      shortLabel: "انقضا <۲۴س",
      tone: "red",
      isAlert: true,
    };
  }

  if (hoursLeft <= 48) {
    return {
      status: "soon_48h",
      hoursLeft,
      daysLeft: 2,
      label: `انقضا تا ۴۸ ساعت آینده (${hoursLeft} ساعت)`,
      shortLabel: "انقضا ۴۸س",
      tone: "orange",
      isAlert: true,
    };
  }

  if (daysLeft <= 5) {
    return {
      status: "ok",
      hoursLeft,
      daysLeft,
      label: `${daysLeft} روز تا انقضا`,
      shortLabel: `${daysLeft} روز`,
      tone: "amber",
      isAlert: false,
    };
  }

  return {
    status: "ok",
    hoursLeft,
    daysLeft,
    label: `${daysLeft} روز تا انقضا`,
    shortLabel: `${daysLeft} روز`,
    tone: "green",
    isAlert: false,
  };
}

/**
 * مرتب‌سازی FEFO: ابتدا کالاهای منقضی‌شده، سپس زیر ۲۴ ساعت، سپس ۴۸ ساعت، سپس نزدیک‌ترین تاریخ انقضا
 */
export function sortItemsFefo<T extends { expiresAt?: string | null }>(
  items: T[],
  nowMs = Date.now()
): T[] {
  return [...(items || [])].sort((a, b) => {
    const ea = classifyExpiryStatus(a.expiresAt, nowMs);
    const eb = classifyExpiryStatus(b.expiresAt, nowMs);
    const ha = ea.hoursLeft === null ? Number.POSITIVE_INFINITY : ea.hoursLeft;
    const hb = eb.hoursLeft === null ? Number.POSITIVE_INFINITY : eb.hoursLeft;
    return ha - hb;
  });
}

export type DayDemandMode = "auto" | "weekday" | "weekend";

export interface AutoOrderRecommendation {
  itemId: string;
  name: string;
  category: string;
  unit: string;
  currentQty: number;
  minThreshold: number;
  avgDaily14d: number;
  recommendedQty: number;
  isWeekendBoosted: boolean;
  urgency: "critical" | "high" | "normal";
  reason: string;
}

/**
 * تشخیص آخر هفته در تقویم ایران (پنجشنبه = ۴، جمعه = ۵ در JS getDay)
 * اگر فردا پنجشنبه یا جمعه باشد، برای سفارش امروز ضریب آخر هفته پیشنهاد می‌شود.
 */
export function isIranWeekendSoon(nowMs = Date.now()): boolean {
  const todayDay = new Date(nowMs).getDay(); // 0=Sun..4=Thu,5=Fri,6=Sat
  const tomorrowDay = (todayDay + 1) % 7;
  return (
    todayDay === 4 ||
    todayDay === 5 ||
    tomorrowDay === 4 ||
    tomorrowDay === 5
  );
}

/**
 * موتور پیشنهاد خودکار مقدار سفارش (Auto-Order):
 * - مصرف ۱۴ روز اخیر شعبه را از سفارش‌های ارسال/دریافت‌شده تحلیل می‌کند.
 * - مصرف روزهای عادی (شنبه-چهارشنبه) و آخر هفته (پنجشنبه-جمعه) را تفکیک می‌کند.
 * - با توجه به موجودی فعلی، حد بحرانی و کالای در آستانهٔ انقضا، مقدار دقیق سفارش را پیشنهاد می‌دهد.
 */
export function computeAutoOrderPlan(
  inventory: InventoryItem[],
  orders: OrderRecord[],
  location: string,
  mode: DayDemandMode = "auto",
  nowMs = Date.now()
): {
  effectiveMode: "weekday" | "weekend";
  weekendMultiplier: number;
  analyzedOrdersCount: number;
  recommendations: AutoOrderRecommendation[];
} {
  const effectiveMode: "weekday" | "weekend" =
    mode === "auto" ? (isIranWeekendSoon(nowMs) ? "weekend" : "weekday") : mode;

  const fourteenDaysMs = 14 * 86400000;
  const recentOrders = (orders || []).filter(
    (o) =>
      o.sourceLocation === location &&
      (!o.createdAtMs || nowMs - o.createdAtMs <= fourteenDaysMs)
  );

  const weekdayUsage = new Map<string, number>();
  const weekendUsage = new Map<string, number>();
  let weekdayOrderCount = 0;
  let weekendOrderCount = 0;

  for (const o of recentOrders) {
    const d = new Date(o.createdAtMs || nowMs).getDay();
    const isWknd = d === 4 || d === 5; // پنجشنبه و جمعه
    if (isWknd) weekendOrderCount += 1;
    else weekdayOrderCount += 1;

    for (const line of o.items || []) {
      const qty =
        line.receivedQty !== undefined
          ? Number(line.receivedQty)
          : line.shippedQty !== undefined
          ? Number(line.shippedQty)
          : Number(line.quantity) || 0;
      if (qty <= 0) continue;
      const targetMap = isWknd ? weekendUsage : weekdayUsage;
      targetMap.set(String(line.itemId), (targetMap.get(String(line.itemId)) || 0) + qty);
    }
  }

  const defaultWeekendMultiplier = 1.35;
  const recommendations: AutoOrderRecommendation[] = [];

  for (const it of inventory || []) {
    const qty = Math.max(0, Number(it.quantity) || 0);
    const min = Math.max(0, Number(it.minThreshold) || 0);
    const wdayTotal = weekdayUsage.get(String(it.id)) || 0;
    const wkndTotal = weekendUsage.get(String(it.id)) || 0;
    const total14d = wdayTotal + wkndTotal;
    const avgDaily14d = Number((total14d / 14).toFixed(2));

    // محاسبه نیاز ۲ روز آینده (پوشش سفارش معمول)
    const wdayPerOrder = weekdayOrderCount > 0 ? wdayTotal / weekdayOrderCount : 0;
    const wkndPerOrder = weekendOrderCount > 0 ? wkndTotal / weekendOrderCount : 0;

    let forecastDemand = 0;
    let usedWeekendBoost = false;

    if (effectiveMode === "weekend") {
      usedWeekendBoost = true;
      if (wkndPerOrder > 0) {
        forecastDemand = Math.ceil(wkndPerOrder);
      } else if (wdayPerOrder > 0) {
        forecastDemand = Math.ceil(wdayPerOrder * defaultWeekendMultiplier);
      } else {
        forecastDemand = Math.ceil(Math.max(min * 2, 2) * defaultWeekendMultiplier);
      }
    } else {
      if (wdayPerOrder > 0) {
        forecastDemand = Math.ceil(wdayPerOrder);
      } else if (avgDaily14d > 0) {
        forecastDemand = Math.ceil(avgDaily14d * 2);
      } else {
        forecastDemand = Math.max(min * 2, 1);
      }
    }

    const expiry = classifyExpiryStatus((it as any).expiresAt, nowMs);
    const usableQty = expiry.status === "expired" ? 0 : qty;

    const targetStock = Math.max(
      min * (effectiveMode === "weekend" ? 2.5 : 2),
      forecastDemand
    );
    const needed = Math.ceil(targetStock - usableQty);

    const shouldRecommend =
      usableQty <= min ||
      expiry.status === "expired" ||
      (effectiveMode === "weekend" && usableQty < Math.ceil(min * 1.4) && total14d > 0);

    if (shouldRecommend && needed > 0) {
      let reason = "";
      if (expiry.status === "expired") {
        reason = "موجودی فعلی منقضی شده — جایگزینی فوری";
      } else if (usableQty === 0) {
        reason = usedWeekendBoost
          ? "اتمام موجودی + ضریب آخر هفته"
          : "اتمام موجودی";
      } else if (total14d > 0) {
        reason = usedWeekendBoost
          ? `میانگین ۱۴ روز (${avgDaily14d}/${it.unit}) + تقاضای آخر هفته`
          : `بر اساس میانگین مصرف ۱۴ روز اخیر (${avgDaily14d} در روز)`;
      } else {
        reason = usedWeekendBoost
          ? `زیر حداقل + پوشش شلوغی آخر هفته`
          : `زیر حداقل مجاز (${usableQty} از ${min})`;
      }

      recommendations.push({
        itemId: String(it.id),
        name: it.name,
        category: it.category,
        unit: it.unit,
        currentQty: qty,
        minThreshold: min,
        avgDaily14d,
        recommendedQty: Math.max(1, needed),
        isWeekendBoosted: usedWeekendBoost,
        urgency:
          usableQty === 0 || expiry.status === "expired"
            ? "critical"
            : usableQty <= min
            ? "high"
            : "normal",
        reason,
      });
    }
  }

  const urgencyRank = { critical: 0, high: 1, normal: 2 };
  recommendations.sort(
    (a, b) =>
      urgencyRank[a.urgency] - urgencyRank[b.urgency] ||
      b.avgDaily14d - a.avgDaily14d
  );

  return {
    effectiveMode,
    weekendMultiplier: defaultWeekendMultiplier,
    analyzedOrdersCount: recentOrders.length,
    recommendations,
  };
}
