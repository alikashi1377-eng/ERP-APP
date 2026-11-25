/**
 * موتور سبک و دقیق تبدیل تقویم شمسی (جلالی) ↔ میلادی بدون وابستگی خارجی
 * بر اساس الگوریتم استاندارد تبدیل تقویم جلالی (با پشتیبانی کامل از سال‌های کبیسه اسفند ۳۰ روزه).
 */

import { toEnglishDigits } from "./botehLogic";

export interface JalaliDate {
  jy: number;
  jm: number; // 1..12
  jd: number; // 1..31
}

export interface GregorianDate {
  gy: number;
  gm: number; // 1..12
  gd: number; // 1..31
}

export const PERSIAN_MONTHS: readonly string[] = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
];

export const PERSIAN_WEEKDAYS_SHORT: readonly string[] = [
  "ش",
  "ی",
  "د",
  "س",
  "چ",
  "پ",
  "ج",
];

export const PERSIAN_WEEKDAYS_FULL: readonly string[] = [
  "شنبه",
  "یکشنبه",
  "دوشنبه",
  "سه‌شنبه",
  "چهارشنبه",
  "پنجشنبه",
  "جمعه",
];

export function toPersianDigits(input: string | number): string {
  const map = "۰۱۲۳۴۵۶۷۸۹";
  return String(input).replace(/\d/g, (d) => map[Number(d)] || d);
}

function div(a: number, b: number): number {
  return Math.trunc(a / b);
}

function mod(a: number, b: number): number {
  return a - div(a, b) * b;
}

/**
 * الگوریتم دقیق جلالی (معتبر از سال ۱ تا ۳۱۷۷ هجری شمسی)
 */
function jalCal(jy: number): { leap: number; gy: number; march: number } {
  const breaks = [
    -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097,
    2192, 2262, 2324, 2394, 2456, 3178,
  ];
  const bl = breaks.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = breaks[0];
  let jump = 0;

  if (jy < jp || jy >= breaks[bl - 1]) {
    throw new Error(`Invalid Jalali year ${jy}`);
  }

  for (let i = 1; i < bl; i += 1) {
    const jm = breaks[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }

  let n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) {
    leapJ += 1;
  }

  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;

  if (jump - n < 6) {
    n = n - jump + div(jump + 4, 33) * 33;
  }
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;

  return { leap, gy, march };
}

function g2d(gy: number, gm: number, gd: number): number {
  let d =
    div((gy + div(gm - 8, 6) + 100100) * 1461, 4) +
    div(153 * mod(gm + 9, 12) + 2, 5) +
    gd -
    34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

function d2g(jdn: number): GregorianDate {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}

function j2d(jy: number, jm: number, jd: number): number {
  const r = jalCal(jy);
  return (
    g2d(r.gy, 3, r.march) +
    (jm - 1) * 31 -
    div(jm, 7) * (jm - 7) +
    jd -
    1
  );
}

function d2j(jdn: number): JalaliDate {
  const gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy);
  const jdn1f = g2d(gy, 3, r.march);
  let k = jdn - jdn1f;
  let jm = 0;
  let jd = 0;

  if (k >= 0) {
    if (k <= 185) {
      jm = 1 + div(k, 31);
      jd = mod(k, 31) + 1;
      return { jy, jm, jd };
    }
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  jm = 7 + div(k, 30);
  jd = mod(k, 30) + 1;
  return { jy, jm, jd };
}

export function isJalaliLeapYear(jy: number): boolean {
  return jalCal(jy).leap === 0;
}

export function jalaliMonthLength(jy: number, jm: number): number {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isJalaliLeapYear(jy) ? 30 : 29;
}

export function gregorianToJalali(gy: number, gm: number, gd: number): JalaliDate {
  return d2j(g2d(gy, gm, gd));
}

export function jalaliToGregorian(jy: number, jm: number, jd: number): GregorianDate {
  return d2g(j2d(jy, jm, jd));
}

export function isoToJalali(iso?: string): JalaliDate | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(toEnglishDigits(iso).trim());
  if (!m) return null;
  const gy = Number(m[1]);
  const gm = Number(m[2]);
  const gd = Number(m[3]);
  if (!gy || gm < 1 || gm > 12 || gd < 1 || gd > 31) return null;
  return gregorianToJalali(gy, gm, gd);
}

export function jalaliToIso(jy: number, jm: number, jd: number): string {
  const { gy, gm, gd } = jalaliToGregorian(jy, jm, jd);
  return `${String(gy).padStart(4, "0")}-${String(gm).padStart(2, "0")}-${String(gd).padStart(2, "0")}`;
}

export function formatJalaliDate(j: JalaliDate, persianDigits = true): string {
  const raw = `${j.jy}/${String(j.jm).padStart(2, "0")}/${String(j.jd).padStart(2, "0")}`;
  return persianDigits ? toPersianDigits(raw) : raw;
}

export function formatIsoAsJalali(iso?: string, withWeekday = false): string {
  const j = isoToJalali(iso);
  if (!j) return "—";
  const base = formatJalaliDate(j, true);
  if (!withWeekday) return base;
  const { gy, gm, gd } = jalaliToGregorian(j.jy, j.jm, j.jd);
  const jsDay = new Date(gy, gm - 1, gd).getDay(); // 0=Sun..6=Sat
  const persianIdx = (jsDay + 1) % 7; // 0=Sat..6=Fri
  return `${PERSIAN_WEEKDAYS_FULL[persianIdx]} ${base}`;
}

/**
 * شاخص روز هفته در تقویم ایران برای روز اول ماه شمسی (۰ = شنبه ... ۶ = جمعه)
 */
export function jalaliMonthStartWeekday(jy: number, jm: number): number {
  const { gy, gm, gd } = jalaliToGregorian(jy, jm, 1);
  const jsDay = new Date(gy, gm - 1, gd).getDay(); // 0=Sun..6=Sat
  return (jsDay + 1) % 7;
}

export function todayJalali(nowMs = Date.now()): JalaliDate {
  const d = new Date(nowMs);
  return gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/**
 * نمایش خوانا و کوتاه مبالغ تومانی به حروف برای راهنمای زیر فیلد عدد (جلوگیری از خطای صفر اضافه/کم)
 */
export function formatTomanHint(amount: number): string {
  const n = Math.round(Math.abs(Number(amount) || 0));
  if (n <= 0) return "";
  if (n >= 1_000_000_000) {
    const billions = Math.floor(n / 1_000_000_000);
    const millions = Math.floor((n % 1_000_000_000) / 1_000_000);
    return millions > 0
      ? `${toPersianDigits(billions)} میلیارد و ${toPersianDigits(millions)} میلیون تومان`
      : `${toPersianDigits(billions)} میلیارد تومان`;
  }
  if (n >= 1_000_000) {
    const millions = Math.floor(n / 1_000_000);
    const thousands = Math.floor((n % 1_000_000) / 1_000);
    return thousands > 0
      ? `${toPersianDigits(millions)} میلیون و ${toPersianDigits(thousands)} هزار تومان`
      : `${toPersianDigits(millions)} میلیون تومان`;
  }
  if (n >= 1_000) {
    const thousands = Math.floor(n / 1_000);
    const rest = n % 1_000;
    return rest > 0
      ? `${toPersianDigits(thousands)} هزار و ${toPersianDigits(rest)} تومان`
      : `${toPersianDigits(thousands)} هزار تومان`;
  }
  return `${toPersianDigits(n)} تومان`;
}

/**
 * قالب‌بندی رشته عددی با جداکننده سه‌رقمی حین تایپ
 */
export function formatNumericInputDisplay(raw: string | number): string {
  const clean = toEnglishDigits(String(raw ?? "")).replace(/[^\d]/g, "");
  if (!clean) return "";
  const num = Number(clean);
  if (!Number.isFinite(num)) return "";
  return num.toLocaleString("en-US");
}
