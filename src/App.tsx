import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  Plus,
  Minus,
  Check,
  X,
  Search,
  Trash2,
  Clock,
  AlertTriangle,
  RefreshCw,
  ShoppingCart,
  LogOut,
  Building2,
  Pencil,
  WifiOff,
  Send,
  Download,
  FileCode,
  Copy,
  ShieldCheck,
  Bug,
  Layers,
  Smartphone,
  Split,
  Printer,
  BarChart3,
  ClipboardCheck,
  Sparkles,
  FileSpreadsheet,
  Sliders,
  Settings2,
  Mic,
  MicOff,
  QrCode,
  Star,
  History,
  Repeat,
  Bookmark,
  MessageSquare,
  Zap,
  Sun,
  Moon,
  Palette,
  Upload,
  Eye,
  UsersRound,
  Database,
  CalendarClock,
} from "lucide-react";
import { DbRecoveryPanel } from "./components/DbRecoveryPanel";
import { SectionHelpPopover } from "./components/SectionHelpPopover";
import { SettingsBrandPanel } from "./components/SettingsBrandPanel";
import { DesktopSidebar } from "./components/DesktopSidebar";
import { FinanceDepartment, FinanceTabId } from "./components/FinanceDepartment";
import { ExecutiveDashboard } from "./components/ExecutiveDashboard";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { FormattedNumberInput } from "./components/FormattedNumberInput";
import {
  LOCATIONS as BASE_LOCATIONS,
  ROLES as ROLE_LABELS,
  ACTION_TO_STATUS,
  DEFAULT_CATEGORY_ORDER,
  DEFAULT_UNITS,
  DEFAULT_BRAND_CONFIG,
  DEFAULT_BRAND_FEATURES,
  BRAND_THEMES,
  WASTE_REASONS,
  toEnglishDigits,
  normalizePhone,
  orderCode,
  renderTemplate,
  orderVars,
  splitOrderItemsIntoChunks,
  splitPlainMessage,
  computeStocktakeDiffs,
  itemSkuCode,
  matchItemByScanOrQuery,
  computeItemKardex,
  resolveBrandFeatures,
  resolveBrandTheme,
  WasteEntry,
  AuditEntry,
  BrandConfig,
  BrandFeatures,
} from "./utils/botehLogic";
import {
  DEFAULT_HR_STATE,
  HrStateData,
  resolveHrState,
} from "./utils/hrLogic";
import {
  FinanceStateData,
  InvoiceLinkedItem,
  resolveFinanceState,
  getFinancePermissions,
  isoDaysFromNow,
  persianDateFromIso,
} from "./utils/financeLogic";
import {
  computePayrollDrafts,
  resolvePayrollSettings,
} from "./utils/payrollLogic";
import {
  classifyExpiryStatus,
  sortItemsFefo,
  computeAutoOrderPlan,
  DayDemandMode,
  isPerishableCategory,
} from "./utils/inventoryIntelligence";
import { HrDepartment } from "./components/HrDepartment";
import {
  DEMO_BRAND_CONFIG,
  DEMO_CATEGORIES,
  DEMO_ROLE_PROFILES,
  DEMO_UNITS,
  buildDemoHrState,
} from "./utils/demoSeed";

let LOCATIONS: Record<string, string> = { ...BASE_LOCATIONS };

const IS_PRODUCTION_BUILD =
  typeof window !== "undefined" && Boolean((window as any).__BOTEH_PRODUCTION__);
const SHOW_DEV_TOOLS =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("dev") === "1";
const API_BASE_URL =
  typeof window !== "undefined" && (window as any).__BOTEH_API_BASE__ !== undefined
    ? String((window as any).__BOTEH_API_BASE__)
    : "";
const AUTH_TOKEN_KEY = "boteh-auth-token";
const POLL_INTERVAL_MS = 4000;
const REQUEST_TIMEOUT_MS = 9000;
const SYNC_QUEUE_KEY = "boteh-sync-queue-v1";
const SYNC_MODE_KEY = "boteh-sync-manual-mode";
const SYNC_LAST_KEY = "boteh-last-sync";
const CACHE_PREFIX = "boteh-cache-v2:";
const RETRY_MS = 20000;
const LOGO_URL =
  typeof window !== "undefined" && (window as any).__BOTEH_LOGO_SRC__
    ? String((window as any).__BOTEH_LOGO_SRC__)
    : "/brand-logo.svg";

const CENTRAL_STATUSES = ["در انتظار بررسی", "در حال بارگیری", "ارسال شد", "دریافت شد"];
const KEY_SUGGESTIONS = (loc: string) => `boteh-order-suggestions:${loc}`;
const KEY_INVENTORY = (loc: string) => `boteh-inventory-items:${loc}`;
const KEY_SMS_SETTINGS = "boteh-sms-settings";
const KEY_CATALOG_META = "boteh-catalog-meta";
const KEY_WASTE_LOG = "boteh-waste-log";
const KEY_AUDIT_LOG = "boteh-audit-log";
const KEY_HR_DATA = "boteh-hr-data";
const KEY_FINANCE_DATA = "boteh-finance-data";
const KEY_BRAND_CONFIG = "boteh-brand-config";
const KEY_SHIFT_NOTE = (loc: string) => `boteh-shift-note:${loc}`;
const KEY_ORDER_TEMPLATES = (loc: string) => `boteh-order-templates:${loc}`;
const KEY_PINNED_ITEMS = (loc: string) => `boteh-pinned-items:${loc}`;
const KEY_FAST_COUNT_MODE = "boteh-fast-count-mode";
const KEY_DARK_MODE = "boteh-dark-mode";

function triggerHaptic(ms = 12) {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore
  }
}

function resizeLogoFileToDataUrl(file: File, maxSize = 160): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("خطا در خواندن فایل تصویر"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("فرمت تصویر معتبر نیست"));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result || ""));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/png", 0.9));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function ThemeStyleInjector({
  brandConfig,
  darkMode,
}: {
  brandConfig: BrandConfig;
  darkMode: boolean;
}) {
  const theme = resolveBrandTheme(brandConfig);
  const css = `
    :root {
      --bt-primary: ${theme.primary};
      --bt-accent: ${theme.accent};
      --bt-bg: ${theme.bg};
      --bt-subtle: ${theme.subtle};
      --bt-border: ${theme.border};
    }
    ${
      theme.id !== "boteh" && !darkMode
        ? `
      .bg-\\[\\#002D1E\\] { background-color: var(--bt-primary) !important; }
      .text-\\[\\#002D1E\\] { color: var(--bt-primary) !important; }
      .border-\\[\\#002D1E\\] { border-color: var(--bt-primary) !important; }
      .bg-\\[\\#3F7D4C\\] { background-color: var(--bt-accent) !important; }
      .text-\\[\\#3F7D4C\\] { color: var(--bt-accent) !important; }
      .border-\\[\\#3F7D4C\\] { border-color: var(--bt-accent) !important; }
      .bg-\\[\\#EAF6F3\\] { background-color: var(--bt-bg) !important; }
      .bg-\\[\\#EAF6F3\\]\\/95 { background-color: var(--bt-bg) !important; }
      .bg-\\[\\#F7FBF4\\] { background-color: var(--bt-subtle) !important; }
      .border-\\[\\#DCE6D3\\] { border-color: var(--bt-border) !important; }
    `
        : ""
    }
    ${
      darkMode
        ? `
      @media screen {
        html,
        body {
          background-color: #0B1310 !important;
          color: #F1F8F4 !important;
        }
        .boteh-dark,
        .boteh-dark .bg-\\[\\#EAF6F3\\],
        .boteh-dark .bg-\\[\\#EAF6F3\\]\\/95 {
          background-color: #0B1310 !important;
          color: #F1F8F4 !important;
        }
        .boteh-dark .bg-white,
        .boteh-dark .bg-white\\/60,
        .boteh-dark .bg-white\\/70,
        .boteh-dark .bg-white\\/80,
        .boteh-dark .bg-white\\/90,
        .boteh-dark .bg-white\\/95,
        .boteh-dark .focus\\:bg-white:focus {
          background-color: #13201B !important;
          color: #F1F8F4 !important;
        }
        .boteh-dark .bg-\\[\\#F7FBF4\\],
        .boteh-dark .bg-\\[\\#F7FBF4\\]\\/30,
        .boteh-dark .bg-\\[\\#F7FBF4\\]\\/40,
        .boteh-dark .bg-\\[\\#F7FBF4\\]\\/50,
        .boteh-dark .bg-\\[\\#F7FBF4\\]\\/60,
        .boteh-dark .bg-\\[\\#F7FBF4\\]\\/70,
        .boteh-dark .bg-gray-50,
        .boteh-dark .bg-gray-50\\/60,
        .boteh-dark .bg-gray-50\\/70,
        .boteh-dark .bg-gray-50\\/80,
        .boteh-dark .bg-gray-100 {
          background-color: #1A2B24 !important;
          color: #E2EFE8 !important;
        }
        .boteh-dark .bg-gray-200,
        .boteh-dark .bg-\\[\\#DCE6D3\\] {
          background-color: #263C33 !important;
        }
        .boteh-dark .hover\\:bg-white:hover,
        .boteh-dark .hover\\:bg-white\\/60:hover,
        .boteh-dark .hover\\:bg-\\[\\#F7FBF4\\]:hover,
        .boteh-dark .hover\\:bg-\\[\\#F7FBF4\\]\\/50:hover,
        .boteh-dark .hover\\:bg-\\[\\#F7FBF4\\]\\/60:hover,
        .boteh-dark .hover\\:bg-\\[\\#F7FBF4\\]\\/70:hover,
        .boteh-dark .hover\\:bg-\\[\\#EAF6F3\\]:hover,
        .boteh-dark .hover\\:bg-\\[\\#EAF6F3\\]\\/60:hover,
        .boteh-dark .hover\\:bg-gray-50:hover {
          background-color: #22382F !important;
        }
        .boteh-dark .hover\\:bg-emerald-50:hover,
        .boteh-dark .hover\\:bg-emerald-50\\/70:hover {
          background-color: #173B29 !important;
        }
        .boteh-dark .hover\\:bg-red-50:hover,
        .boteh-dark .hover\\:bg-red-100:hover {
          background-color: #411B21 !important;
        }
        .boteh-dark .hover\\:bg-orange-100:hover {
          background-color: #3D2B14 !important;
        }
        .boteh-dark .hover\\:bg-\\[\\#002D1E\\]:hover {
          background-color: ${theme.id === "boteh" ? "#277A4D" : theme.accent} !important;
          color: #FFFFFF !important;
        }
        .boteh-dark .hover\\:border-\\[\\#002D1E\\]:hover {
          border-color: #52C478 !important;
        }
        .boteh-dark .hover\\:border-\\[\\#3F7D4C\\]:hover {
          border-color: #6FD68E !important;
        }
        .boteh-dark .border-\\[\\#DCE6D3\\],
        .boteh-dark .border-\\[\\#DCE6D3\\]\\/80,
        .boteh-dark .border-\\[\\#DCE6E3\\],
        .boteh-dark .border-\\[\\#EAF6F3\\],
        .boteh-dark .border-gray-200,
        .boteh-dark .border-b,
        .boteh-dark .border-t,
        .boteh-dark .border {
          border-color: #2B4339 !important;
        }
        .boteh-dark .divide-y > :not([hidden]) ~ :not([hidden]) {
          border-color: #263B32 !important;
        }
        .boteh-dark .text-\\[\\#002D1E\\] {
          color: #F2FAF6 !important;
        }
        .boteh-dark .hover\\:text-\\[\\#002D1E\\]:hover {
          color: #FFFFFF !important;
        }
        .boteh-dark .text-\\[\\#445140\\],
        .boteh-dark .text-gray-700,
        .boteh-dark .text-gray-600 {
          color: #C8DDD2 !important;
        }
        .boteh-dark .hover\\:text-gray-700:hover {
          color: #F2FAF6 !important;
        }
        .boteh-dark .text-\\[\\#6E7D66\\],
        .boteh-dark .text-gray-500,
        .boteh-dark .text-gray-400 {
          color: #9EB9AC !important;
        }
        .boteh-dark .text-\\[\\#3F7D4C\\] {
          color: #6FD68E !important;
        }
        .boteh-dark .hover\\:text-white:hover {
          color: #FFFFFF !important;
        }
        .boteh-dark .bg-\\[\\#002D1E\\] {
          background-color: ${theme.id === "boteh" ? "#277A4D" : theme.accent} !important;
          color: #FFFFFF !important;
          border-color: ${theme.id === "boteh" ? "#33935E" : theme.accent} !important;
        }
        .boteh-dark .bg-\\[\\#3F7D4C\\] {
          background-color: ${theme.id === "boteh" ? "#2E8B57" : theme.accent} !important;
          color: #FFFFFF !important;
        }
        .boteh-dark .bg-\\[\\#445140\\] {
          background-color: #2C4A3E !important;
          color: #FFFFFF !important;
        }
        .boteh-dark input:not([type="checkbox"]):not([type="radio"]),
        .boteh-dark select,
        .boteh-dark textarea {
          background-color: #0D1713 !important;
          color: #F2FAF6 !important;
          border-color: #355246 !important;
        }
        .boteh-dark input::placeholder,
        .boteh-dark textarea::placeholder {
          color: #7FA090 !important;
        }
        .boteh-dark input:focus,
        .boteh-dark select:focus,
        .boteh-dark textarea:focus {
          outline-color: #4CA868 !important;
          border-color: #4CA868 !important;
        }
        .boteh-dark option {
          background-color: #13201B !important;
          color: #F2FAF6 !important;
        }
        .boteh-dark .bg-orange-50,
        .boteh-dark .bg-orange-50\\/70,
        .boteh-dark .bg-amber-50,
        .boteh-dark .bg-amber-50\\/35,
        .boteh-dark .bg-amber-50\\/50,
        .boteh-dark .bg-amber-50\\/60,
        .boteh-dark .bg-amber-50\\/70,
        .boteh-dark .bg-amber-100,
        .boteh-dark .bg-\\[\\#FFFBEB\\],
        .boteh-dark input.bg-orange-50 {
          background-color: #2B1F0F !important;
          color: #FDE68A !important;
          border-color: #8A5E1E !important;
        }
        .boteh-dark .fill-\\[\\#DCE6D3\\] {
          fill: #273D34 !important;
        }
        .boteh-dark .fill-\\[\\#3F7D4C\\] {
          fill: #52C478 !important;
        }
        .boteh-dark .border-amber-200,
        .boteh-dark .border-amber-300,
        .boteh-dark .border-orange-200,
        .boteh-dark .border-orange-300 {
          border-color: #7C5520 !important;
        }
        .boteh-dark .text-orange-600,
        .boteh-dark .text-orange-700,
        .boteh-dark .text-orange-800,
        .boteh-dark .text-orange-900,
        .boteh-dark .text-amber-600,
        .boteh-dark .text-amber-700,
        .boteh-dark .text-amber-800,
        .boteh-dark .text-amber-900,
        .boteh-dark .text-amber-950 {
          color: #FCD34D !important;
        }
        .boteh-dark .bg-green-50,
        .boteh-dark .bg-emerald-50,
        .boteh-dark .bg-emerald-50\\/40,
        .boteh-dark .bg-emerald-50\\/50,
        .boteh-dark .bg-emerald-50\\/60,
        .boteh-dark .bg-emerald-50\\/70,
        .boteh-dark .bg-emerald-100 {
          background-color: #10291D !important;
          color: #A7F3D0 !important;
          border-color: #235A3E !important;
        }
        .boteh-dark .border-emerald-200,
        .boteh-dark .border-emerald-300,
        .boteh-dark .border-green-200 {
          border-color: #266444 !important;
        }
        .boteh-dark .text-green-700,
        .boteh-dark .text-green-800,
        .boteh-dark .text-emerald-700,
        .boteh-dark .text-emerald-800,
        .boteh-dark .text-emerald-900,
        .boteh-dark .text-emerald-950 {
          color: #6EE7B7 !important;
        }
        .boteh-dark .bg-red-50,
        .boteh-dark .bg-red-50\\/50,
        .boteh-dark .bg-red-50\\/60,
        .boteh-dark .bg-red-50\\/70 {
          background-color: #2D1418 !important;
          color: #FECACA !important;
          border-color: #6B252E !important;
        }
        .boteh-dark .border-red-200,
        .boteh-dark .border-red-300 {
          border-color: #7A2B36 !important;
        }
        .boteh-dark .text-red-500,
        .boteh-dark .text-red-600,
        .boteh-dark .text-red-700,
        .boteh-dark .text-red-800,
        .boteh-dark .text-red-900,
        .boteh-dark .hover\\:text-red-600:hover {
          color: #FCA5A5 !important;
        }
        .boteh-dark .bg-blue-50,
        .boteh-dark .bg-blue-100 {
          background-color: #122335 !important;
          color: #BFDBFE !important;
          border-color: #264B73 !important;
        }
        .boteh-dark .text-blue-700,
        .boteh-dark .text-blue-800,
        .boteh-dark .text-blue-900 {
          color: #93C5FD !important;
        }
        .boteh-dark img.boteh-logo-img {
          background-color: #FFFFFF !important;
          border: 1px solid #355246 !important;
          padding: 2px !important;
        }
        .boteh-dark [role="dialog"] {
          background-color: #162620 !important;
          border-color: #345246 !important;
          box-shadow: 0 20px 40px rgba(0, 0, 0, 0.55) !important;
        }
      }
    `
        : ""
    }
  `;
  return <style id="boteh-theme-style" dangerouslySetInnerHTML={{ __html: css }} />;
}

const DEFAULT_SMS_TEMPLATES: Record<string, string> = {
  order_created: "تراز | ثبت درخواست {branch} — {count} قلم، کد {code}",
  order_shipped: "تراز | سفارش {code} برای {branch} ارسال شد: {items}",
  order_received: "تراز | {branch} دریافت سفارش {code} را تأیید کرد.",
};

const ERR_FA: Record<string, string> = {
  sms_not_configured: "سرویس پیامک روی سرور تنظیم نشده است.",
  sms_rate_limited: "تعداد پیامک‌های ارسالی زیاد بوده؛ چند دقیقه بعد دوباره تلاش کنید.",
  duplicate_sms_throttled: "این پیامک به تازگی برای این شماره ارسال شده است (محافظ ضدتکرار ۶۰ ثانیه).",
  recipient_not_allowed: "شمارهٔ انتخابی مجاز نیست.",
  no_recipients: "گیرنده‌ای انتخاب نشده است.",
  message_too_long: "متن پیامک بیش از حد مجاز است.",
  empty_message: "متن پیامک خالی است.",
  staff_can_only_edit_quantity: "کارمند فقط می‌تواند تعداد را تغییر دهد؛ تغییرات دیگر لغو شد.",
  branch_scope: "این مورد در محدودهٔ دسترسی شما نیست.",
  invalid_transition: "وضعیت این سفارش توسط شخص دیگری تغییر کرده بود.",
  order_not_found: "سفارش پیدا نشد (شاید حذف شده است).",
  central_only: "فقط شعبه مرکزی می‌تواند وضعیت ارسال را تغییر دهد.",
  manager_only: "فقط مدیر می‌تواند این کار را انجام دهد.",
  forbidden: "اجازهٔ این کار را ندارید.",
  unauthorized: "نشست شما منقضی شده؛ یک بار خارج و دوباره وارد شوید.",
  not_found: "موردی روی سرور پیدا نشد.",
};
const faErr = (code: string) => ERR_FA[code] || "";

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function nowLabel() {
  return new Date().toLocaleString("fa-IR", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
function defaultMin(unit: string) {
  return ["عدد", "بسته", "کارتن", "گونی", "سینی", "سبد", "بنماری"].includes(unit) ? 5 : 2;
}
function relTime(ts: number) {
  if (!ts) return "—";
  const d = Math.floor((Date.now() - ts) / 1000);
  if (d < 60) return "لحظه‌ای پیش";
  if (d < 3600) return `${Math.floor(d / 60)} دقیقه پیش`;
  if (d < 86400) return `${Math.floor(d / 3600)} ساعت پیش`;
  return `${Math.floor(d / 86400)} روز پیش`;
}

function getAuthToken() {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}
function setAuthToken(t: string) {
  try {
    if (t) localStorage.setItem(AUTH_TOKEN_KEY, t);
    else localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // ignore
  }
}
function authHeaders(extra: Record<string, string> = {}) {
  const t = getAuthToken();
  return t ? { ...extra, Authorization: `Bearer ${t}` } : { ...extra };
}

function cacheGet(key: string) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function cacheSet(key: string, value: any) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

class ApiError extends Error {
  status: number;
  retryable: boolean;
  body?: any;
  constructor(message: string, status?: number, retryable?: boolean, body?: any) {
    super(message);
    this.name = "ApiError";
    this.status = status || 0;
    this.retryable = !!retryable;
    this.body = body;
  }
}

async function api(path: string, opts: RequestInit = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  let r: Response;
  try {
    r = await fetch(API_BASE_URL + path, { ...opts, signal: ctrl.signal });
  } catch {
    clearTimeout(timer);
    throw new ApiError("network_unreachable", 0, true);
  }
  clearTimeout(timer);
  let d: any = {};
  try {
    d = await r.json();
  } catch {
    // ignore
  }
  if (!r.ok) {
    const retryable = r.status >= 500 || r.status === 408 || r.status === 429 || r.status === 401;
    throw new ApiError(d.error || `http_${r.status}`, r.status, retryable, d);
  }
  return d;
}

const J = { "Content-Type": "application/json" };
async function apiLogin(code: string, password: string, role: string, location: string) {
  const d = await api("/api/auth/login", {
    method: "POST",
    headers: J,
    body: JSON.stringify({ code, password, role, location }),
  });
  setAuthToken(d.token);
  return d.user;
}
async function apiBootstrap(code: string, password: string) {
  const d = await api("/api/auth/bootstrap-manager", {
    method: "POST",
    headers: J,
    body: JSON.stringify({ code, password }),
  });
  setAuthToken(d.token);
  return d.user;
}
async function apiMe() {
  const d = await api("/api/auth/me", { headers: authHeaders() });
  if (d.token) setAuthToken(d.token);
  return d.user;
}
async function apiPublicBrand() {
  return api("/api/brand/public");
}
async function apiDemoReset() {
  return api("/api/demo/reset", { method: "POST", headers: J });
}
const apiUsers = async () => (await api("/api/users", { headers: authHeaders() })).users || [];
const apiCreateUser = (p: any) =>
  api("/api/users", { method: "POST", headers: authHeaders(J), body: JSON.stringify(p) }).then(
    (d) => d.user
  );
const apiEditUser = (id: string, p: any) =>
  api(`/api/users/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: authHeaders(J),
    body: JSON.stringify(p),
  }).then((d) => d.user);
const apiDeleteUser = (id: string) =>
  api(`/api/users/${encodeURIComponent(id)}`, { method: "DELETE", headers: authHeaders() });
const apiOrders = () => api("/api/orders", { headers: authHeaders() });
const apiStorageGet = async (key: string) => {
  try {
    return await api(`/api/storage/${encodeURIComponent(key)}`, { headers: authHeaders() });
  } catch (e: any) {
    if (e.message === "not_found") return null;
    throw e;
  }
};
const apiSmsStatus = () => api("/api/sms/status", { headers: authHeaders() });
const apiSmsRecipients = (loc: string) =>
  api(`/api/sms/recipients?location=${encodeURIComponent(loc || "")}`, {
    headers: authHeaders(),
  });
const apiSmsLog = () => api("/api/sms/log", { headers: authHeaders() });
const apiSmsSend = (payload: any) =>
  api("/api/sms/send", { method: "POST", headers: authHeaders(J), body: JSON.stringify(payload) });
const apiSmsTestPattern = (payload: any) =>
  api("/api/sms/test-pattern", {
    method: "POST",
    headers: authHeaders(J),
    body: JSON.stringify(payload),
  });
const apiAdminDbDiagnostics = () =>
  api("/api/admin/db-diagnostics", { headers: authHeaders() });
const apiAdminDbRecover = (payload: {
  sourceDb: string;
  sourceCollection: string;
  sourceKey: string;
  targetLocation: string;
}) =>
  api("/api/admin/db-recover", {
    method: "POST",
    headers: authHeaders(J),
    body: JSON.stringify(payload),
  });
const apiAdminDbExport = () =>
  api("/api/admin/db-export", { headers: authHeaders() });
const apiAdminDbImport = (backup: unknown) =>
  api("/api/admin/db-import", {
    method: "POST",
    headers: authHeaders(J),
    body: JSON.stringify({ backup }),
  });
const apiAdminMongoPreview = (mongoUri: string) =>
  api("/api/admin/mongo-preview", {
    method: "POST",
    headers: authHeaders(J),
    body: JSON.stringify({ mongoUri }),
  });
const apiAdminMongoImport = (payload: {
  mongoUri: string;
  sourceDb: string;
  sourceCollection: string;
}) =>
  api("/api/admin/mongo-import", {
    method: "POST",
    headers: authHeaders(J),
    body: JSON.stringify(payload),
  });

/* ======================= موتور همگام‌سازی آفلاین ======================= */
function readQueue(): any[] {
  try {
    const raw = localStorage.getItem(SYNC_QUEUE_KEY);
    const a = raw ? JSON.parse(raw) : [];
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}

const syncStore = (() => {
  const state = {
    ops: readQueue(),
    online: typeof navigator === "undefined" ? true : navigator.onLine !== false,
    syncing: false,
    lastError: "",
    lastSyncAt: Number(
      (typeof localStorage !== "undefined" && localStorage.getItem(SYNC_LAST_KEY)) || 0
    ),
    manual: typeof localStorage !== "undefined" && localStorage.getItem(SYNC_MODE_KEY) === "1",
  };
  const subs = new Set<(s: typeof state) => void>();
  const snap = () => ({ ...state });
  const emit = () => {
    const s = snap();
    subs.forEach((f) => {
      try {
        f(s);
      } catch {
        // ignore
      }
    });
  };
  const persist = () => {
    try {
      localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(state.ops));
    } catch {
      // ignore
    }
    try {
      localStorage.setItem(SYNC_MODE_KEY, state.manual ? "1" : "0");
    } catch {
      // ignore
    }
  };
  async function sendOp(op: any) {
    switch (op.kind) {
      case "order.create":
        return api("/api/orders", {
          method: "POST",
          headers: authHeaders(J),
          body: JSON.stringify(op.payload),
        });
      case "order.action":
        return api(`/api/orders/${encodeURIComponent(op.payload.id)}`, {
          method: "PATCH",
          headers: authHeaders(J),
          body: JSON.stringify({
            action: op.payload.action,
            items: op.payload.items,
            note: op.payload.note,
          }),
        });
      case "inv.quantities":
        return api(`/api/inventory/${encodeURIComponent(op.payload.loc)}/quantities`, {
          method: "POST",
          headers: authHeaders(J),
          body: JSON.stringify({ items: op.payload.items }),
        });
      case "storage.set":
        return api(`/api/storage/${encodeURIComponent(op.payload.key)}`, {
          method: "PUT",
          headers: authHeaders(J),
          body: JSON.stringify({ value: op.payload.value }),
        });
      case "storage.del":
        return api(`/api/storage/${encodeURIComponent(op.payload.key)}`, {
          method: "DELETE",
          headers: authHeaders(),
        });
      default:
        throw new ApiError("unknown_op", 400, false);
    }
  }
  let flushing = false;
  async function flush(force?: boolean) {
    if (flushing) return { ok: true, skipped: true };
    if (!state.online && !force) return { ok: false, offline: true };
    if (!state.ops.length) return { ok: true, empty: true };
    flushing = true;
    state.syncing = true;
    emit();
    let stopped = false;
    try {
      while (state.ops.length) {
        const op = state.ops[0];
        try {
          await sendOp(op);
        } catch (e: any) {
          const permanent =
            e instanceof ApiError && e.status >= 400 && e.status < 500 && !e.retryable;
          if (permanent) {
            state.ops = state.ops.slice(1);
            persist();
            state.lastError = faErr(e.message) || e.message;
            continue;
          }
          stopped = true;
          state.lastError =
            e.message === "network_unreachable"
              ? "اتصال به سرور برقرار نشد."
              : faErr(e.message) || e.message;
          break;
        }
        state.ops = state.ops.slice(1);
        persist();
        try {
          localStorage.setItem(SYNC_LAST_KEY, String(Date.now()));
        } catch {
          // ignore
        }
        state.lastSyncAt = Date.now();
      }
      if (!stopped) state.lastError = "";
    } finally {
      flushing = false;
      state.syncing = false;
      emit();
    }
    return { ok: !stopped, stopped, offline: !state.online };
  }
  function add(op: any) {
    const item = { opId: uid(), ts: Date.now(), ...op };
    state.ops = [...state.ops, item];
    state.lastError = "";
    persist();
    emit();
    if (!state.manual && state.online) flush();
    return item.opId;
  }
  function dropOp(opId: string) {
    state.ops = state.ops.filter((o) => o.opId !== opId);
    persist();
    emit();
  }
  function setManual(v: boolean) {
    state.manual = !!v;
    persist();
    emit();
    if (!v && state.online) flush();
  }
  function setOnline(v: boolean) {
    const nextOnline = !!v;
    if (state.online === nextOnline) return;
    state.online = nextOnline;
    if (nextOnline) state.lastError = "";
    emit();
    if (nextOnline && !state.manual && state.ops.length > 0) {
      flush();
    }
  }
  function pendingQtyMap(loc: string) {
    const map = new Map<string, number>();
    state.ops
      .filter((o) => o.kind === "inv.quantities" && o.payload.loc === loc)
      .forEach((o) =>
        o.payload.items.forEach((x: any) => map.set(String(x.id), Number(x.quantity) || 0))
      );
    return map;
  }
  function pendingStatusMap() {
    const map = new Map<string, string>();
    state.ops
      .filter((o) => o.kind === "order.action")
      .forEach((o) => map.set(o.payload.id, o.payload.action));
    return map;
  }
  function pendingNewOrders() {
    return state.ops.filter((o) => o.kind === "order.create").map((o) => o.payload.order);
  }
  function pendingSuggestions(loc: string) {
    const ops = state.ops.filter(
      (o) => o.kind === "storage.set" && o.payload.key === KEY_SUGGESTIONS(loc)
    );
    return ops.length ? JSON.parse(ops[ops.length - 1].payload.value) : null;
  }
  function pendingStorageValue(key: string) {
    const ops = state.ops.filter((o) => o.kind === "storage.set" && o.payload.key === key);
    return ops.length ? ops[ops.length - 1].payload.value : null;
  }
  function pendingHasKey(key: string) {
    return state.ops.some((o) => o.kind === "storage.set" && o.payload.key === key);
  }
  function clearError() {
    if (!state.lastError) return;
    state.lastError = "";
    emit();
  }
  return {
    get: snap,
    subscribe(f: (s: typeof state) => void) {
      subs.add(f);
      return () => {
        subs.delete(f);
      };
    },
    add,
    dropOp,
    flush,
    setManual,
    setOnline,
    pendingQtyMap,
    pendingStatusMap,
    pendingNewOrders,
    pendingSuggestions,
    pendingStorageValue,
    pendingHasKey,
    clearError,
  };
})();

function useSync() {
  const [s, setS] = useState(syncStore.get());
  useEffect(() => syncStore.subscribe(setS), []);
  useEffect(() => {
    const on = () => syncStore.setOnline(true),
      off = () => syncStore.setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    const t = setInterval(() => {
      const st = syncStore.get();
      if (st.ops.length && !st.manual && st.online) syncStore.flush();
    }, RETRY_MS);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      clearInterval(t);
    };
  }, []);
  return s;
}

/* ------------------------------ Catalog ------------------------------ */
function mk(category: string, unit: string, names: string[], group = "food") {
  return names.map((name) => ({
    id: `${category}__${name}`,
    group,
    category,
    subcategory: null as string | null,
    name,
    unit,
  }));
}

function buildCatalog() {
  const items: any[] = [];
  items.push(
    ...mk("جلاتو", "کیلوگرم", [
      "پسته",
      "وانیل",
      "نسکافه",
      "اسپرسو",
      "کره گردو",
      "شکلات",
      "دبل چاکلت",
      "موز",
      "کیک موز",
      "معجون",
      "اسنیکرز",
      "هوبی",
      "لوتوس",
      "نوتلا",
      "مارس",
      "کیت‌کت",
      "اورئو",
    ])
  );
  items.push(
    ...mk("سوربتو", "کیلوگرم", ["انبه", "شاه‌توت", "تمشک", "طالبی", "توت‌فرنگی", "انار"])
  );
  ["خامه‌دار", "ساده", "مغزدار"].forEach((type) => {
    items.push({
      id: `بستنی سنتی__${type}__کاسه‌ای`,
      group: "food",
      category: "بستنی سنتی",
      subcategory: type,
      name: `${type} (کاسه‌ای)`,
      unit: "عدد",
    });
    items.push({
      id: `بستنی سنتی__${type}__کیلویی`,
      group: "food",
      category: "بستنی سنتی",
      subcategory: type,
      name: `${type} (کیلویی)`,
      unit: "کیلوگرم",
    });
  });
  items.push(...mk("بستنی دستگاه", "کیلوگرم", ["ساده", "زعفرانی", "شکلاتی"]));
  items.push(...mk("فالوده", "کیلوگرم", ["فالوده شیرازی"]));
  items.push(
    ...mk("کیک و شیرینی", "سینی", [
      "کیک تگرال",
      "کماج قلبی",
      "کماج گرد",
      "کیک صبحانه",
      "کلوچه خرمایی",
      "باقلوا",
      "دونات",
    ])
  );
  items.push(
    ...mk("میوه تازه", "کیلوگرم", ["موز", "سیب", "هویج", "طالبی", "پرتقال", "توت‌فرنگی"])
  );
  items.push(...mk("میوه منجمد", "کیلوگرم", ["انبه", "شاه‌توت"]));
  items.push(
    ...mk("مایه‌های آماده", "لیتر", ["مایه شیرموز", "مایه شکلات", "مایه معجون", "مایه نوتلا"])
  );
  items.push(
    ...mk("شیر", "لیتر", [
      "شیر دستگاه ساده",
      "شیر دستگاه زعفرانی",
      "شیر دستگاه شکلاتی",
      "شیر فرآوری‌شده",
    ])
  );
  items.push(
    ...mk("سیروپ‌ها", "لیتر", [
      "شکلات",
      "کارامل",
      "فندق",
      "وانیل",
      "توت‌فرنگی",
      "انبه",
      "موز",
      "بلوبری",
      "آلبالو",
      "نارگیل",
      "نعناع",
    ])
  );
  items.push(
    ...mk("مواد خشک", "کیلوگرم", [
      "پودر کاکائو",
      "پودر کاپوچینو",
      "ماسالا",
      "کرک",
      "نسکافه",
      "هات چاکلت",
      "قهوه",
      "شکر",
      "خرده پسته",
      "پسته",
      "گردو",
      "بادام هندی",
      "بادام درختی",
      "اسمارتیز ریز",
      "اسمارتیز درشت",
    ])
  );
  items.push(
    ...mk("مواد تزئینی", "کیلوگرم", [
      "عسل",
      "خرده پسته",
      "مغزیجات ترکیبی",
      "اسمارتیز",
      "ویفر",
      "بیسکویت اورئو",
    ])
  );

  const packagingBundle = mk(
    "بسته‌بندی و ظروف",
    "عدد",
    [
      "لیوان ۴۵۰",
      "لیوان ۳۵۰",
      "لیوان آبمیوه",
      "لیوان اسپک",
      "درب لیوان اسپک",
      "لیوان برگرم کوچک",
      "لیوان برگرم بزرگ",
      "درب لیوان برگرم کوچک",
      "درب لیوان برگرم بزرگ",
      "کاپ قهوه تک",
      "کاپ قهوه دبل",
      "قاشق بستنی",
      "قاشق آب‌هویج",
      "نی آبمیوه",
      "نی شیرموز",
      "نی آبمیوه بیرون‌بر",
      "نی شیرموز بیرون‌بر",
      "نی اسپک",
      "کاسه معجون",
      "درب کاسه معجون",
      "کاسه بستنی",
      "درب کاسه بستنی",
      "کاسه فالوده",
      "درب کاسه فالوده",
      "کاسه کیلویی",
      "درب کاسه کیلویی",
      "جعبه کیک ۱ کیلویی",
      "جعبه کیک ۱.۵ کیلویی",
      "جعبه کیک ۲ کیلویی",
      "بشقاب کاغذی",
      "بشقاب لوکس",
      "جالیوانی ۲تایی",
      "جالیوانی ۴تایی",
      "سلفون غذا",
      "بطری ۰.۵ لیتری",
      "بطری ۱ لیتری",
      "بطری ۱.۵ لیتری",
      "درب بطری تک‌نفره",
      "درب بطری لیتری",
      "رول کارتن",
      "رول پرینتر",
      "دستکش",
      "لانچ کوچک",
      "لانچ بزرگ",
      "کارد",
      "چنگال",
      "نان حصیری",
      "قیف ساده بستنی",
      "قیف مینیاتوری",
      "قیف فانتزی",
    ],
    "disposable"
  );
  const bagUnitOverrides = ["سلفون غذا", "رول کارتن", "رول پرینتر", "دستکش"];
  packagingBundle.forEach((it) => {
    if (bagUnitOverrides.includes(it.name)) it.unit = "بسته";
  });
  items.push(...packagingBundle);

  items.push(
    ...mk(
      "اقلام مصرفی",
      "بسته",
      [
        "دستمال رولی",
        "دستمال کارتی",
        "دستمال اقتصادی",
        "نایلون کوچک",
        "نایلون متوسط",
        "نایلون بزرگ",
        "پک شربت",
        "پلاستیک زباله رولی",
        "پلاستیک زباله کوچک",
        "پلاستیک زباله بزرگ",
      ],
      "disposable"
    )
  );
  items.push(...mk("مواد شوینده", "عدد", ["مایع دستشویی", "وایتکس"], "disposable"));
  items.push(...mk("نوشیدنی‌ها", "عدد", ["آب معدنی کوچک", "آب معدنی بزرگ"], "disposable"));

  return items.map((it, idx) => {
    let expiresAt: string | undefined = undefined;
    if (it.category === "شیر") {
      expiresAt = it.name.includes("فرآوری") ? isoDaysFromNow(1) : isoDaysFromNow(2);
    } else if (it.category === "مایه‌های آماده") {
      expiresAt = it.name.includes("شیرموز") ? isoDaysFromNow(1) : isoDaysFromNow(3);
    } else if (it.category === "میوه تازه" && (it.name === "توت‌فرنگی" || it.name === "موز")) {
      expiresAt = isoDaysFromNow(2);
    }
    return {
      ...it,
      quantity: idx < 6 ? (idx % 2 === 0 ? 4 : 1) : 6,
      minThreshold: defaultMin(it.unit),
      ...(expiresAt ? { expiresAt } : {}),
    };
  });
}

const ROLES_BY_LOCATION: Record<string, string[]> = {
  branch1: ["branch_manager", "cashier", "staff"],
  central: ["ceo", "accountant", "cashier", "staff"],
  warehouse: ["staff", "accountant"],
};

/* ------------------------------ UI Atoms ------------------------------ */
function Badge({ children, tone = "gray" }: { children: React.ReactNode; tone?: string }) {
  const c =
    {
      gray: "bg-gray-100 text-gray-600 border-gray-200",
      orange: "bg-orange-50 text-orange-700 border-orange-200",
      green: "bg-green-50 text-green-700 border-green-200",
      red: "bg-red-50 text-red-700 border-red-200",
    }[tone] || "bg-gray-100 text-gray-600";
  return (
    <span className={`inline-flex px-2 py-1 rounded-full border text-[11px] ${c}`}>
      {children}
    </span>
  );
}
function toneStatus(s: string) {
  return s === "دریافت شد" ? "green" : s === "در انتظار بررسی" ? "gray" : "orange";
}
function Modal({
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
      className="fixed inset-0 z-40 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`bg-white w-full ${
          wide ? "max-w-2xl" : "max-w-md"
        } rounded-t-2xl sm:rounded-2xl border border-[#DCE6D3] max-h-[92vh] overflow-auto`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#DCE6D3] sticky top-0 bg-white z-10">
          <div className="text-sm font-semibold text-[#002D1E]">{title}</div>
          <button
            onClick={onClose}
            aria-label="بستن پنجره"
            className="p-1.5 rounded-lg border border-[#DCE6D3]"
          >
            <X size={14} />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

/* --------------------- جستجوی صوتی فارسی (Hands-Free Voice Search) --------------------- */
function VoiceSearchButton({
  onTranscript,
  onClear,
  hasValue,
}: {
  onTranscript: (text: string) => void;
  onClear?: () => void;
  hasValue?: boolean;
}) {
  const [listening, setListening] = useState(false);
  const [fallbackOpen, setFallbackOpen] = useState(false);
  const recRef = useRef<any>(null);

  const toggleListen = () => {
    triggerHaptic(15);
    if (listening && recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }
    const SpeechRec =
      typeof window !== "undefined" &&
      ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
    if (!SpeechRec) {
      setFallbackOpen((v) => !v);
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = "fa-IR";
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onstart = () => {
        setListening(true);
        setFallbackOpen(false);
      };
      rec.onresult = (event: any) => {
        let transcript = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        const cleaned = transcript.replace(/[،,.؟?!。]/g, "").trim();
        if (cleaned) onTranscript(cleaned);
      };
      rec.onerror = () => {
        setListening(false);
        setFallbackOpen(true);
      };
      rec.onend = () => {
        setListening(false);
      };
      recRef.current = rec;
      rec.start();
    } catch {
      setListening(false);
      setFallbackOpen(true);
    }
  };

  return (
    <>
      <div className="absolute left-2 top-1.5 flex items-center gap-1">
        {hasValue && onClear && (
          <button
            type="button"
            onClick={() => {
              onClear();
              setFallbackOpen(false);
            }}
            title="پاک کردن جستجو"
            aria-label="پاک کردن جستجو"
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700"
          >
            <X size={13} />
          </button>
        )}
        <button
          type="button"
          onClick={toggleListen}
          title="جستجوی صوتی فارسی (با میکروفون)"
          aria-label="جستجوی صوتی فارسی"
          className={`p-1.5 rounded-lg border transition flex items-center gap-1 ${
            listening
              ? "bg-red-600 text-white border-red-600 animate-pulse"
              : fallbackOpen
              ? "bg-[#002D1E] text-white border-[#002D1E]"
              : "bg-[#F7FBF4] text-[#002D1E] border-[#DCE6D3] hover:bg-[#EAF6F3]"
          }`}
        >
          {listening ? <MicOff size={13} /> : <Mic size={13} />}
          {listening && <span className="text-[10px] font-semibold">بگویید…</span>}
        </button>
      </div>
      {fallbackOpen && (
        <div className="mt-1.5 bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl p-2 text-[11px] text-[#002D1E] flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-gray-600">
            انتخاب سریع صوتی / لمسی اقلام پرمصرف:
          </span>
          <div className="flex flex-wrap gap-1">
            {["پسته", "وانیل", "شکلات", "موز", "شیر", "انبه", "قیف", "لیوان"].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => {
                  onTranscript(w);
                  setFallbackOpen(false);
                }}
                className="px-2 py-0.5 rounded-lg bg-white border border-[#DCE6D3] hover:bg-[#002D1E] hover:text-white text-[11px]"
              >
                🎤 {w}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setFallbackOpen(false)}
              className="px-1.5 py-0.5 text-gray-400 hover:text-gray-700"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/* --------------------- تولید الگوی گرافیکی QR قفسه (Shelf QR Matrix SVG) --------------------- */
function ShelfQrSvg({ code, size = 56 }: { code: string; size?: number }) {
  const cells = 11;
  const matrix = useMemo(() => {
    let seed = 2166136261;
    for (let i = 0; i < code.length; i++) {
      seed ^= code.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }
    const grid: boolean[][] = Array.from({ length: cells }, () =>
      Array.from({ length: cells }, () => false)
    );
    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          grid[r0 + r][c0 + c] = r === 0 || r === 2 || c === 0 || c === 2 || (r === 1 && c === 1);
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, cells - 3);
    drawFinder(cells - 3, 0);
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const inTopLeft = r < 4 && c < 4;
        const inTopRight = r < 4 && c >= cells - 4;
        const inBotLeft = r >= cells - 4 && c < 4;
        if (inTopLeft || inTopRight || inBotLeft) continue;
        seed ^= (r * 31 + c * 17) & 0xff;
        seed = Math.imul(seed, 16777619);
        grid[r][c] = (Math.abs(seed) % 10) < 5;
      }
    }
    return grid;
  }, [code]);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${cells} ${cells}`}
      className="shrink-0 bg-white p-1 border border-[#002D1E]/20 rounded"
      shapeRendering="crispEdges"
    >
      {matrix.map((row, r) =>
        row.map((val, c) =>
          val ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#002D1E" /> : null
        )
      )}
    </svg>
  );
}

/* --------------------- مودال اسکنر دوربین بارکد/QR و چاپ برچسب قفسه‌ها --------------------- */
function QrScannerAndLabelsModal({
  inventory,
  categories,
  activeLocation,
  onClose,
  onSelectForSearch,
  onQty,
  onOpenWaste,
}: {
  inventory: any[];
  categories: string[];
  activeLocation: string;
  onClose: () => void;
  onSelectForSearch: (query: string) => void;
  onQty?: (id: string, q: number) => void;
  onOpenWaste?: (item: any) => void;
}) {
  const [tab, setTab] = useState<"scan" | "labels">("scan");
  const [scanInput, setScanInput] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [labelCat, setLabelCat] = useState("همه");
  const [activeScannedId, setActiveScannedId] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = async () => {
    setCameraError("");
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("مرورگر یا دستگاه فعلی دسترسی مستقیم به دوربین ندارد. می‌توانید کد ۴ رقمی روی برچسب قفسه (مثلاً BT-1234) یا نام کالا را در کادر زیر وارد کنید.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      // اگر مرورگر از BarcodeDetector بومی پشتیبانی کند، اسکن خودکار انجام می‌شود
      if (typeof window !== "undefined" && "BarcodeDetector" in window) {
        const Detector = (window as any).BarcodeDetector;
        const detector = new Detector({
          formats: ["qr_code", "code_128", "ean_13", "ean_8"],
        });
        const loop = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
              const code = String(barcodes[0].rawValue).trim();
              triggerHaptic(30);
              setScanInput(code);
              const matched = matchItemByScanOrQuery(inventory, code);
              if (matched.length > 0) {
                setActiveScannedId(matched[0].id);
              }
              stopCamera();
              return;
            }
          } catch {
            // ignore frame error
          }
          if (streamRef.current) requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
      }
    } catch {
      setCameraError("اجازهٔ دسترسی به دوربین داده نشد یا دوربینی یافت نشد. از کادر جستجوی سریع کد قفسه در پایین استفاده کنید.");
      setCameraActive(false);
    }
  };

  const matchedItems = useMemo(() => {
    if (!scanInput.trim()) return inventory.slice(0, 8);
    return matchItemByScanOrQuery(inventory, scanInput);
  }, [inventory, scanInput]);

  const activeItem = useMemo(() => {
    if (activeScannedId) {
      const found = inventory.find((x) => x.id === activeScannedId);
      if (found) return found;
    }
    if (scanInput.trim() && matchedItems.length === 1) return matchedItems[0];
    return null;
  }, [activeScannedId, inventory, scanInput, matchedItems]);

  const labelItems = useMemo(() => {
    return inventory.filter((it) => labelCat === "همه" || it.category === labelCat);
  }, [inventory, labelCat]);

  return (
    <Modal
      title={`اسکنر QR/بارکد و برچسب قفسه‌ها — ${LOCATIONS[activeLocation] || ""}`}
      onClose={() => {
        stopCamera();
        onClose();
      }}
      wide
    >
      <div className="space-y-3">
        <div className="flex gap-1.5 bg-[#F7FBF4] p-1 rounded-xl border border-[#DCE6D3]">
          <button
            type="button"
            onClick={() => setTab("scan")}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
              tab === "scan" ? "bg-[#002D1E] text-white" : "text-[#445140]"
            }`}
          >
            <QrCode size={13} /> اسکن قفسه و شمارش سریع
          </button>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              setTab("labels");
            }}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
              tab === "labels" ? "bg-[#002D1E] text-white" : "text-[#445140]"
            }`}
          >
            <Printer size={13} /> چاپ برچسب QR قفسه‌ها ({inventory.length})
          </button>
        </div>

        {tab === "scan" ? (
          <div className="space-y-3">
            {/* بخش دوربین */}
            <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-2xl p-3 text-center space-y-2">
              {!cameraActive ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-right">
                    <div className="text-xs font-semibold text-[#002D1E]">
                      اسکن بارکد یا QR قفسه
                    </div>
                    <SectionHelpPopover
                      title="راهنمای اسکن و کد قفسه"
                      size="sm"
                      tips={[
                        "دوربین موبایل را روی برچسب QR یا بارکد قفسه بگیرید تا کالا بلافاصله شناسایی شود.",
                        "در صورت نبود دوربین می‌توانید ۴ رقم کد قفسه (مثل BT-1420) یا نام کالا را در کادر پایین وارد کنید.",
                      ]}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={startCamera}
                    className="bg-[#002D1E] text-white rounded-xl px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <QrCode size={14} /> روشن کردن دوربین
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="relative mx-auto max-w-xs rounded-xl overflow-hidden border-2 border-[#3F7D4C] bg-black aspect-video flex items-center justify-center">
                    <video
                      ref={videoRef}
                      className="w-full h-full object-cover"
                      playsInline
                      muted
                    />
                    <div className="absolute inset-4 border-2 border-dashed border-white/80 rounded-lg pointer-events-none" />
                  </div>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="bg-red-600 text-white rounded-lg px-3 py-1.5 text-xs"
                  >
                    بستن دوربین
                  </button>
                </div>
              )}
              {cameraError && (
                <div className="text-[11px] text-orange-800 bg-orange-50 border border-orange-200 rounded-lg p-2 text-right">
                  {cameraError}
                </div>
              )}
            </div>

            {/* ورود کد قفسه یا نام کالا */}
            <div>
              <label className="text-xs font-semibold text-[#002D1E]">
                ورود کد قفسه (SKU / بارکد) یا نام کالا:
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  value={scanInput}
                  onChange={(e) => {
                    setScanInput(e.target.value);
                    setActiveScannedId(null);
                  }}
                  placeholder="مثلاً BT-1042 یا ۴ رقم کد قفسه یا پسته…"
                  className="flex-1 border rounded-xl px-3 py-2.5 text-sm bg-white"
                  autoFocus
                />
                {scanInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setScanInput("");
                      setActiveScannedId(null);
                    }}
                    className="px-3 rounded-xl border border-[#DCE6D3] text-xs bg-white"
                  >
                    پاک کردن
                  </button>
                )}
              </div>
            </div>

            {/* کارت اقدام فوری روی کالای اسکن‌شده */}
            {activeItem && (
              <div className="bg-[#EAF6F3] border-2 border-[#002D1E] rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-block text-[10px] bg-[#002D1E] text-white px-2 py-0.5 rounded mb-1">
                      کد قفسه: <span className="font-mono">{itemSkuCode(activeItem)}</span>
                    </span>
                    <div className="font-bold text-base text-[#002D1E]">{activeItem.name}</div>
                    <div className="text-xs text-[#445140]">
                      دسته: {activeItem.category} · موجودی فعلی:{" "}
                      <b className="tabular-nums text-sm">
                        {activeItem.quantity} {activeItem.unit}
                      </b>{" "}
                      (حد بحرانی: {activeItem.minThreshold})
                    </div>
                  </div>
                  <ShelfQrSvg code={itemSkuCode(activeItem)} size={48} />
                </div>

                {onQty && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#DCE6D3]">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(18);
                          onQty(activeItem.id, Math.max(0, Number(activeItem.quantity) - 5));
                        }}
                        className="px-2.5 py-2 rounded-xl bg-white border border-[#DCE6D3] text-xs tabular-nums font-bold text-[#002D1E]"
                      >
                        -۵
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(12);
                          onQty(activeItem.id, Math.max(0, Number(activeItem.quantity) - 1));
                        }}
                        className="px-3 py-2 rounded-xl bg-white border border-[#DCE6D3] text-xs tabular-nums font-bold text-[#002D1E]"
                      >
                        -۱
                      </button>
                      <span className="px-3 py-2 rounded-xl bg-white border border-[#002D1E] tabular-nums text-sm font-bold min-w-[60px] text-center">
                        {activeItem.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(12);
                          onQty(activeItem.id, Number(activeItem.quantity) + 1);
                        }}
                        className="px-3 py-2 rounded-xl bg-[#002D1E] text-white text-xs tabular-nums font-bold"
                      >
                        +۱
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(18);
                          onQty(activeItem.id, Number(activeItem.quantity) + 5);
                        }}
                        className="px-2.5 py-2 rounded-xl bg-[#3F7D4C] text-white text-xs tabular-nums font-bold"
                      >
                        +۵
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {onOpenWaste && (
                        <button
                          type="button"
                          onClick={() => {
                            stopCamera();
                            onClose();
                            onOpenWaste(activeItem);
                          }}
                          className="px-2.5 py-2 rounded-xl border border-orange-300 bg-orange-50 text-orange-800 text-xs font-semibold"
                        >
                          ثبت ضایعات
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onSelectForSearch(activeItem.name);
                          stopCamera();
                          onClose();
                        }}
                        className="px-3 py-2 rounded-xl bg-white border border-[#DCE6D3] text-[#002D1E] text-xs font-semibold"
                      >
                        نمایش در لیست
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* فهرست اقلام منطبق با کد قفسه */}
            <div className="space-y-1.5 max-h-60 overflow-auto divide-y border border-[#DCE6D3] rounded-xl bg-white">
              {matchedItems.map((it) => {
                const sku = itemSkuCode(it);
                const isSelected = activeItem?.id === it.id;
                return (
                  <div
                    key={it.id}
                    onClick={() => {
                      triggerHaptic(10);
                      setActiveScannedId(it.id);
                    }}
                    className={`p-2.5 flex items-center justify-between gap-2 text-xs cursor-pointer transition ${
                      isSelected ? "bg-[#EAF6F3]" : "hover:bg-[#F7FBF4]"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] bg-[#F7FBF4] border border-[#DCE6D3] text-[#002D1E] px-2 py-0.5 rounded shrink-0">
                        {sku}
                      </span>
                      <span className="font-medium text-[#002D1E] truncate">{it.name}</span>
                      <span className="text-[10px] text-gray-400 shrink-0">({it.category})</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="tabular-nums text-gray-600">
                        {it.quantity} {it.unit}
                      </span>
                      <span className="text-[11px] text-[#3F7D4C] font-semibold">انتخاب</span>
                    </div>
                  </div>
                );
              })}
              {matchedItems.length === 0 && (
                <div className="p-4 text-center text-xs text-gray-500">
                  کالایی با این کد قفسه یا نام پیدا نشد.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl p-2.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[#002D1E]">فیلتر دسته برای چاپ:</span>
                <select
                  value={labelCat}
                  onChange={(e) => setLabelCat(e.target.value)}
                  className="border rounded-lg px-2.5 py-1.5 text-xs bg-white"
                >
                  {["همه", ...categories].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="bg-[#002D1E] text-white rounded-xl px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5"
              >
                <Printer size={13} /> چاپ برچسب‌های قفسه ({labelItems.length} عدد)
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-96 overflow-auto p-1">
              {labelItems.map((it) => {
                const sku = itemSkuCode(it);
                return (
                  <div
                    key={it.id}
                    className="border-2 border-dashed border-[#002D1E]/40 rounded-xl p-2.5 bg-white flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-mono text-[11px] font-bold text-[#002D1E] bg-[#F7FBF4] border border-[#DCE6D3] inline-block px-1.5 py-0.5 rounded">
                        {sku}
                      </div>
                      <div className="font-bold text-xs text-[#002D1E] truncate">{it.name}</div>
                      <div className="text-[10px] text-gray-500 truncate">
                        {it.category} · {it.unit}
                      </div>
                    </div>
                    <ShelfQrSvg code={sku} size={46} />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

function SyncBar({
  sync,
  isBasement,
  loadError,
  usedCache,
}: {
  sync: any;
  isBasement: boolean;
  loadError: string;
  usedCache: boolean;
}) {
  const [slow, setSlow] = useState(false);
  const pending = sync.ops.length > 0;
  useEffect(() => {
    if (!pending) {
      setSlow(false);
      return;
    }
    const t = setTimeout(() => setSlow(true), 1500);
    return () => clearTimeout(t);
  }, [pending]);
  const offline = !sync.online;
  const err = sync.lastError || "";
  const notice =
    err ||
    loadError ||
    (usedCache ? "بخشی از اطلاعات از حافظهٔ این دستگاه نمایش داده می‌شود." : "");
  const show = !!notice || offline || slow || (sync.manual && pending);
  if (!show) return null;
  const warn = !!err || !!loadError || offline;
  const label =
    notice ||
    (offline
      ? "آفلاین — تغییرات روی این دستگاه ذخیره می‌شود"
      : sync.syncing
      ? "در حال ثبت روی سرور…"
      : `${sync.ops.length} تغییر ثبت‌نشده`);
  return (
    <div className="fixed inset-x-0 bottom-20 z-50 px-3 pointer-events-none">
      <div
        className={`pointer-events-auto mx-auto max-w-md rounded-xl border shadow-lg px-3 py-2 text-[11px] ${
          warn
            ? "bg-orange-50 border-orange-200 text-orange-800"
            : "bg-[#EAF6F3] border-[#DCE6D3] text-[#445140]"
        }`}
      >
        <div className="flex items-center gap-2">
          <span className="shrink-0">
            {notice ? (
              <AlertTriangle size={13} />
            ) : offline ? (
              <WifiOff size={13} />
            ) : pending ? (
              <Clock size={13} />
            ) : (
              <Check size={13} />
            )}
          </span>
          <span className="flex-1 min-w-0 leading-5">{label}</span>
          {pending && (
            <button
              onClick={() => syncStore.flush(true)}
              disabled={sync.syncing || offline}
              className="shrink-0 bg-[#002D1E] disabled:opacity-50 text-white rounded-lg px-2.5 py-1.5"
            >
              {sync.syncing ? "…" : "ثبت تغییرات"}
            </button>
          )}
          {err && !pending && (
            <button onClick={() => syncStore.clearError()} className="shrink-0 underline">
              بستن
            </button>
          )}
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 opacity-80">
          <span>آخرین ثبت موفق: {relTime(sync.lastSyncAt)}</span>
          <button onClick={() => syncStore.setManual(!sync.manual)} className="underline">
            {sync.manual ? "حالت ثبت دستی — خودکار کن" : "حالت ثبت دستی (آفلاین)"}
          </button>
        </div>
        {isBasement && sync.manual ? (
          <div className="mt-1 opacity-80">در پایان کار، یک بار «ثبت تغییرات» را بزنید.</div>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------- ورود ------------------------------- */
function Login({
  onLogin,
  brandConfig = DEFAULT_BRAND_CONFIG,
  darkMode = false,
  demoMode = true,
}: {
  onLogin: (u: any) => void;
  brandConfig?: BrandConfig;
  darkMode?: boolean;
  demoMode?: boolean;
}) {
  const [location, setLocation] = useState("branch1");
  const [role, setRole] = useState("branch_manager");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyCode, setBusyCode] = useState("");
  const [showManualForm, setShowManualForm] = useState(!demoMode);
  const [showBoot, setShowBoot] = useState(false);
  const [bootCode, setBootCode] = useState("");
  const [bootPassword, setBootPassword] = useState("");

  useEffect(() => {
    setRole((ROLES_BY_LOCATION[location] || ["staff"])[0]);
  }, [location]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      onLogin(await apiLogin(toEnglishDigits(code), password, role, location));
    } catch (err: any) {
      const m: Record<string, string> = {
        invalid_credentials: "کد پرسنلی یا رمز عبور اشتباه است.",
        wrong_role_or_location: "شعبه یا سمت انتخاب‌شده با حساب شما مطابقت ندارد.",
        password_not_set: "برای این حساب هنوز رمز عبور تعیین نشده است.",
      };
      setError(
        m[err.message] ||
          (err.status === 0
            ? "اتصال به سرور برقرار نشد. اینترنت را بررسی کنید."
            : "ورود انجام نشد.")
      );
    } finally {
      setBusy(false);
    }
  };

  const quickLogin = async (profile: (typeof DEMO_ROLE_PROFILES)[number]) => {
    setError("");
    setBusy(true);
    setBusyCode(profile.code);
    try {
      onLogin(
        await apiLogin(profile.code, profile.password, profile.role, profile.location)
      );
    } catch (err: any) {
      setError(
        err.status === 0
          ? "اتصال به سرور برقرار نشد. اینترنت را بررسی کنید."
          : "ورود به حساب نمونه انجام نشد. دوباره تلاش کنید."
      );
    } finally {
      setBusy(false);
      setBusyCode("");
    }
  };

  const activeLogo = brandConfig?.logoDataUrl || LOGO_URL;
  const activeBrandName = brandConfig?.brandName || DEMO_BRAND_CONFIG.brandName;
  const activeTagline =
    brandConfig?.tagline || DEMO_BRAND_CONFIG.tagline;
  const locMap = brandConfig?.locations || LOCATIONS;

  return (
    <div
      className={`min-h-screen flex items-center justify-center px-4 py-8 sm:p-6 bg-[#EAF6F3] ${
        darkMode ? "boteh-dark" : ""
      }`}
      dir="rtl"
    >
      <div className={`w-full ${demoMode ? "max-w-4xl" : "max-w-md"} space-y-6`}>
        <div className="text-center space-y-2">
          <img
            src={activeLogo}
            alt={`لوگوی ${activeBrandName}`}
            className="boteh-logo-img w-16 h-16 sm:w-20 sm:h-20 mx-auto object-contain drop-shadow-xs rounded-2xl"
          />
          <h1
            className="text-3xl sm:text-4xl text-[#002D1E]"
            style={{ fontFamily: "Lalezar, Vazirmatn, sans-serif", textWrap: "balance" }}
          >
            {activeBrandName}
          </h1>
          <p className="text-xs sm:text-sm text-[#6E7D66] max-w-lg mx-auto leading-6">
            {activeTagline}
          </p>
        </div>

        {demoMode && (
          <section
            aria-label="انتخاب نقش برای ورود سریع"
            className="bg-white rounded-2xl border border-[#DCE6D3] p-4 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#DCE6D3] pb-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[#002D1E]">
                  ورود یک‌کلیک با انتخاب نقش
                </h2>
                <p className="text-xs text-[#6E7D66] mt-0.5">
                  برای بررسی سطح دسترسی و امکانات هر بخش، یکی از نقش‌های زیر را انتخاب کنید؛ تمام اطلاعات قابل ویرایش و ثبت هستند.
                </p>
              </div>
              <div className="text-[11px] text-[#6E7D66] font-mono tabular-nums whitespace-nowrap">
                رمز مشترک حساب‌ها: 123456
              </div>
            </div>

            {error && !showManualForm && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {DEMO_ROLE_PROFILES.map((profile) => {
                const isThisBusy = busy && busyCode === profile.code;
                return (
                  <button
                    key={profile.code}
                    type="button"
                    disabled={busy}
                    onClick={() => quickLogin(profile)}
                    className="group text-right rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] hover:bg-white hover:border-[#002D1E] active:scale-[0.99] transition-all duration-150 p-4 min-h-[112px] flex flex-col justify-between gap-2.5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#002D1E]"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#002D1E] whitespace-nowrap truncate">
                          {profile.title}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-[#6E7D66] shrink-0">
                          {profile.code}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#6E7D66]">
                        {profile.name} · {locMap[profile.location] || profile.location}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <p className="text-xs text-[#445140] leading-5 line-clamp-2">
                        {profile.accessHint}
                      </p>
                      <div className="text-xs font-semibold text-[#3F7D4C] group-hover:text-[#002D1E] transition-colors">
                        {isThisBusy ? "در حال ورود…" : "ورود با این نقش ←"}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-[#DCE6D3] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowManualForm((v) => !v)}
                className="text-xs font-medium text-[#445140] hover:text-[#002D1E] underline underline-offset-4 py-2 min-h-[40px]"
              >
                {showManualForm
                  ? "بستن فرم ورود دستی"
                  : "ورود دستی با کد پرسنلی و رمز عبور"}
              </button>
              <span className="text-[11px] text-[#6E7D66]">
                پس از ورود نیز می‌توانید نقش را در لحظه تغییر دهید
              </span>
            </div>
          </section>
        )}

        {showManualForm && (
          <form
            onSubmit={submit}
            className="bg-white rounded-2xl border border-[#DCE6D3] p-5 space-y-3.5 max-w-md mx-auto w-full"
          >
            <div className="text-sm font-bold text-[#002D1E]">
              ورود با مشخصات پرسنلی
            </div>
            <div>
              <label className="text-xs text-[#445140]">۱. شعبه / محل فعالیت</label>
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="mt-1 w-full border border-[#DCE6D3] rounded-xl px-3 py-3 bg-white text-sm min-h-[44px]"
              >
                {Object.entries(locMap).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-[#445140]">۲. سمت</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="mt-1 w-full border border-[#DCE6D3] rounded-xl px-3 py-3 bg-white text-sm min-h-[44px]"
              >
                {(ROLES_BY_LOCATION[location] || ["branch_manager", "cashier", "staff"]).map(
                  (r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r] || r}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="text-xs text-[#445140]">۳. کد پرسنلی</label>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="mt-1 w-full border border-[#DCE6D3] rounded-xl px-3 py-3 text-sm min-h-[44px]"
                placeholder="مثلاً 100 یا 200"
              />
            </div>
            <div>
              <label className="text-xs text-[#445140]">۴. رمز عبور</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full border border-[#DCE6D3] rounded-xl px-3 py-3 text-sm min-h-[44px]"
                placeholder="رمز عبور"
              />
            </div>
            {error && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </div>
            )}
            <button
              disabled={busy}
              className="w-full bg-[#002D1E] disabled:opacity-60 text-white rounded-xl py-3 text-sm font-semibold min-h-[46px]"
            >
              {busy ? "در حال ورود…" : "ورود به سامانه"}
            </button>
          </form>
        )}

        {SHOW_DEV_TOOLS && (
          <>
            <button
              onClick={() => setShowBoot((v) => !v)}
              className="block mx-auto mt-2 text-[11px] text-[#6E7D66] underline"
            >
              راه‌اندازی اولیه مدیرعامل
            </button>
            {showBoot && (
              <div className="mt-3 bg-white rounded-2xl border border-[#DCE6D3] p-4 space-y-2 max-w-md mx-auto">
                <div className="text-xs font-semibold text-[#002D1E]">
                  فقط برای اولین راه‌اندازی
                </div>
                <input
                  value={bootCode}
                  onChange={(e) => setBootCode(e.target.value)}
                  placeholder="کد راه‌اندازی"
                  className="w-full border rounded-xl px-3 py-2.5 text-sm"
                />
                <input
                  type="password"
                  value={bootPassword}
                  onChange={(e) => setBootPassword(e.target.value)}
                  placeholder="رمز راه‌اندازی"
                  className="w-full border rounded-xl px-3 py-2.5 text-sm"
                />
                <button
                  onClick={async () => {
                    try {
                      onLogin(await apiBootstrap(bootCode, bootPassword));
                      setShowBoot(false);
                    } catch {
                      setError("اطلاعات راه‌اندازی صحیح نیست یا قبلاً استفاده شده است.");
                    }
                  }}
                  className="w-full bg-[#445140] text-white rounded-xl py-2.5 text-xs"
                >
                  ایجاد مدیرعامل
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* --------------------------- ارسال پیامک --------------------------- */
function SmsModal({
  order,
  identity,
  defaultKind = "manual",
  onClose,
}: {
  order: any;
  identity: any;
  defaultKind?: string;
  onClose: () => void;
}) {
  const initialKind =
    order && defaultKind === "manual"
      ? order.status === "ارسال شد"
        ? "order_shipped"
        : order.status === "دریافت شد"
        ? "order_received"
        : "order_created"
      : defaultKind;

  const [smsKind, setSmsKind] = useState(initialKind);
  const [recipients, setRecipients] = useState<any[]>([]);
  const [status, setStatus] = useState<any>(null);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState("");
  const [extra, setExtra] = useState("");
  const [multiPart, setMultiPart] = useState(true);
  const [partCharLimit, setPartCharLimit] = useState(140);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");

  const kindLabel =
    {
      order_shipped: "اطلاع ارسال سفارش (خط خدماتی پترن)",
      order_received: "اطلاع دریافت سفارش (خط خدماتی پترن)",
      order_created: "اطلاع ثبت درخواست (خط خدماتی پترن)",
      manual: "پیام آزاد",
    }[smsKind] || "پیام";

  useEffect(() => {
    (async () => {
      try {
        const [r, s] = await Promise.all([
          apiSmsRecipients(order?.sourceLocation || identity.location),
          apiSmsStatus(),
        ]);
        setRecipients(r.recipients || []);
        setStatus(s);
        const settings = await apiStorageGet(KEY_SMS_SETTINGS)
          .then((d) => (d?.value ? JSON.parse(d.value) : null))
          .catch(() => null);
        if (settings) {
          if (settings.multiPartSms !== undefined) setMultiPart(!!settings.multiPartSms);
          if (settings.partCharLimit) setPartCharLimit(Number(settings.partCharLimit) || 140);
        }
        const tpl =
          settings?.templates?.[initialKind] || DEFAULT_SMS_TEMPLATES[initialKind] || "";
        setMessage(
          order && initialKind !== "manual" ? renderTemplate(tpl, orderVars(order)) : ""
        );
        const first = (r.recipients || [])[0];
        if (first) setPicked({ [first.phone]: true });
      } catch (e: any) {
        setError(
          e.status === 0
            ? "اتصال به سرور برقرار نشد."
            : faErr(e.message) || "دریافت اطلاعات پیامک ناموفق بود."
        );
      }
    })();
  }, [order, identity.location, initialKind]);

  // محاسبه پیش‌نمایش چندمرحله‌ای
  const previewChunks = useMemo(() => {
    if (!multiPart) return [];
    if (order && smsKind !== "manual" && smsKind !== "order_received") {
      const itemChunks = splitOrderItemsIntoChunks(order.items || [], partCharLimit);
      const tpl = DEFAULT_SMS_TEMPLATES[smsKind] || DEFAULT_SMS_TEMPLATES.order_shipped;
      return itemChunks.map((ch) => renderTemplate(tpl, orderVars(order, false, ch)));
    }
    if (message.trim().length > 160) {
      return splitPlainMessage(message.trim(), 150);
    }
    return [];
  }, [multiPart, order, smsKind, partCharLimit, message]);

  const toList = () => {
    const list = Object.keys(picked).filter((p) => picked[p]);
    const ex = normalizePhone(extra);
    if (ex) list.push(ex);
    return Array.from(new Set(list));
  };

  const send = async () => {
    setError("");
    setResult("");
    const to = toList();
    if (!to.length) {
      setError("حداقل یک گیرنده انتخاب کنید.");
      return;
    }
    if (!message.trim()) {
      setError("متن پیام خالی است.");
      return;
    }
    setBusy(true);
    try {
      const d = await apiSmsSend({
        to,
        message,
        kind: smsKind,
        orderId: order?.id || null,
        location: order?.sourceLocation || identity.location,
        multiPart,
        forcePlain: smsKind === "manual" && !order,
      });
      const partsCount = d.totalParts || (d.entries ? d.entries.length : 1);
      setResult(
        d.entry?.dryRun
          ? `در حالت تمرینی ثبت شد (${d.entry.to.length} گیرنده · ${
              partsCount > 1 ? `در ${partsCount} مرحله پیامک پیاپی · ` : ""
            }${d.entry.pattern ? `با پترن خدماتی ${d.entry.pattern} (خط ۹۹۸۲۰۰۴۶۷۶)` : "متن آزاد"})`
          : `پیامک برای ${d.entry.to.length} گیرنده ${
              partsCount > 1 ? `در ${partsCount} مرحله ` : ""
            }ارسال شد.`
      );
    } catch (e: any) {
      setError(
        e.status === 0
          ? "اتصال به سرور برقرار نشد. اگر نت ضعیف است، بعداً دوباره تلاش کنید."
          : e.body?.hint || faErr(e.message) || `ارسال ناموفق بود (${e.message})`
      );
    } finally {
      setBusy(false);
    }
  };

  const willUseServicePattern = Boolean(order && smsKind !== "manual");

  return (
    <Modal title={`پیامک — ${kindLabel}`} onClose={onClose} wide>
      {/* نشانگر خط ارسالی برای جلوگیری از سردرگمی بین خط ۵۰۰۰ و خط خدماتی ۹۹۸۲ */}
      <div
        className={`mb-3 text-[11px] rounded-xl p-2.5 border flex items-center justify-between gap-2 ${
          willUseServicePattern
            ? "bg-green-50 border-green-200 text-green-800"
            : "bg-orange-50 border-orange-200 text-orange-800"
        }`}
      >
        <div>
          <div className="font-semibold">
            {willUseServicePattern
              ? "✓ ارسال از خط خدماتی پترن ملی‌پیامک (۹۹۸۲۰۰۴۶۷۶ — بدون خطای کد ۱۱)"
              : "⚠️ حالت پیام آزاد (خط ۵۰۰۰۴۰۰۱۲۰۱۰۴۲ — احتمال رد شدن با کد ۱۱ برای شماره‌های تبلیغات‌بسته)"}
          </div>
          <div className="text-[10px] opacity-85 mt-0.5">
            {willUseServicePattern
              ? "این پیامک از طریق وب‌سرویس BaseServiceNumber با کد پترن تأییدشده ارسال می‌شود."
              : "برای سفارش‌ها پیشنهاد می‌شود روی یکی از دکمه‌های «قالب ارسال» یا «قالب ثبت» کلیک کنید تا با پترن خدماتی برود."}
          </div>
        </div>
      </div>

      {order && (
        <div className="mb-3 text-[11px] bg-[#EAF6F3] border border-[#DCE6D3] rounded-lg p-2 leading-5">
          <div className="font-semibold text-[#002D1E]">
            سفارش <span className="font-mono">{orderCode(order.id)}</span> —{" "}
            {order.sourceLabel} — {order.items?.length || 0} قلم (
            {CENTRAL_STATUSES.includes(order.status) ? order.status : ""})
          </div>
          <div className="text-[#445140] mt-0.5">
            {order.items
              .map((l: any) => `${l.name} ×${l.quantity}${l.unit ? " " + l.unit : ""}`)
              .join("، ")}
          </div>
        </div>
      )}

      <div className="space-y-3">
        <div>
          <div className="text-xs font-semibold text-[#002D1E] mb-1.5">گیرندگان</div>
          {recipients.length === 0 && (
            <div className="text-[11px] text-gray-500 bg-white border rounded-lg p-2">
              گیرنده‌ای ذخیره نشده. مدیرعامل می‌تواند در «تنظیمات» شماره‌ها را اضافه کند، یا
              شماره را دستی وارد کنید.
            </div>
          )}
          <div className="space-y-1.5">
            {recipients.map((r) => (
              <label
                key={r.phone}
                className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer ${
                  picked[r.phone]
                    ? "bg-green-50 border-green-200"
                    : "border-[#DCE6D3] bg-white"
                }`}
              >
                <input
                  type="checkbox"
                  checked={!!picked[r.phone]}
                  onChange={() => setPicked((p) => ({ ...p, [r.phone]: !p[r.phone] }))}
                  className="w-4 h-4"
                />
                <div className="flex-1 min-w-0 text-xs">
                  <div className="truncate">{r.label}</div>
                  <div className="font-mono text-[11px] text-gray-500">{r.phone}</div>
                </div>
              </label>
            ))}
          </div>
        </div>

        {["ceo", "branch_manager"].includes(identity.role) && (
          <div>
            <label className="text-xs text-[#445140]">شمارهٔ دیگر (اختیاری)</label>
            <input
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              inputMode="numeric"
              placeholder="09xxxxxxxxx"
              className="mt-1 w-full border rounded-xl px-3 py-2.5 text-sm font-mono"
            />
            {extra && !normalizePhone(extra) && (
              <div className="text-[11px] text-red-600 mt-1">
                شمارهٔ موبایل معتبر نیست.
              </div>
            )}
          </div>
        )}

        {/* گزینه ارسال دومرحله‌ای / چندمرحله‌ای خودکار */}
        <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl p-2.5 space-y-2">
          <label className="flex items-center justify-between text-xs cursor-pointer">
            <span className="font-semibold text-[#002D1E] flex items-center gap-1.5">
              <Split size={14} className="text-[#3F7D4C]" />
              ارسال خودکار دو/چندمرحله‌ای برای سفارش‌های طولانی (جلوگیری از حذف اقلام با …)
            </span>
            <input
              type="checkbox"
              checked={multiPart}
              onChange={(e) => setMultiPart(e.target.checked)}
              className="w-4 h-4"
            />
          </label>
          {previewChunks.length > 1 && (
            <div className="space-y-1.5 pt-1 border-t border-[#DCE6D3]">
              <div className="text-[11px] text-[#3F7D4C] font-semibold">
                این سفارش طولانی است و سیستم به‌صورت خودکار در {previewChunks.length} پیامک پیاپی کامل می‌فرستد:
              </div>
              {previewChunks.map((ch, idx) => (
                <div
                  key={idx}
                  className="text-[11px] bg-white border border-[#DCE6D3] rounded-lg p-2 leading-5"
                >
                  <span className="font-bold text-[#002D1E]">پیامک مرحله {idx + 1}: </span>
                  <span className="text-[#445140]">{ch}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="text-xs text-[#445140]">
            متن پیامک ({message.length} کاراکتر)
          </label>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value.slice(0, 640))}
            rows={3}
            className="mt-1 w-full border rounded-xl px-3 py-2.5 text-sm leading-6"
            placeholder="متن پیامک…"
          />
          <div className="mt-1 flex gap-1.5 flex-wrap">
            {order && (
              <button
                type="button"
                onClick={() => {
                  setMessage(
                    renderTemplate(DEFAULT_SMS_TEMPLATES.order_created, orderVars(order))
                  );
                  setSmsKind("order_created");
                }}
                className={`text-[11px] border rounded-lg px-2.5 py-1 ${
                  smsKind === "order_created"
                    ? "bg-[#002D1E] text-white border-[#002D1E]"
                    : "bg-white"
                }`}
              >
                قالب ثبت درخواست (پترن)
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMessage(
                  renderTemplate(DEFAULT_SMS_TEMPLATES.order_shipped, orderVars(order || {}))
                );
                setSmsKind("order_shipped");
              }}
              className={`text-[11px] border rounded-lg px-2.5 py-1 ${
                smsKind === "order_shipped"
                  ? "bg-[#002D1E] text-white border-[#002D1E]"
                  : "bg-white"
              }`}
            >
              قالب ارسال سفارش (پترن)
            </button>
            <button
              type="button"
              onClick={() => {
                setMessage(
                  renderTemplate(DEFAULT_SMS_TEMPLATES.order_received, orderVars(order || {}))
                );
                setSmsKind("order_received");
              }}
              className={`text-[11px] border rounded-lg px-2.5 py-1 ${
                smsKind === "order_received"
                  ? "bg-[#002D1E] text-white border-[#002D1E]"
                  : "bg-white"
              }`}
            >
              قالب تأیید دریافت (پترن)
            </button>
            <button
              type="button"
              onClick={() => {
                setMessage("");
                setSmsKind("manual");
              }}
              className={`text-[11px] border rounded-lg px-2.5 py-1 ${
                smsKind === "manual"
                  ? "bg-orange-700 text-white border-orange-700"
                  : "bg-white"
              }`}
            >
              پیام آزاد دستی
            </button>
          </div>
        </div>
        {error && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2">
            {error}
          </div>
        )}
        {result && (
          <div className="text-xs text-green-700 bg-green-50 border border-green-200 rounded-lg p-2">
            {result}
          </div>
        )}
        <button
          onClick={send}
          disabled={busy || message.trim().length === 0}
          className="w-full bg-[#002D1E] disabled:opacity-50 text-white rounded-xl py-3 text-sm font-semibold flex items-center justify-center gap-2"
        >
          <Send size={16} />
          {busy
            ? "در حال ارسال…"
            : previewChunks.length > 1
            ? `ارسال در ${previewChunks.length} مرحله پیاپی`
            : "ارسال پیامک"}
        </button>
        <div className="text-[11px] text-gray-500">تعداد گیرندگان: {toList().length}</div>
      </div>
    </Modal>
  );
}

/* ---------------- مودال مدیریت دسته‌ها و واحدهای شمارش ---------------- */
function CatalogMetaModal({
  categories,
  units,
  onSaveMeta,
  onRenameCategoryInInventory,
  onRenameUnitInInventory,
  onClose,
}: {
  categories: string[];
  units: string[];
  onSaveMeta: (nextCats: string[], nextUnits: string[]) => void;
  onRenameCategoryInInventory: (oldName: string, newName: string) => void;
  onRenameUnitInInventory: (oldUnit: string, newUnit: string) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"categories" | "units">("categories");
  const [newCat, setNewCat] = useState("");
  const [newUnit, setNewUnit] = useState("");
  const [editingCat, setEditingCat] = useState<{ oldName: string; value: string } | null>(null);
  const [editingUnit, setEditingUnit] = useState<{ oldName: string; value: string } | null>(null);
  const [notice, setNotice] = useState("");

  const addCat = () => {
    const c = newCat.trim();
    if (!c) return;
    if (categories.includes(c)) {
      setNotice("این دسته از قبل وجود دارد.");
      return;
    }
    const next = [...categories, c];
    onSaveMeta(next, units);
    setNewCat("");
    setNotice(`دستهٔ «${c}» اضافه شد.`);
  };

  const saveRenameCat = () => {
    if (!editingCat) return;
    const target = editingCat.value.trim();
    if (!target || target === editingCat.oldName) {
      setEditingCat(null);
      return;
    }
    const next = categories.map((c) => (c === editingCat.oldName ? target : c));
    onSaveMeta(Array.from(new Set(next)), units);
    onRenameCategoryInInventory(editingCat.oldName, target);
    setNotice(`دستهٔ «${editingCat.oldName}» به «${target}» تغییر نام یافت و روی کالاها اعمال شد.`);
    setEditingCat(null);
  };

  const deleteCat = (c: string) => {
    const next = categories.filter((x) => x !== c);
    onSaveMeta(next, units);
    setNotice(`دستهٔ «${c}» از فهرست دسته‌ها حذف شد.`);
  };

  const addUnit = () => {
    const u = newUnit.trim();
    if (!u) return;
    if (units.includes(u)) {
      setNotice("این واحد شمارش از قبل وجود دارد.");
      return;
    }
    const next = [...units, u];
    onSaveMeta(categories, next);
    setNewUnit("");
    setNotice(`واحد شمارش «${u}» اضافه شد.`);
  };

  const saveRenameUnit = () => {
    if (!editingUnit) return;
    const target = editingUnit.value.trim();
    if (!target || target === editingUnit.oldName) {
      setEditingUnit(null);
      return;
    }
    const next = units.map((u) => (u === editingUnit.oldName ? target : u));
    onSaveMeta(categories, Array.from(new Set(next)));
    onRenameUnitInInventory(editingUnit.oldName, target);
    setNotice(`واحد «${editingUnit.oldName}» به «${target}» تغییر یافت و روی کالاها اعمال شد.`);
    setEditingUnit(null);
  };

  const deleteUnit = (u: string) => {
    const next = units.filter((x) => x !== u);
    onSaveMeta(categories, next);
    setNotice(`واحد «${u}» حذف شد.`);
  };

  return (
    <Modal title="مدیریت دسته‌بندی‌ها و واحدهای شمارش" onClose={onClose} wide>
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTab("categories")}
            className={`flex-1 py-2 rounded-xl text-xs font-semibold border ${
              tab === "categories"
                ? "bg-[#002D1E] text-white border-[#002D1E]"
                : "bg-white text-[#445140] border-[#DCE6D3]"
            }`}
          >
            دسته‌بندی کالاها ({categories.length})
          </button>
          <button
            onClick={() => setTab("units")}
            className={`flex-1 py-2 rounded-xl text-xs font-semibold border ${
              tab === "units"
                ? "bg-[#002D1E] text-white border-[#002D1E]"
                : "bg-white text-[#445140] border-[#DCE6D3]"
            }`}
          >
            واحدهای شمارش ({units.length})
          </button>
          <SectionHelpPopover
            title="دسته‌ها و واحدها"
            size="sm"
            tips={[
              "با تغییر نام هر دسته یا واحد شمارش، تمام کالاهای فعلی انبار نیز به‌صورت خودکار به‌روزرسانی می‌شوند.",
            ]}
          />
        </div>

        {notice && (
          <div className="text-xs bg-green-50 border border-green-200 text-green-800 rounded-xl p-2">
            {notice}
          </div>
        )}

        {tab === "categories" ? (
          <div className="space-y-3">
            <div className="flex gap-2">
              <input
                value={newCat}
                onChange={(e) => setNewCat(e.target.value)}
                placeholder="نام دستهٔ جدید (مثلاً: تاپینگ و سس‌ها)"
                className="flex-1 border border-[#DCE6D3] rounded-xl px-3 py-2 text-sm"
              />
              <button
                onClick={addCat}
                className="bg-[#002D1E] text-white rounded-xl px-4 py-2 text-xs font-semibold flex items-center gap-1"
              >
                <Plus size={14} /> افزودن دسته
              </button>
            </div>
            <div className="divide-y border border-[#DCE6D3] rounded-2xl bg-[#F7FBF4] max-h-80 overflow-auto">
              {categories.map((c) => (
                <div key={c} className="p-2.5 flex items-center justify-between gap-2 bg-white">
                  {editingCat?.oldName === c ? (
                    <div className="flex-1 flex items-center gap-1.5">
                      <input
                        value={editingCat.value}
                        onChange={(e) => setEditingCat({ ...editingCat, value: e.target.value })}
                        className="flex-1 border rounded-lg px-2.5 py-1 text-xs"
                      />
                      <button
                        onClick={saveRenameCat}
                        className="bg-[#3F7D4C] text-white rounded-lg px-2.5 py-1 text-xs"
                      >
                        ذخیره
                      </button>
                      <button
                        onClick={() => setEditingCat(null)}
                        className="border rounded-lg px-2 py-1 text-xs"
                      >
                        لغو
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="text-xs font-medium text-[#002D1E]">{c}</span>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => setEditingCat({ oldName: c, value: c })}
                          aria-label={`ویرایش دسته ${c}`}
                          className="p-1.5 rounded-lg border border-[#DCE6D3] text-[#445140] hover:bg-gray-50"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          onClick={() => deleteCat(c)}
                          aria-label={`حذف دسته ${c}`}
                          className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-2">
              <input
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                placeholder="نام واحد جدید (مثلاً: باکس، شل، بطری)"
                className="flex-1 border border-[#DCE6D3] rounded-xl px-3 py-2 text-sm"
              />
              <button
                onClick={addUnit}
                className="bg-[#002D1E] text-white rounded-xl px-4 py-2 text-xs font-semibold flex items-center gap-1"
              >
                <Plus size={14} /> افزودن واحد
              </button>
            </div>
            <div className="divide-y border border-[#DCE6D3] rounded-2xl bg-[#F7FBF4] max-h-80 overflow-auto">
              {units.map((u) => (
                <div key={u} className="p-2.5 flex items-center justify-between gap-2 bg-white">
                  {editingUnit?.oldName === u ? (
                    <div className="flex-1 flex items-center gap-1.5">
                      <input
                        value={editingUnit.value}
                        onChange={(e) => setEditingUnit({ ...editingUnit, value: e.target.value })}
                        className="flex-1 border rounded-lg px-2.5 py-1 text-xs"
                      />
                      <button
                        onClick={saveRenameUnit}
                        className="bg-[#3F7D4C] text-white rounded-lg px-2.5 py-1 text-xs"
                      >
                        ذخیره
                      </button>
                      <button
                        onClick={() => setEditingUnit(null)}
                        className="border rounded-lg px-2 py-1 text-xs"
                      >
                        لغو
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="text-xs font-medium text-[#002D1E]">{u}</span>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => setEditingUnit({ oldName: u, value: u })}
                          aria-label={`ویرایش واحد ${u}`}
                          className="p-1.5 rounded-lg border border-[#DCE6D3] text-[#445140] hover:bg-gray-50"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          onClick={() => deleteUnit(u)}
                          aria-label={`حذف واحد ${u}`}
                          className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------- انبار ------------------------------- */
const QTY_TEXT = new Map<string, string>();

function QtyInput({
  value,
  onCommit,
  className,
  blankZero,
  qtyKey,
}: {
  value: number;
  onCommit: (v: number) => void;
  className?: string;
  blankZero?: boolean;
  qtyKey?: string;
}) {
  const shown = (v: number) => {
    const n = Math.max(0, Number(v) || 0);
    return blankZero && n === 0 ? "" : String(n);
  };
  const [text, setText] = useState(shown(value));
  const focused = useRef(false);
  const timer = useRef<any>(null);
  const textRef = useRef(text);
  textRef.current = text;

  useEffect(() => {
    if (!focused.current) {
      setText(shown(value));
      if (qtyKey != null) QTY_TEXT.delete(String(qtyKey));
    }
  }, [value, qtyKey]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const commitNow = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    onCommit(Math.max(0, Number(textRef.current || 0) || 0));
  };

  return (
    <input
      value={text}
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      aria-label="تعداد موجودی"
      onFocus={() => {
        focused.current = true;
      }}
      onChange={(e) => {
        const v = toEnglishDigits(e.target.value).replace(/[^\d]/g, "");
        textRef.current = v;
        setText(v);
        if (qtyKey != null) QTY_TEXT.set(String(qtyKey), v);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          timer.current = null;
          onCommit(Math.max(0, Number(textRef.current || 0) || 0));
        }, 350);
      }}
      onBlur={() => {
        focused.current = false;
        commitNow();
        setText(shown(Number(textRef.current || 0)));
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      className={className}
    />
  );
}

function Inventory({
  inventory,
  categories,
  units,
  identity,
  activeLocation,
  sync,
  draftedIds,
  suggestions,
  orders = [],
  wasteLog = [],
  features = DEFAULT_BRAND_FEATURES,
  onQty,
  onSaveFull,
  onSaveSuggestions,
  onSaveCatalogMeta,
  onRecordWaste,
  onRecordAudit,
}: {
  inventory: any[];
  categories: string[];
  units: string[];
  identity: any;
  activeLocation: string;
  sync: any;
  draftedIds: Set<string>;
  suggestions: any[];
  orders?: any[];
  wasteLog?: WasteEntry[];
  features?: BrandFeatures;
  onQty: (id: string, q: number) => void;
  onSaveFull: (next: any[], label?: string) => Promise<void>;
  onSaveSuggestions: (next: any[]) => Promise<void>;
  onSaveCatalogMeta: (cats: string[], units: string[]) => void;
  onRecordWaste?: (entry: WasteEntry) => void;
  onRecordAudit?: (action: AuditEntry["action"], label: string) => void;
}) {
  const canManage = identity.role === "ceo" || identity.role === "branch_manager";
  const [open, setOpen] = useState(false);
  const [metaModalOpen, setMetaModalOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [kardexItem, setKardexItem] = useState<any>(null);
  const [stocktakeOpen, setStocktakeOpen] = useState(false);
  const [stocktakeCounts, setStocktakeCounts] = useState<Record<string, string>>({});
  const [stocktakeReview, setStocktakeReview] = useState(false);
  const [wasteItem, setWasteItem] = useState<any>(null);
  const [wasteQty, setWasteQty] = useState("1");
  const [wasteReason, setWasteReason] = useState(WASTE_REASONS[0]);
  const [wasteNote, setWasteNote] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("همه");
  const [groupFilter, setGroupFilter] = useState("all");
  const [onlyLow, setOnlyLow] = useState(false);
  const [onlyExpiring, setOnlyExpiring] = useState(false);
  const [onlyPinned, setOnlyPinned] = useState(false);
  const [fastCountMode, setFastCountMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(KEY_FAST_COUNT_MODE) === "1";
    } catch {
      return false;
    }
  });
  const [pinnedIds, setPinnedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(KEY_PINNED_ITEMS(activeLocation));
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [shiftNote, setShiftNote] = useState<{ text: string; by: string; at: string } | null>(null);
  const [shiftNoteOpen, setShiftNoteOpen] = useState(false);
  const [shiftNoteDraft, setShiftNoteDraft] = useState("");
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const mobileToolsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!mobileToolsOpen) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (!mobileToolsRef.current?.contains(e.target as Node)) {
        setMobileToolsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileToolsOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [mobileToolsOpen]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY_PINNED_ITEMS(activeLocation));
      setPinnedIds(raw ? JSON.parse(raw) : []);
    } catch {
      setPinnedIds([]);
    }
    try {
      const rawNote = localStorage.getItem(KEY_SHIFT_NOTE(activeLocation));
      const parsed = rawNote ? JSON.parse(rawNote) : null;
      setShiftNote(parsed);
      setShiftNoteDraft(parsed?.text || "");
    } catch {
      setShiftNote(null);
      setShiftNoteDraft("");
    }
  }, [activeLocation]);

  const togglePin = (itemId: string) => {
    triggerHaptic(12);
    setPinnedIds((prev) => {
      const next = prev.includes(itemId) ? prev.filter((x) => x !== itemId) : [...prev, itemId];
      try {
        localStorage.setItem(KEY_PINNED_ITEMS(activeLocation), JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const toggleFastCount = () => {
    triggerHaptic(15);
    setFastCountMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(KEY_FAST_COUNT_MODE, next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };

  const saveShiftNote = () => {
    const trimmed = shiftNoteDraft.trim();
    const next = trimmed ? { text: trimmed, by: identity.name, at: nowLabel() } : null;
    setShiftNote(next);
    setShiftNoteOpen(false);
    try {
      if (next) localStorage.setItem(KEY_SHIFT_NOTE(activeLocation), JSON.stringify(next));
      else localStorage.removeItem(KEY_SHIFT_NOTE(activeLocation));
    } catch {
      // ignore
    }
  };

  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({
    name: "",
    category: "",
    unit: units[0] || "عدد",
    quantity: "",
    minThreshold: "",
    unitPrice: "",
    barcode: "",
  });

  const pendingIds = useMemo(() => {
    const m = new Map<string, number>();
    sync.ops
      .filter((o: any) => o.kind === "inv.quantities")
      .forEach((o: any) =>
        o.payload.items.forEach((x: any) => m.set(String(x.id), Number(x.quantity) || 0))
      );
    return m;
  }, [sync.ops]);

  const allCategories = useMemo(() => {
    const dynamicFromItems = inventory.map((i) => i.category).filter(Boolean);
    return Array.from(new Set([...categories, ...dynamicFromItems, "سایر"]));
  }, [categories, inventory]);

  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  const cats = ["همه", ...allCategories];
  const filtered = inventory.filter((it) => {
    if (groupFilter !== "all" && it.group !== groupFilter) return false;
    if (category !== "همه" && it.category !== category) return false;
    if (onlyLow && Number(it.quantity) > Number(it.minThreshold)) return false;
    if (onlyExpiring && !classifyExpiryStatus(it.expiresAt).isAlert) return false;
    if (onlyPinned && !pinnedSet.has(it.id)) return false;
    if (search.trim()) {
      const q = toEnglishDigits(search.trim()).toUpperCase();
      const sku = itemSkuCode(it);
      const matchName = it.name.includes(search.trim());
      const matchSku =
        sku === q ||
        sku.replace("BT-", "") === q ||
        (it.barcode && String(it.barcode).toUpperCase().includes(q));
      if (!matchName && !matchSku) return false;
    }
    return true;
  });

  const grouped = allCategories
    .map((c) => {
      const baseCatItems = filtered.filter((it) => it.category === c);
      const catItems = onlyExpiring
        ? sortItemsFefo(baseCatItems)
        : baseCatItems.sort((a, b) => {
            const pa = pinnedSet.has(a.id) ? 1 : 0;
            const pb = pinnedSet.has(b.id) ? 1 : 0;
            if (pa !== pb) return pb - pa;
            const ea = classifyExpiryStatus(a.expiresAt).isAlert ? 1 : 0;
            const eb = classifyExpiryStatus(b.expiresAt).isAlert ? 1 : 0;
            return eb - ea;
          });
      return { cat: c, items: catItems };
    })
    .filter((g) => g.items.length > 0);
  const lowCount = inventory.filter((i) => Number(i.quantity) <= Number(i.minThreshold)).length;
  const expiringCount = inventory.filter((i) => classifyExpiryStatus(i.expiresAt).isAlert).length;
  const pinnedCount = inventory.filter((i) => pinnedSet.has(i.id)).length;

  const submit = async () => {
    if (!form.name.trim() || !form.category) return;
    const it = {
      id: uid(),
      group: "food",
      subcategory: null,
      name: form.name.trim(),
      category: form.category,
      unit: form.unit,
      quantity: Number(form.quantity) || 0,
      minThreshold: Number(form.minThreshold) || defaultMin(form.unit),
      unitPrice: Number(form.unitPrice) || 0,
      barcode: form.barcode.trim() || undefined,
    };
    await onSaveFull([...inventory, it], `افزودن «${it.name}»`);
    onRecordAudit?.("item_edit", `افزودن قلم جدید «${it.name}» (${it.quantity} ${it.unit})`);
    setForm({
      name: "",
      category: "",
      unit: units[0] || "عدد",
      quantity: "",
      minThreshold: "",
      unitPrice: "",
      barcode: "",
    });
    setOpen(false);
  };

  const saveEdit = async () => {
    if (!editing) return;
    const next = inventory.map((it) => (it.id === editing.id ? { ...it, ...editing } : it));
    await onSaveFull(next, `ویرایش «${editing.name}»`);
    onRecordAudit?.("item_edit", `ویرایش مشخصات «${editing.name}»`);
    setEditing(null);
  };

  const submitWaste = async () => {
    if (!wasteItem) return;
    const q = Math.max(0, Number(toEnglishDigits(wasteQty)) || 0);
    if (q <= 0) return;
    const nextQty = Math.max(0, (Number(wasteItem.quantity) || 0) - q);
    onQty(wasteItem.id, nextQty);
    const entry: WasteEntry = {
      id: uid(),
      at: nowLabel(),
      atMs: Date.now(),
      location: activeLocation,
      locationLabel: LOCATIONS[activeLocation] || activeLocation,
      itemId: wasteItem.id,
      itemName: wasteItem.name,
      category: wasteItem.category,
      unit: wasteItem.unit,
      quantity: q,
      unitPrice: Number(wasteItem.unitPrice) || 0,
      reason: wasteReason,
      note: wasteNote.trim(),
      by: identity.name,
    };
    onRecordWaste?.(entry);
    onRecordAudit?.(
      "waste",
      `ثبت ضایعات «${wasteItem.name}»: ${q} ${wasteItem.unit} (${wasteReason})`
    );
    setWasteItem(null);
    setWasteQty("1");
    setWasteNote("");
  };

  const countedNumericMap = useMemo(() => {
    const out: Record<string, number> = {};
    Object.entries(stocktakeCounts).forEach(([k, v]) => {
      if (v !== "" && v !== undefined) {
        out[k] = Math.max(0, Number(toEnglishDigits(v)) || 0);
      }
    });
    return out;
  }, [stocktakeCounts]);

  const stocktakeDiffs = useMemo(
    () => computeStocktakeDiffs(inventory, countedNumericMap),
    [inventory, countedNumericMap]
  );

  const commitStocktake = async () => {
    const next = inventory.map((it) => {
      const k = String(it.id);
      if (countedNumericMap[k] === undefined) return it;
      return { ...it, quantity: countedNumericMap[k] };
    });
    await onSaveFull(
      next,
      `انبارگردانی (${Object.keys(countedNumericMap).length} قلم شمارش، ${stocktakeDiffs.length} مغایرت)`
    );
    onRecordAudit?.(
      "stocktake",
      `تأیید انبارگردانی ${LOCATIONS[activeLocation] || ""}: ${Object.keys(countedNumericMap).length} قلم شمارش شد (${stocktakeDiffs.length} مغایرت)`
    );
    setStocktakeOpen(false);
    setStocktakeReview(false);
    setStocktakeCounts({});
  };

  const toggleSuggestion = async (it: any) => {
    const exists = suggestions.find((x) => x.itemId === it.id);
    if (exists) await onSaveSuggestions(suggestions.filter((x) => x.itemId !== it.id));
    else
      await onSaveSuggestions([
        {
          itemId: it.id,
          name: it.name,
          unit: it.unit,
          requestedQuantity: Math.max(Number(it.minThreshold), 1),
          suggestedBy: identity.name,
          createdAt: nowLabel(),
        },
        ...suggestions,
      ]);
  };

  const removeItem = async (it: any) => {
    await onSaveFull(
      inventory.filter((x) => x.id !== it.id),
      `حذف «${it.name}»`
    );
    onRecordAudit?.("item_edit", `حذف قلم «${it.name}»`);
  };

  const kardexEvents = useMemo(() => {
    if (!kardexItem) return [];
    return computeItemKardex(kardexItem, orders, wasteLog, activeLocation);
  }, [kardexItem, orders, wasteLog, activeLocation]);

  const dots = (it: any) => {
    const ratio =
      Number(it.minThreshold) > 0
        ? Number(it.quantity) / (Number(it.minThreshold) * 2)
        : Number(it.quantity) > 0
        ? 1
        : 0;
    const filled = Math.max(0, Math.min(5, Math.round(ratio * 5)));
    return Array.from({ length: 5 }).map((_, i) => (
      <svg key={i} viewBox="0 0 8 12" width="7" height="11" className="shrink-0">
        <path
          d="M4 0C4 4 0 5.2 0 8a4 4 0 1 0 8 0c0-2.8-4-4-4-8z"
          className={i < filled ? "fill-[#3F7D4C]" : "fill-[#DCE6D3]"}
        />
      </svg>
    ));
  };

  return (
    <div className="space-y-3">
      {/* نوار یادداشت تحویل شیفت (Shift Handover Note) */}
      {features.showShiftNote && (shiftNote || shiftNoteOpen) && (
        <div className="bg-[#FFFBEB] border border-amber-200 rounded-2xl p-3 text-xs">
          {!shiftNoteOpen ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0 text-amber-900">
                <MessageSquare size={14} className="shrink-0 text-amber-600" />
                <span className="font-semibold">یادداشت تحویل شیفت:</span>
                <span className="truncate">{shiftNote?.text}</span>
                <span className="text-[10px] text-amber-700 shrink-0">
                  ({shiftNote?.by} · {shiftNote?.at})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShiftNoteOpen(true)}
                className="text-[11px] text-amber-800 underline shrink-0"
              >
                ویرایش
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="font-semibold text-amber-900 flex items-center justify-between">
                <span>یادداشت تحویل شیفت ({LOCATIONS[activeLocation] || ""})</span>
                <button
                  type="button"
                  onClick={() => setShiftNoteOpen(false)}
                  className="text-gray-400 hover:text-gray-700"
                >
                  ✕
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  value={shiftNoteDraft}
                  onChange={(e) => setShiftNoteDraft(e.target.value)}
                  placeholder="مثلاً: بار شیر فردا ساعت ۹ می‌رسد / بنماری انبه اول مصرف شود…"
                  className="flex-1 border border-amber-300 rounded-xl px-3 py-2 text-xs bg-white"
                />
                <button
                  type="button"
                  onClick={saveShiftNote}
                  className="bg-[#002D1E] text-white rounded-xl px-3.5 py-2 text-xs font-semibold"
                >
                  ثبت یادداشت
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* سربرگ مینیمال انبار (موبایل فوق‌خلوت + دسکتاپ کامل) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="font-bold text-sm sm:text-base text-[#002D1E] truncate">
            اقلام انبار <span className="tabular-nums">({inventory.length})</span>
            {lowCount ? (
              <span className="text-orange-700 text-[11px] font-semibold mr-1.5 tabular-nums">
                · {lowCount} کمبود
              </span>
            ) : null}
          </h2>
          <SectionHelpPopover
            title="راهنمای بخش انبار"
            size="sm"
            tips={[
              "با دکمه‌های + و - یا عدد مستقیم، موجودی هر کالا را تغییر دهید تا به‌صورت خودکار ذخیره شود.",
              "با آیکون ستاره کالاهای پرتکرار را به بالای لیست سنجاق کنید و با حالت «±۵» شمارش سریع را فعال کنید.",
              "در موبایل از منوی «ابزارها» به اسکن QR، انبارگردانی، دسته‌ها و یادداشت شیفت دسترسی دارید.",
            ]}
          />
        </div>

        {/* کنترل‌های مینیمال موبایل: دکمه ابزارها + قلم جدید */}
        <div className="flex sm:hidden items-center gap-1.5 shrink-0">
          {(features.showQrScanner || features.showStocktake || canManage || features.showShiftNote) && (
            <div ref={mobileToolsRef} className="relative">
              <button
                type="button"
                onClick={() => setMobileToolsOpen((v) => !v)}
                aria-label="ابزارهای انبار"
                aria-expanded={mobileToolsOpen}
                className={`h-9 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition ${
                  mobileToolsOpen
                    ? "bg-[#EAF6F3] text-[#002D1E] border-[#3F7D4C] ring-2 ring-[#3F7D4C]/25"
                    : "bg-white text-[#002D1E] border-[#DCE6D3]"
                }`}
              >
                <Sliders size={13} />
                <span>ابزارها</span>
              </button>

              {mobileToolsOpen && (
                <div
                  role="dialog"
                  aria-label="منوی ابزارهای انبار"
                  className="absolute left-0 top-11 z-50 w-52 bg-white border border-[#DCE6D3] rounded-2xl shadow-xl p-1.5 space-y-0.5 text-right"
                >
                  {features.showQrScanner && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileToolsOpen(false);
                        setQrModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-[#002D1E] hover:bg-[#F7FBF4]"
                    >
                      <QrCode size={14} className="text-[#3F7D4C] shrink-0" />
                      <span>اسکن QR و لیبل قفسه</span>
                    </button>
                  )}
                  {features.showStocktake && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileToolsOpen(false);
                        setStocktakeCounts({});
                        setStocktakeReview(false);
                        setStocktakeOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-[#002D1E] hover:bg-[#F7FBF4]"
                    >
                      <ClipboardCheck size={14} className="text-[#3F7D4C] shrink-0" />
                      <span>انبارگردانی پایان شیفت</span>
                    </button>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileToolsOpen(false);
                        setMetaModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-[#002D1E] hover:bg-[#F7FBF4]"
                    >
                      <Layers size={14} className="text-[#3F7D4C] shrink-0" />
                      <span>دسته‌ها و واحدها</span>
                    </button>
                  )}
                  {features.showShiftNote && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileToolsOpen(false);
                        setShiftNoteOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-[#002D1E] hover:bg-[#F7FBF4]"
                    >
                      <MessageSquare size={14} className="text-[#3F7D4C] shrink-0" />
                      <span>{shiftNote ? "ویرایش یادداشت شیفت" : "یادداشت تحویل شیفت"}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {canManage && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="h-9 px-3 rounded-xl bg-[#002D1E] text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Plus size={13} />
              <span>قلم جدید</span>
            </button>
          )}
        </div>

        {/* دکمه‌های کامل ابزارها در تبلت و دسکتاپ */}
        <div className="hidden sm:flex flex-wrap items-center gap-1.5">
          {features.showShiftNote && !shiftNote && !shiftNoteOpen && (
            <button
              type="button"
              onClick={() => setShiftNoteOpen(true)}
              className="bg-white border border-[#DCE6D3] text-[#445140] hover:bg-[#F7FBF4] rounded-xl px-2.5 py-2 text-xs flex items-center gap-1.5 font-medium whitespace-nowrap"
            >
              <MessageSquare size={13} className="text-[#3F7D4C]" /> یادداشت شیفت
            </button>
          )}
          {features.showQrScanner && (
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="bg-white border border-[#DCE6D3] text-[#002D1E] hover:bg-[#F7FBF4] rounded-xl px-2.5 py-2 text-xs flex items-center gap-1.5 font-medium whitespace-nowrap"
            >
              <QrCode size={13} className="text-[#3F7D4C]" /> اسکن QR
            </button>
          )}
          {features.showStocktake && (
            <button
              onClick={() => {
                setStocktakeCounts({});
                setStocktakeReview(false);
                setStocktakeOpen(true);
              }}
              className="bg-white border border-[#DCE6D3] text-[#002D1E] hover:bg-[#F7FBF4] rounded-xl px-2.5 py-2 text-xs flex items-center gap-1.5 font-medium whitespace-nowrap"
            >
              <ClipboardCheck size={13} className="text-[#3F7D4C]" /> انبارگردانی
            </button>
          )}
          {canManage && (
            <>
              <button
                onClick={() => setMetaModalOpen(true)}
                className="bg-white border border-[#DCE6D3] text-[#002D1E] hover:bg-[#F7FBF4] rounded-xl px-2.5 py-2 text-xs flex items-center gap-1.5 font-medium whitespace-nowrap"
              >
                <Layers size={13} /> دسته‌ها و واحدها
              </button>
              <button
                onClick={() => setOpen((v) => !v)}
                className="bg-[#002D1E] text-white rounded-xl px-3.5 py-2 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
              >
                <Plus size={13} /> قلم جدید
              </button>
            </>
          )}
        </div>
      </div>

      {open && canManage && (
        <div className="bg-white rounded-2xl border border-[#DCE6D3] p-4 space-y-2">
          <div className="font-semibold text-xs text-[#002D1E]">
            افزودن قلم به انبار {LOCATIONS[activeLocation] || ""}
          </div>
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="نام قلم"
            className="w-full border rounded-xl px-3 py-2.5 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="border rounded-xl px-3 py-2.5 text-sm bg-white"
            >
              {["", ...allCategories].map((c) => (
                <option key={c || "none"} value={c}>
                  {c || "دسته…"}
                </option>
              ))}
            </select>
            <select
              value={form.unit}
              onChange={(e) => setForm({ ...form, unit: e.target.value })}
              className="border rounded-xl px-3 py-2.5 text-sm bg-white"
            >
              {units.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
            <input
              value={form.quantity}
              onChange={(e) => setForm({ ...form, quantity: toEnglishDigits(e.target.value) })}
              inputMode="numeric"
              placeholder="موجودی"
              className="border rounded-xl px-3 py-2.5 text-sm tabular-nums"
            />
            <input
              value={form.minThreshold}
              onChange={(e) =>
                setForm({ ...form, minThreshold: toEnglishDigits(e.target.value) })
              }
              inputMode="numeric"
              placeholder={`حد بحرانی (${defaultMin(form.unit)})`}
              className="border rounded-xl px-3 py-2.5 text-sm tabular-nums"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <FormattedNumberInput
              value={form.unitPrice}
              onChangeValue={(raw) => setForm({ ...form, unitPrice: raw })}
              placeholder="قیمت واحد به تومان (اختیاری)"
              suffix="تومان"
              showHint={false}
              className="text-xs py-2"
            />
            <input
              value={form.barcode}
              onChange={(e) => setForm({ ...form, barcode: toEnglishDigits(e.target.value) })}
              placeholder="کد بارکد / قفسه (اختیاری — خودکار)"
              className="w-full border rounded-xl px-3 py-2 text-xs tabular-nums"
            />
          </div>
          <button
            onClick={submit}
            className="w-full bg-[#002D1E] text-white rounded-xl py-2.5 text-sm"
          >
            افزودن
          </button>
        </div>
      )}

      {/* باکس یکپارچه جستجو و فیلترهای مینیمال (موبایل و دسکتاپ) */}
      <div className="bg-white rounded-2xl border border-[#DCE6D3] p-2.5 sm:p-3 space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="flex-1 relative">
            <Search
              size={14}
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#6E7D66]"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                features.showVoiceSearch
                  ? "جستجوی کالا، کد قفسه یا صوتی…"
                  : "جستجوی نام کالا…"
              }
              className={`w-full border border-[#DCE6D3] rounded-xl pr-9 ${
                features.showVoiceSearch ? "pl-16" : "pl-3"
              } py-2 text-xs sm:text-sm bg-[#F7FBF4]`}
            />
            {features.showVoiceSearch && (
              <VoiceSearchButton
                onTranscript={(txt) => setSearch(txt)}
                onClear={() => setSearch("")}
                hasValue={Boolean(search)}
              />
            )}
          </div>

          {/* نوار فیلترهای سریع در یک ردیف تمیز و افقی */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setOnlyLow((v) => !v)}
              className={`shrink-0 h-8 rounded-xl px-2.5 text-[11px] font-medium border whitespace-nowrap inline-flex items-center gap-1 transition ${
                onlyLow
                  ? "bg-orange-600 text-white border-orange-600"
                  : "bg-[#F7FBF4] text-[#445140] border-[#DCE6D3]"
              }`}
            >
              <span>کمبود</span>
              {lowCount > 0 && <span className="tabular-nums opacity-90">({lowCount})</span>}
            </button>
            <button
              type="button"
              onClick={() => setOnlyExpiring((v) => !v)}
              title="اقلام حساس با انقضای کمتر از ۴۸ ساعت (FEFO)"
              className={`shrink-0 h-8 rounded-xl px-2.5 text-[11px] font-medium border whitespace-nowrap inline-flex items-center gap-1 transition ${
                onlyExpiring
                  ? "bg-red-600 text-white border-red-600 font-semibold"
                  : expiringCount > 0
                  ? "bg-red-50 text-red-700 border-red-200"
                  : "bg-[#F7FBF4] text-[#445140] border-[#DCE6D3]"
              }`}
            >
              <CalendarClock size={11} />
              <span>انقضا (FEFO)</span>
              {expiringCount > 0 && (
                <span className="tabular-nums opacity-90">({expiringCount})</span>
              )}
            </button>
            {features.showPinnedAndFastCount && (
              <>
                <button
                  type="button"
                  onClick={() => setOnlyPinned((v) => !v)}
                  className={`shrink-0 h-8 rounded-xl px-2.5 text-[11px] font-medium border whitespace-nowrap inline-flex items-center gap-1 transition ${
                    onlyPinned
                      ? "bg-amber-500 text-white border-amber-500 font-semibold"
                      : "bg-[#F7FBF4] text-[#445140] border-[#DCE6D3]"
                  }`}
                >
                  <Star size={11} className={onlyPinned ? "fill-white" : "text-amber-500"} />
                  <span>پرکاربرد{pinnedCount > 0 ? ` (${pinnedCount})` : ""}</span>
                </button>
                <button
                  type="button"
                  onClick={toggleFastCount}
                  title="افزودن دکمه‌های +۵ و -۵ برای شمارش سریع"
                  className={`shrink-0 h-8 rounded-xl px-2.5 text-[11px] font-medium border whitespace-nowrap inline-flex items-center gap-1 tabular-nums transition ${
                    fastCountMode
                      ? "bg-[#3F7D4C] text-white border-[#3F7D4C] font-semibold"
                      : "bg-[#F7FBF4] text-[#445140] border-[#DCE6D3]"
                  }`}
                >
                  <Zap size={11} />
                  <span>±۵</span>
                </button>
              </>
            )}

            <span className="w-px h-4 bg-[#DCE6D3] shrink-0 mx-0.5" aria-hidden="true" />

            {[
              ["all", "همه"],
              ["food", "خوراکی"],
              ["disposable", "یک‌بارمصرف"],
            ].map(([k, l]) => (
              <button
                key={k}
                type="button"
                onClick={() => setGroupFilter(k)}
                className={`shrink-0 h-8 rounded-xl px-2.5 text-[11px] font-medium border whitespace-nowrap transition ${
                  groupFilter === k
                    ? "bg-[#445140] text-white border-[#445140]"
                    : "bg-white text-[#445140] border-[#DCE6D3]"
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        {/* نوار دسته‌بندی‌ها (فشرده و اسکرول‌پذیر) */}
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
          {cats.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium border whitespace-nowrap transition ${
                category === c
                  ? "bg-[#002D1E] text-white border-[#002D1E]"
                  : "bg-[#F7FBF4] text-[#445140] border-[#DCE6D3]"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        {grouped.map((g) => (
          <div
            key={g.cat}
            className="bg-white rounded-2xl border border-[#DCE6D3] overflow-hidden"
          >
            <div className="px-3.5 py-2 bg-[#F7FBF4] border-b border-[#DCE6D3] text-xs font-semibold text-[#002D1E] flex items-center justify-between">
              <span>{g.cat}</span>
              <span className="text-[11px] text-gray-500 tabular-nums">{g.items.length} قلم</span>
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-2">
            {g.items.map((it) => {
              const low = Number(it.quantity) <= Number(it.minThreshold);
              const isPicked = !!suggestions.find((x) => x.itemId === it.id);
              const isPinned = pinnedSet.has(it.id);
              const isPending =
                pendingIds.has(String(it.id)) ||
                (draftedIds ? draftedIds.has(String(it.id)) : false);
              return (
                <div
                  key={it.id}
                  className={`px-3 py-2.5 border-b border-[#DCE6D3] xl:odd:border-l ${
                    isPinned ? "bg-amber-50/35" : ""
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-x-1.5">
                      {features.showPinnedAndFastCount && (
                        <button
                          type="button"
                          onClick={() => togglePin(it.id)}
                          title={
                            isPinned
                              ? "حذف از اقلام پرکاربرد روزانه"
                              : "افزودن به اقلام پرکاربرد روزانه (سنجاق به بالا)"
                          }
                          aria-label={`ستاره‌دار کردن ${it.name}`}
                          className="p-0.5 text-amber-500 hover:scale-110 transition"
                        >
                          <Star
                            size={14}
                            className={
                              isPinned ? "fill-amber-400 text-amber-500" : "text-gray-300"
                            }
                          />
                        </button>
                      )}
                      <span className="text-sm leading-6 break-words font-medium text-[#002D1E]">
                        {it.name}
                      </span>
                      {it.subcategory ? (
                        <span className="text-[10px] text-gray-400 leading-6">
                          ({it.subcategory})
                        </span>
                      ) : null}
                      {isPending ? (
                        <span className="text-[10px] text-orange-700 border border-orange-200 bg-orange-50 rounded px-1 leading-5">
                          ثبت‌نشده
                        </span>
                      ) : null}
                    </div>
                    {features.showQrScanner && (
                      <span className="font-mono text-[10px] text-gray-400 bg-gray-50 border border-gray-200 rounded px-1.5 py-0.5">
                        {itemSkuCode(it)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                    {dots(it)}
                    <span
                      className={`text-[11px] whitespace-nowrap ${
                        low ? "text-orange-700" : "text-gray-500"
                      }`}
                    >
                      {it.quantity} {it.unit} · حد بحرانی: {it.minThreshold}
                      {Number(it.unitPrice) > 0
                        ? ` · ارزش: ${(Number(it.quantity) * Number(it.unitPrice)).toLocaleString("fa-IR")} ت`
                        : ""}
                    </span>
                    {it.expiresAt &&
                      (() => {
                        const exp = classifyExpiryStatus(it.expiresAt);
                        const toneCls =
                          exp.status === "expired" || exp.status === "urgent_24h"
                            ? "bg-red-50 text-red-700 border-red-200 font-semibold"
                            : exp.status === "soon_48h"
                            ? "bg-amber-50 text-amber-800 border-amber-200 font-semibold"
                            : "bg-[#F7FBF4] text-[#445140] border-[#DCE6D3]";
                        return (
                          <span
                            title={`تاریخ انقضا: ${persianDateFromIso(it.expiresAt)}`}
                            className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md border ${toneCls}`}
                          >
                            <CalendarClock size={10} />
                            <span>{exp.label}</span>
                          </span>
                        );
                      })()}
                  </div>
                  <div className="flex items-center justify-between gap-1.5 mt-2">
                    <div className="flex items-center gap-1">
                      {features.showPinnedAndFastCount && fastCountMode && (
                        <button
                          type="button"
                          aria-label={`کاهش ۵ واحدی ${it.name}`}
                          onClick={() => {
                            triggerHaptic(18);
                            const c = QTY_TEXT.get(String(it.id));
                            const cur =
                              c !== undefined && c !== "" ? Number(c) : Number(it.quantity) || 0;
                            onQty(it.id, Math.max(0, cur - 5));
                          }}
                          className="px-2 py-2 rounded-lg bg-[#F7FBF4] border border-[#DCE6D3] text-[11px] tabular-nums font-bold text-[#002D1E]"
                        >
                          -۵
                        </button>
                      )}
                      <button
                        aria-label={`کاهش ${it.name}`}
                        onClick={() => {
                          triggerHaptic(10);
                          const c = QTY_TEXT.get(String(it.id));
                          const cur =
                            c !== undefined && c !== "" ? Number(c) : Number(it.quantity) || 0;
                          onQty(it.id, Math.max(0, cur - 1));
                        }}
                        className="p-2 rounded-lg bg-white border border-[#DCE6D3]"
                      >
                        <Minus size={13} />
                      </button>
                      <QtyInput
                        qtyKey={it.id}
                        value={it.quantity}
                        onCommit={(v) => onQty(it.id, v)}
                        className={`w-14 text-center border rounded-lg py-2 text-sm tabular-nums ${
                          low ? "border-orange-300 bg-orange-50" : "border-[#DCE6D3]"
                        }`}
                      />
                      <button
                        aria-label={`افزایش ${it.name}`}
                        onClick={() => {
                          triggerHaptic(10);
                          const c = QTY_TEXT.get(String(it.id));
                          const cur =
                            c !== undefined && c !== "" ? Number(c) : Number(it.quantity) || 0;
                          onQty(it.id, cur + 1);
                        }}
                        className="p-2 rounded-lg bg-white border border-[#DCE6D3]"
                      >
                        <Plus size={13} />
                      </button>
                      {features.showPinnedAndFastCount && fastCountMode && (
                        <button
                          type="button"
                          aria-label={`افزایش ۵ واحدی ${it.name}`}
                          onClick={() => {
                            triggerHaptic(18);
                            const c = QTY_TEXT.get(String(it.id));
                            const cur =
                              c !== undefined && c !== "" ? Number(c) : Number(it.quantity) || 0;
                            onQty(it.id, cur + 5);
                          }}
                          className="px-2 py-2 rounded-lg bg-[#F7FBF4] border border-[#DCE6D3] text-[11px] tabular-nums font-bold text-[#3F7D4C]"
                        >
                          +۵
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {features.showWasteAndKardex && (
                        <>
                          <button
                            type="button"
                            onClick={() => setKardexItem(it)}
                            title="کارتکس و تاریخچه گردش کالا"
                            aria-label={`کارتکس ${it.name}`}
                            className="p-2 rounded-lg border border-[#DCE6D3] bg-white text-[#445140]"
                          >
                            <History size={13} />
                          </button>
                          <button
                            onClick={() => {
                              setWasteItem(it);
                              setWasteQty("1");
                              setWasteReason(WASTE_REASONS[0]);
                              setWasteNote("");
                            }}
                            title="ثبت ضایعات / خرابی"
                            aria-label={`ثبت ضایعات ${it.name}`}
                            className="px-2 py-1.5 rounded-lg border border-orange-200 bg-orange-50/70 text-orange-800 text-[10px] font-medium"
                          >
                            ضایعات
                          </button>
                        </>
                      )}
                      {canManage ? (
                        <>
                          <button
                            onClick={() => toggleSuggestion(it)}
                            title="پیشنهاد سفارش"
                            aria-label={`پیشنهاد سفارش ${it.name}`}
                            className={`p-2 rounded-lg border ${
                              isPicked
                                ? "bg-orange-600 text-white border-orange-600"
                                : "bg-white border-[#DCE6D3] text-[#445140]"
                            }`}
                          >
                            <ShoppingCart size={13} />
                          </button>
                          <button
                            onClick={() => setEditing({ ...it })}
                            aria-label={`ویرایش ${it.name}`}
                            className="p-2 rounded-lg bg-white border border-[#DCE6D3]"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            onClick={() => removeItem(it)}
                            aria-label={`حذف ${it.name}`}
                            className="p-2 rounded-lg bg-white border border-red-200 text-red-600"
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
            </div>
          </div>
        ))}
        {!grouped.length && (
          <div className="text-center text-sm text-gray-500 py-10">قلمی برای نمایش نیست.</div>
        )}
      </div>

      {/* مودال اسکنر QR/بارکد و چاپ برچسب قفسه‌ها */}
      {qrModalOpen && (
        <QrScannerAndLabelsModal
          inventory={inventory}
          categories={allCategories}
          activeLocation={activeLocation}
          onClose={() => setQrModalOpen(false)}
          onSelectForSearch={(q) => setSearch(q)}
          onQty={onQty}
          onOpenWaste={(item) => {
            setWasteItem(item);
            setWasteQty("1");
            setWasteReason(WASTE_REASONS[0]);
            setWasteNote("");
          }}
        />
      )}

      {/* مودال کارتکس و تاریخچهٔ گردش کالا (Item Kardex) */}
      {kardexItem && (
        <Modal
          title={`کارتکس گردش کالا — «${kardexItem.name}» (${LOCATIONS[activeLocation] || ""})`}
          onClose={() => setKardexItem(null)}
          wide
        >
          <div className="space-y-3">
            <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-mono text-[11px] bg-[#002D1E] text-white px-2 py-0.5 rounded ml-2">
                  {itemSkuCode(kardexItem)}
                </span>
                <span>
                  دسته: <b>{kardexItem.category}</b> · موجودی فعلی:{" "}
                  <b className="tabular-nums">
                    {kardexItem.quantity} {kardexItem.unit}
                  </b>
                </span>
              </div>
              <span className="text-gray-500">
                حد بحرانی: {kardexItem.minThreshold} {kardexItem.unit}
              </span>
            </div>

            {kardexEvents.length === 0 ? (
              <div className="text-center text-xs text-gray-500 py-8 border border-dashed border-[#DCE6D3] rounded-xl">
                هنوز تراکنش ورود، خروج یا ضایعاتی برای این کالا در این شعبه ثبت نشده است.
              </div>
            ) : (
              <div className="max-h-72 overflow-auto divide-y border border-[#DCE6D3] rounded-xl">
                {kardexEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[#002D1E] flex items-center gap-1.5">
                        <span
                          className={`inline-block w-2 h-2 rounded-full ${
                            ev.type === "in"
                              ? "bg-green-600"
                              : ev.type === "out"
                              ? "bg-blue-600"
                              : "bg-red-600"
                          }`}
                        />
                        <span>{ev.typeLabel}</span>
                        <span className="text-[10px] tabular-nums text-gray-500">
                          ({ev.reference})
                        </span>
                      </div>
                      <div className="text-[10px] text-gray-500 mt-0.5">
                        توسط: {ev.by} · تاریخ: {ev.at}
                        {ev.note ? ` · توضیح: ${ev.note}` : ""}
                      </div>
                    </div>
                    <span
                      className={`tabular-nums font-bold px-2 py-1 rounded-lg text-xs shrink-0 ${
                        ev.type === "in"
                          ? "bg-green-50 text-green-700 border border-green-200"
                          : "bg-red-50 text-red-700 border border-red-200"
                      }`}
                    >
                      {ev.type === "in" ? `+${ev.quantity}` : `-${ev.quantity}`} {ev.unit}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* مودال ثبت ضایعات کالا */}
      {wasteItem && (
        <Modal
          title={`ثبت ضایعات — «${wasteItem.name}»`}
          onClose={() => setWasteItem(null)}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs text-gray-600 bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl px-3 py-2">
              <span>
                موجودی فعلی: <b>{wasteItem.quantity} {wasteItem.unit}</b>
              </span>
              <SectionHelpPopover
                title="ثبت ضایعات"
                size="sm"
                tips={[
                  "با ثبت ضایعات، مقدار واردشده به‌صورت خودکار از موجودی فعلی کسر و در دفتر گزارش ضایعات ثبت می‌شود.",
                ]}
              />
            </div>
            <div>
              <label className="text-xs text-[#445140]">مقدار ضایعات ({wasteItem.unit})</label>
              <input
                value={wasteQty}
                onChange={(e) => setWasteQty(toEnglishDigits(e.target.value))}
                inputMode="numeric"
                className="mt-1 w-full border rounded-xl px-3 py-2.5 text-sm tabular-nums text-center"
              />
            </div>
            <div>
              <label className="text-xs text-[#445140]">علت ضایعات</label>
              <select
                value={wasteReason}
                onChange={(e) => setWasteReason(e.target.value)}
                className="mt-1 w-full border rounded-xl px-3 py-2.5 text-sm bg-white"
              >
                {WASTE_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-[#445140]">توضیح کوتاه (اختیاری)</label>
              <input
                value={wasteNote}
                onChange={(e) => setWasteNote(e.target.value)}
                placeholder="مثلاً: بسته در بارگیری پاره شده بود…"
                className="mt-1 w-full border rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <button
              onClick={submitWaste}
              className="w-full bg-orange-700 text-white rounded-xl py-2.5 text-sm font-semibold"
            >
              ثبت ضایعات و کسر از موجودی
            </button>
          </div>
        </Modal>
      )}

      {/* مودال انبارگردانی سریع و کور (Blind Stocktake) */}
      {stocktakeOpen && (
        <Modal
          title={`انبارگردانی پایان شیفت — ${LOCATIONS[activeLocation] || ""}`}
          onClose={() => setStocktakeOpen(false)}
          wide
        >
          <div className="space-y-3">
            {!stocktakeReview ? (
              <>
                <div className="flex items-center justify-between gap-2 text-xs text-[#002D1E] bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl px-3 py-2">
                  <span className="font-semibold">حالت شمارش واقعی (کور)</span>
                  <SectionHelpPopover
                    title="راهنمای انبارگردانی"
                    size="sm"
                    tips={[
                      "در حالت شمارش کور، موجودی سیستم پنهان است تا شمارش واقعی قفسه بدون خطا ثبت شود.",
                      "فقط کالاهایی که برایشان عدد وارد کنید در مرحلهٔ بررسی مغایرت لحاظ می‌شوند.",
                    ]}
                  />
                </div>
                <div className="max-h-80 overflow-auto divide-y border border-[#DCE6D3] rounded-xl">
                  {filtered.map((it) => (
                    <div
                      key={it.id}
                      className="p-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[#002D1E]">{it.name}</div>
                        <div className="text-[10px] text-gray-500">
                          {it.category} · واحد: {it.unit} · کد: {itemSkuCode(it)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          value={stocktakeCounts[String(it.id)] ?? ""}
                          onChange={(e) =>
                            setStocktakeCounts((prev) => ({
                              ...prev,
                              [String(it.id)]: toEnglishDigits(e.target.value).replace(
                                /[^\d.]/g,
                                ""
                              ),
                            }))
                          }
                          inputMode="numeric"
                          placeholder="شمارش…"
                          className="w-20 border rounded-lg px-2 py-1.5 text-center tabular-nums text-xs"
                        />
                        <span className="text-[11px] text-gray-500 w-10">{it.unit}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-gray-500">
                    اقلام شمارش‌شده: {Object.keys(countedNumericMap).length} قلم
                  </span>
                  <button
                    disabled={Object.keys(countedNumericMap).length === 0}
                    onClick={() => setStocktakeReview(true)}
                    className="bg-[#002D1E] disabled:opacity-40 text-white rounded-xl px-4 py-2.5 text-xs font-semibold"
                  >
                    بررسی مغایرت‌ها و ثبت نهایی
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="text-xs font-semibold text-[#002D1E]">
                  نتیجهٔ مقایسهٔ شمارش واقعی با موجودی سیستم ({stocktakeDiffs.length} قلم مغایرت از{" "}
                  {Object.keys(countedNumericMap).length} قلم شمارش‌شده)
                </div>
                {stocktakeDiffs.length === 0 ? (
                  <div className="bg-green-50 border border-green-200 text-green-800 rounded-xl p-3 text-xs">
                    عالی! تمام اقلام شمارش‌شده دقیقاً با موجودی سیستم مطابقت دارند.
                  </div>
                ) : (
                  <div className="max-h-72 overflow-auto divide-y border border-[#DCE6D3] rounded-xl">
                    {stocktakeDiffs.map((d) => (
                      <div
                        key={d.id}
                        className="p-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-[#002D1E]">{d.name}</div>
                          <div className="text-[11px] text-gray-500">
                            سیستم: {d.systemQty} {d.unit} ← شمارش واقعی: <b>{d.countedQty} {d.unit}</b>
                          </div>
                        </div>
                        <span
                          className={`tabular-nums px-2 py-1 rounded-lg text-xs font-bold ${
                            d.diff < 0
                              ? "bg-red-50 text-red-700 border border-red-200"
                              : "bg-green-50 text-green-700 border border-green-200"
                          }`}
                        >
                          {d.diff > 0 ? `+${d.diff}` : d.diff} {d.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex gap-2">
                  <button
                    onClick={() => setStocktakeReview(false)}
                    className="flex-1 border border-[#DCE6D3] rounded-xl py-2.5 text-xs"
                  >
                    بازگشت به شمارش
                  </button>
                  <button
                    onClick={commitStocktake}
                    className="flex-1 bg-[#3F7D4C] text-white rounded-xl py-2.5 text-xs font-semibold"
                  >
                    تأیید و اصلاح موجودی انبار
                  </button>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}

      {editing && (
        <Modal title={`ویرایش «${editing.name}»`} onClose={() => setEditing(null)}>
          <div className="space-y-2">
            <input
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              className="w-full border rounded-xl px-3 py-2.5 text-sm"
            />
            <select
              value={editing.category}
              onChange={(e) => setEditing({ ...editing, category: e.target.value })}
              className="w-full border rounded-xl px-3 py-2.5 text-sm bg-white"
            >
              {allCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={editing.unit}
                onChange={(e) => setEditing({ ...editing, unit: e.target.value })}
                className="border rounded-xl px-2 py-2.5 text-sm bg-white"
              >
                {units.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
              <input
                value={editing.quantity}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    quantity: Number(toEnglishDigits(e.target.value)) || 0,
                  })
                }
                inputMode="numeric"
                className="border rounded-xl px-2 py-2.5 text-sm text-center tabular-nums"
              />
              <input
                value={editing.minThreshold}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    minThreshold: Number(toEnglishDigits(e.target.value)) || 0,
                  })
                }
                inputMode="numeric"
                className="border rounded-xl px-2 py-2.5 text-sm text-center tabular-nums"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-gray-500">قیمت واحد به تومان (اختیاری)</label>
                <div className="mt-1">
                  <FormattedNumberInput
                    value={editing.unitPrice || ""}
                    onChangeValue={(raw) =>
                      setEditing({
                        ...editing,
                        unitPrice: Number(raw) || 0,
                      })
                    }
                    placeholder="مثلاً 180,000"
                    suffix="تومان"
                    showHint={false}
                    className="text-xs py-2"
                  />
                </div>
              </div>
              <div>
                <label className="text-[11px] text-gray-500">کد قفسه / بارکد (اختیاری)</label>
                <input
                  value={editing.barcode || ""}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      barcode: toEnglishDigits(e.target.value).trim(),
                    })
                  }
                  placeholder={itemSkuCode(editing)}
                  className="mt-1 w-full border rounded-xl px-3 py-2 text-xs tabular-nums"
                />
              </div>
            </div>
            <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-semibold text-[#002D1E] flex items-center gap-1">
                  <CalendarClock size={12} className="text-[#3F7D4C]" />
                  <span>تاریخ انقضا (FEFO — برای اقلام حساس)</span>
                </label>
                {editing.expiresAt && (
                  <span className="text-[10px] text-[#3F7D4C] font-medium tabular-nums">
                    {persianDateFromIso(editing.expiresAt)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="date"
                  value={editing.expiresAt || ""}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      expiresAt: e.target.value || undefined,
                    })
                  }
                  className="flex-1 min-w-[140px] border border-[#DCE6D3] rounded-lg px-2.5 py-1.5 text-xs bg-white tabular-nums"
                />
                {[
                  [2, "+۲ روز"],
                  [5, "+۵ روز"],
                  [14, "+۱۴ روز"],
                ].map(([days, lbl]) => (
                  <button
                    key={String(days)}
                    type="button"
                    onClick={() =>
                      setEditing({
                        ...editing,
                        expiresAt: isoDaysFromNow(Number(days)),
                      })
                    }
                    className="px-2 py-1.5 rounded-lg bg-white border border-[#DCE6D3] text-[10px] font-medium text-[#002D1E] hover:bg-[#EAF6F3]"
                  >
                    {lbl}
                  </button>
                ))}
                {editing.expiresAt && (
                  <button
                    type="button"
                    onClick={() => setEditing({ ...editing, expiresAt: undefined })}
                    className="px-2 py-1.5 rounded-lg bg-white border border-red-200 text-[10px] text-red-600"
                  >
                    پاک
                  </button>
                )}
              </div>
              {isPerishableCategory(editing.category) && !editing.expiresAt && (
                <div className="text-[10px] text-[#6E7D66]">
                  این دسته جزو اقلام حساس است؛ ثبت تاریخ انقضا هشدار ۲۴ تا ۴۸ ساعته را فعال می‌کند.
                </div>
              )}
            </div>
            <button
              onClick={saveEdit}
              className="w-full bg-[#002D1E] text-white rounded-xl py-2.5 text-sm"
            >
              ذخیره
            </button>
          </div>
        </Modal>
      )}
      {metaModalOpen && (
        <CatalogMetaModal
          categories={categories}
          units={units}
          onSaveMeta={onSaveCatalogMeta}
          onRenameCategoryInInventory={(oldName, newName) => {
            const updated = inventory.map((it) =>
              it.category === oldName ? { ...it, category: newName } : it
            );
            onSaveFull(updated, `تغییر نام دسته «${oldName}» به «${newName}»`);
          }}
          onRenameUnitInInventory={(oldUnit, newUnit) => {
            const updated = inventory.map((it) =>
              it.unit === oldUnit ? { ...it, unit: newUnit } : it
            );
            onSaveFull(updated, `تغییر واحد «${oldUnit}» به «${newUnit}»`);
          }}
          onClose={() => setMetaModalOpen(false)}
        />
      )}
    </div>
  );
}

/* ------------------------------ سفارش‌ها ------------------------------ */
function Orders({
  orders,
  inventory,
  categories,
  identity,
  activeLocation,
  brandName,
  logoUrl = LOGO_URL,
  features = DEFAULT_BRAND_FEATURES,
  suggestions,
  onSaveSuggestions,
  onCreate,
  onAction,
  onAskSms,
  mode,
  setMode,
}: {
  orders: any[];
  inventory: any[];
  categories: string[];
  identity: any;
  activeLocation: string;
  brandName: string;
  logoUrl?: string;
  features?: BrandFeatures;
  suggestions: any[];
  onSaveSuggestions: (next: any[]) => Promise<void>;
  onCreate: (lines: any[]) => void;
  onAction: (id: string, action: string, extra?: { items?: any[]; note?: string }) => void;
  onAskSms: (order: any, kind: string) => void;
  mode: string;
  setMode: (m: string) => void;
}) {
  const isBranch = identity.location.startsWith("branch");
  const isManager = identity.role === "branch_manager";
  const isCEO = identity.role === "ceo";
  const canCentralAct = identity.location === "central" || isCEO;
  const canBranchAct = isBranch || isCEO;

  const [selected, setSelected] = useState<Record<string, number>>({});
  const [oSearch, setOSearch] = useState("");
  const [oCategory, setOCategory] = useState("همه");
  const [oOnlyLow, setOOnlyLow] = useState(false);
  const [oOnlyPinned, setOOnlyPinned] = useState(false);
  const [flash, setFlash] = useState("");
  const [checklistOrder, setChecklistOrder] = useState<string | null>(null);
  const [checkedItems, setCheckedItems] = useState<Record<string, Record<string, boolean>>>({});
  const [shippedDraft, setShippedDraft] = useState<Record<string, number>>({});
  const [shipNote, setShipNote] = useState("");
  const [receiveModalOrder, setReceiveModalOrder] = useState<any>(null);
  const [receivedDraft, setReceivedDraft] = useState<Record<string, number>>({});
  const [receiveNote, setReceiveNote] = useState("");
  const [printOrder, setPrintOrder] = useState<any>(null);
  const [openHistory, setOpenHistory] = useState<string | null>(null);
  const [templates, setTemplates] = useState<Array<{ id: string; name: string; items: Record<string, number> }>>(() => {
    try {
      const raw = localStorage.getItem(KEY_ORDER_TEMPLATES(activeLocation));
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [tplName, setTplName] = useState("");
  const [showTplForm, setShowTplForm] = useState(false);

  const pinnedSet = useMemo(() => {
    try {
      const raw = localStorage.getItem(KEY_PINNED_ITEMS(activeLocation));
      return new Set<string>(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set<string>();
    }
  }, [activeLocation]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY_ORDER_TEMPLATES(activeLocation));
      setTemplates(raw ? JSON.parse(raw) : []);
    } catch {
      setTemplates([]);
    }
  }, [activeLocation]);

  const saveCurrentAsTemplate = () => {
    if (!tplName.trim() || !selectedCount) return;
    const cleanItems: Record<string, number> = {};
    Object.entries(selected).forEach(([k, v]) => {
      if (Number(v) > 0) cleanItems[k] = Number(v);
    });
    const next = [
      { id: uid(), name: tplName.trim(), items: cleanItems },
      ...templates,
    ].slice(0, 15);
    setTemplates(next);
    try {
      localStorage.setItem(KEY_ORDER_TEMPLATES(activeLocation), JSON.stringify(next));
    } catch {
      // ignore
    }
    setTplName("");
    setShowTplForm(false);
    setFlash(`قالب سفارش «${next[0].name}» ذخیره شد.`);
  };

  const deleteTemplate = (id: string) => {
    const next = templates.filter((t) => t.id !== id);
    setTemplates(next);
    try {
      localStorage.setItem(KEY_ORDER_TEMPLATES(activeLocation), JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const clonePastOrder = (o: any) => {
    triggerHaptic(18);
    const next: Record<string, number> = {};
    (o.items || []).forEach((l: any) => {
      const match =
        inventory.find((x) => x.id === l.itemId) ||
        inventory.find((x) => x.name === l.name);
      if (match) {
        next[match.id] = Number(l.quantity) || 1;
      }
    });
    setSelected(next);
    setMode("new");
    setFlash(
      `اقلام سفارش #${orderCode(o.id)} (${Object.keys(next).length} قلم) در فرم سفارش جدید بارگذاری شد.`
    );
  };

  const pendingStatus = syncStore.pendingStatusMap();
  const suggested = Array.from(suggestions || []);
  const selectedCount = Object.values(selected).filter((v) => Number(v) > 0).length;
  const oCats = ["همه", ...categories, "سایر"].filter((v, i, a) => a.indexOf(v) === i);
  const orderFiltered = inventory.filter(
    (it) =>
      (oCategory === "همه" || it.category === oCategory) &&
      (!oOnlyLow || Number(it.quantity) <= Number(it.minThreshold)) &&
      (!oOnlyPinned || pinnedSet.has(it.id)) &&
      (!oSearch || it.name.includes(oSearch) || itemSkuCode(it).includes(toEnglishDigits(oSearch).toUpperCase()))
  );
  const orderSorted = [...orderFiltered].sort((a, b) => {
    const pa = pinnedSet.has(a.id) ? 1 : 0;
    const pb = pinnedSet.has(b.id) ? 1 : 0;
    if (pa !== pb) return pb - pa;
    const la = Number(a.quantity) <= Number(a.minThreshold),
      lb = Number(b.quantity) <= Number(b.minThreshold);
    if (la !== lb) return la ? -1 : 1;
    return 0;
  });

  const [autoOrderMode, setAutoOrderMode] = useState<DayDemandMode>("auto");
  const autoOrderPlan = useMemo(
    () => computeAutoOrderPlan(inventory, orders, activeLocation, autoOrderMode),
    [inventory, orders, activeLocation, autoOrderMode]
  );
  const smartRecommendations = autoOrderPlan.recommendations;

  const applySmartRecommendations = () => {
    const next: Record<string, number> = { ...selected };
    smartRecommendations.forEach((rec) => {
      next[rec.itemId] = rec.recommendedQty;
    });
    setSelected(next);
    setFlash(
      `${smartRecommendations.length} قلم بر اساس الگوی مصرف ۱۴ روزه (${
        autoOrderPlan.effectiveMode === "weekend" ? "آخر هفته" : "روز عادی"
      }) انتخاب شد.`
    );
  };

  const centralStockFor = (name: string) => {
    const m = inventory.find((x) => x.name === name);
    return m ? Number(m.quantity) : null;
  };
  const useSuggestions = () => {
    const next: Record<string, number> = {};
    suggested.forEach((x) => {
      next[x.itemId] = x.requestedQuantity;
    });
    setSelected(next);
  };
  const create = () => {
    const l = Object.entries(selected)
      .filter(([, v]) => Number(v) > 0)
      .map(([id, q]) => {
        const it = inventory.find((x) => x.id === id);
        return {
          itemId: id,
          name: it?.name || id,
          unit: it?.unit || "",
          quantity: Number(q),
        };
      });
    if (!l.length) return;
    onCreate(l);
    setSelected({});
    setMode("list");
    setFlash("سفارش ثبت شد و در صف ارسال به سرور قرار گرفت.");
  };
  const submitSuggestion = async () => {
    const l = Object.entries(selected)
      .filter(([, v]) => Number(v) > 0)
      .map(([id, q]) => {
        const it = inventory.find((x) => x.id === id);
        return {
          itemId: id,
          name: it?.name || id,
          unit: it?.unit || "",
          requestedQuantity: Number(q),
          suggestedBy: identity.name,
          createdAt: nowLabel(),
        };
      });
    if (!l.length) return;
    await onSaveSuggestions([
      ...suggested.filter((s) => !l.some((x) => x.itemId === s.itemId)),
      ...l,
    ]);
    setSelected({});
    setFlash("درخواست شما برای سرپرست شعبه ثبت شد.");
  };
  const isStale = (o: any) =>
    o.status === "در انتظار بررسی" &&
    o.createdAtMs &&
    (Date.now() - o.createdAtMs) / 3600000 > 3;

  const pendingForFulfillment = orders.filter(
    (o) => o.status === "در انتظار بررسی" || o.status === "در حال بارگیری"
  );
  const aggregate: Record<string, { name: string; unit: string; total: number; orders: number }> =
    {};
  pendingForFulfillment.forEach((o) =>
    o.items.forEach((l: any) => {
      const k = l.name + "|" + l.unit;
      aggregate[k] = aggregate[k] || { name: l.name, unit: l.unit, total: 0, orders: 0 };
      aggregate[k].total += Number(l.quantity);
      aggregate[k].orders += 1;
    })
  );
  const aggregateList = Object.values(aggregate).sort((a, b) => b.total - a.total);

  const startChecklist = async (o: any) => {
    if (o.status === "در انتظار بررسی") onAction(o.id, "load");
    setCheckedItems((prev) => ({ ...prev, [o.id]: prev[o.id] || {} }));
    const initShip: Record<string, number> = {};
    (o.items || []).forEach((l: any) => {
      initShip[l.itemId] = l.shippedQty !== undefined ? Number(l.shippedQty) : Number(l.quantity);
    });
    setShippedDraft(initShip);
    setShipNote(o.shipNote || "");
    setChecklistOrder(o.id);
  };

  const openReceiveModal = (o: any) => {
    const initRec: Record<string, number> = {};
    (o.items || []).forEach((l: any) => {
      const expected = l.shippedQty !== undefined ? Number(l.shippedQty) : Number(l.quantity);
      initRec[l.itemId] = l.receivedQty !== undefined ? Number(l.receivedQty) : expected;
    });
    setReceivedDraft(initRec);
    setReceiveNote(o.receiveNote || "");
    setReceiveModalOrder(o);
  };

  const checklistOrderObj = orders.find((o) => o.id === checklistOrder);
  const checkedCount = checklistOrderObj
    ? Object.values(checkedItems[checklistOrderObj.id] || {}).filter(Boolean).length
    : 0;
  const allChecked = checklistOrderObj
    ? checkedCount === checklistOrderObj.items.length
    : false;

  return (
    <div className="space-y-3">
      {(isBranch || isCEO) && (
        <div className="flex gap-2">
          <button
            onClick={() => setMode("new")}
            className={`relative flex-1 rounded-xl py-2.5 text-xs border ${
              mode === "new"
                ? "bg-[#002D1E] text-white border-[#002D1E]"
                : "bg-white border-[#DCE6D3]"
            }`}
          >
            ثبت درخواست
            {(isManager || isCEO) && suggested.length > 0 && (
              <span className="absolute -top-1.5 -left-1.5 inline-flex w-4 h-4 items-center justify-center rounded-full bg-orange-600 text-white text-[9px]">
                {suggested.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setMode("list")}
            className={`flex-1 rounded-xl py-2.5 text-xs border ${
              mode === "list"
                ? "bg-[#002D1E] text-white border-[#002D1E]"
                : "bg-white border-[#DCE6D3]"
            }`}
          >
            پیگیری سفارش‌ها
          </button>
        </div>
      )}
      {flash && (
        <div className="text-xs bg-[#EAF6F3] border border-[#DCE6D3] text-[#002D1E] rounded-lg p-2">
          {flash}
        </div>
      )}

      {mode === "new" && (isBranch || isCEO) ? (
        <div className="space-y-2 pb-20">
          {/* پیشنهاد خودکار مقدار سفارش (Auto-Order ۱۴ روزه + آخر هفته) */}
          {features.showSmartOrderTools && (
            <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-2xl p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Sparkles size={14} className="text-[#3F7D4C]" />
                  <span className="font-semibold text-xs text-[#002D1E]">
                    پیشنهاد خودکار مقدار سفارش ({smartRecommendations.length} قلم)
                  </span>
                  <SectionHelpPopover
                    title="محاسبه خودکار سفارش (Auto-Order)"
                    size="sm"
                    tips={[
                      "میانگین مصرف ۲ هفته اخیر این شعبه با تفکیک روزهای عادی و آخر هفته (پنجشنبه و جمعه) محاسبه می‌شود.",
                      "حالت «خودکار» بر اساس روز هفته فعلی، ضریب شلوغی آخر هفته را اعمال می‌کند و پیش از ثبت می‌توانید تمام اعداد را ویرایش کنید.",
                    ]}
                  />
                </div>
                <button
                  type="button"
                  disabled={smartRecommendations.length === 0}
                  onClick={applySmartRecommendations}
                  className="bg-[#3F7D4C] hover:bg-[#2F6A3C] disabled:opacity-50 text-white rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap transition"
                >
                  {smartRecommendations.length > 0 ? "پر کردن هوشمند فرم" : "موجودی کافی است"}
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DCE6D3]">
                <div className="inline-flex items-center gap-1 bg-white border border-[#DCE6D3] rounded-xl p-0.5">
                  {(
                    [
                      ["auto", "خودکار"],
                      ["weekday", "روز عادی"],
                      ["weekend", "آخر هفته (پنجشنبه/جمعه)"],
                    ] as Array<[DayDemandMode, string]>
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setAutoOrderMode(m)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition ${
                        autoOrderMode === m
                          ? "bg-[#002D1E] text-white"
                          : "text-[#445140] hover:bg-[#F7FBF4]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="text-[11px] text-[#445140] tabular-nums">
                  الگوی فعال:{" "}
                  <span className="font-semibold text-[#002D1E]">
                    {autoOrderPlan.effectiveMode === "weekend"
                      ? `پیک آخر هفته (ضریب ×${autoOrderPlan.weekendMultiplier.toFixed(2)})`
                      : "روز عادی"}
                  </span>{" "}
                  · میانگین {autoOrderPlan.analyzedOrdersCount} سفارش ۱۴ روز اخیر
                </div>
              </div>
            </div>
          )}

          {/* قالب‌های سفارش آماده */}
          {features.showSmartOrderTools && (
            <div className="bg-white border border-[#DCE6D3] rounded-2xl p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#002D1E] flex items-center gap-1.5">
                  <Bookmark size={13} className="text-[#3F7D4C]" />
                  <span>قالب‌های آماده ({templates.length})</span>
                  <SectionHelpPopover
                    title="قالب‌های سفارش آماده"
                    size="sm"
                    tips={[
                      "اقلام پرتکرار را در فرم انتخاب کنید و به‌عنوان قالب ذخیره کنید تا در دفعات بعد با یک لمس پر شود.",
                      "همچنین در تب پیگیری سفارش‌ها می‌توانید با دکمهٔ «تکرار سفارش» سفارش‌های قبلی را بازخوانی کنید.",
                    ]}
                  />
                </div>
                {selectedCount > 0 && !showTplForm && (
                  <button
                    type="button"
                    onClick={() => setShowTplForm(true)}
                    className="text-[11px] text-[#3F7D4C] bg-[#F7FBF4] border border-[#DCE6D3] rounded-lg px-2.5 py-1 font-medium"
                  >
                    + ذخیره به‌عنوان قالب ({selectedCount} قلم)
                  </button>
                )}
              </div>
              {showTplForm && (
                <div className="flex gap-2">
                  <input
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="نام قالب (مثلاً: سفارش ثابت آخر هفته)…"
                    className="flex-1 border rounded-xl px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={saveCurrentAsTemplate}
                    className="bg-[#002D1E] text-white rounded-xl px-3 py-1.5 text-xs font-semibold"
                  >
                    ذخیره
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowTplForm(false)}
                    className="border rounded-xl px-2.5 py-1.5 text-xs"
                  >
                    انصراف
                  </button>
                </div>
              )}
              {templates.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {templates.map((t) => (
                    <div
                      key={t.id}
                      className="inline-flex items-center gap-1 bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl px-2.5 py-1 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelected({ ...t.items });
                          setFlash(
                            `قالب «${t.name}» (${Object.keys(t.items).length} قلم) بارگذاری شد.`
                          );
                        }}
                        className="font-medium text-[#002D1E] hover:underline"
                      >
                        {t.name} ({Object.keys(t.items).length} قلم)
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteTemplate(t.id)}
                        className="text-gray-400 hover:text-red-600 pr-1"
                        title="حذف قالب"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-gray-400">هنوز قالبی ذخیره نشده است.</div>
              )}
            </div>
          )}

          {(isManager || isCEO) && suggested.length > 0 && (
            <div className="bg-orange-50 border border-orange-200 rounded-2xl p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <div className="font-semibold text-sm text-orange-800">
                    درخواست کارکنان ({suggested.length})
                  </div>
                  <SectionHelpPopover
                    title="درخواست‌های کارکنان"
                    size="sm"
                    tips={[
                      "با زدن «انتقال به فرم» مقادیر پیشنهادی کارکنان به فرم سفارش منتقل می‌شوند تا پس از بررسی و اصلاح نهایی ثبت کنید.",
                    ]}
                  />
                </div>
                <button
                  onClick={useSuggestions}
                  className="text-xs bg-orange-700 text-white rounded-lg px-3 py-2 whitespace-nowrap"
                >
                  انتقال به فرم
                </button>
              </div>
              <div className="mt-3 space-y-1">
                {suggested.map((x) => (
                  <div key={x.itemId} className="flex justify-between text-xs">
                    <span>
                      {x.name} <span className="text-orange-600">— {x.suggestedBy}</span>
                    </span>
                    <span>
                      {x.requestedQuantity} {x.unit}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setOOnlyLow((v) => !v)}
              className={`rounded-xl px-2.5 py-2.5 text-xs border whitespace-nowrap ${
                oOnlyLow
                  ? "bg-orange-600 text-white border-orange-600"
                  : "bg-white text-[#445140] border-[#DCE6D3]"
              }`}
            >
              فقط کمبود
            </button>
            {features.showPinnedAndFastCount && (
              <button
                type="button"
                onClick={() => setOOnlyPinned((v) => !v)}
                className={`rounded-xl px-2.5 py-2.5 text-xs border whitespace-nowrap flex items-center gap-1 ${
                  oOnlyPinned
                    ? "bg-amber-500 text-white border-amber-500 font-semibold"
                    : "bg-white text-[#445140] border-[#DCE6D3]"
                }`}
              >
                <Star size={12} className={oOnlyPinned ? "fill-white" : "text-amber-500"} />
                پرکاربردها
              </button>
            )}
            <div className="flex-1 min-w-[180px] relative">
              <input
                value={oSearch}
                onChange={(e) => setOSearch(e.target.value)}
                placeholder={
                  features.showVoiceSearch
                    ? "جستجوی نام، کد قفسه یا صوتی…"
                    : "جستجوی نام کالا…"
                }
                className={`w-full border rounded-xl pr-3 ${
                  features.showVoiceSearch ? "pl-16" : "pl-3"
                } py-2.5 text-sm bg-white`}
              />
              {features.showVoiceSearch && (
                <VoiceSearchButton
                  onTranscript={(txt) => setOSearch(txt)}
                  onClear={() => setOSearch("")}
                  hasValue={Boolean(oSearch)}
                />
              )}
            </div>
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {oCats.map((c) => (
              <button
                key={c}
                onClick={() => setOCategory(c)}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] border ${
                  oCategory === c
                    ? "bg-[#002D1E] text-white border-[#002D1E]"
                    : "bg-white text-[#445140] border-[#DCE6D3]"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="bg-white rounded-2xl border border-[#DCE6D3] overflow-hidden">
            {orderSorted.map((it) => {
              const low = Number(it.quantity) <= Number(it.minThreshold);
              const sg = suggested.find((s) => s.itemId === it.id);
              const isPin = pinnedSet.has(it.id);
              return (
                <div
                  key={it.id}
                  className={`px-3 py-2.5 border-b last:border-0 ${
                    isPin ? "bg-amber-50/35" : ""
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {isPin && <Star size={12} className="fill-amber-400 text-amber-500 shrink-0" />}
                    <span className="flex-1 min-w-0 text-sm break-words">{it.name}</span>
                    <QtyInput
                      value={selected[it.id] || 0}
                      blankZero
                      onCommit={(v) => setSelected((s) => ({ ...s, [it.id]: v }))}
                      className="w-14 shrink-0 text-center border rounded-lg py-2 text-sm"
                    />
                    <span className="text-[11px] text-gray-500 w-12 shrink-0 text-center truncate">
                      {it.unit}
                    </span>
                  </div>
                  <div className={`text-[11px] mt-1 ${low ? "text-orange-700" : "text-gray-500"}`}>
                    موجودی {it.quantity} {it.unit}
                    {low ? " · کمبود" : ""}
                    {sg ? (
                      <span className="text-orange-600">
                        {" "}
                        · درخواست کارمند: {sg.requestedQuantity}
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
            {!orderSorted.length && (
              <div className="text-center text-sm text-gray-500 py-8">کالایی پیدا نشد.</div>
            )}
          </div>
          <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-[#DCE6D3] p-3 flex gap-2 max-w-3xl mx-auto z-30">
            <button
              onClick={() => setMode("list")}
              className="rounded-xl px-4 py-3 text-xs border border-[#DCE6D3] bg-white"
            >
              انصراف
            </button>
            {(isManager || isCEO) && (
              <button
                onClick={create}
                disabled={!selectedCount}
                className="flex-1 bg-[#002D1E] disabled:opacity-40 text-white rounded-xl py-3 text-sm font-semibold"
              >
                ثبت سفارش ({selectedCount} قلم)
              </button>
            )}
            {!isManager && !isCEO && (
              <button
                onClick={submitSuggestion}
                disabled={!selectedCount}
                className="flex-1 rounded-xl px-4 py-3 text-xs bg-orange-700 disabled:opacity-40 text-white font-semibold"
              >
                پیشنهاد به سرپرست ({selectedCount} قلم)
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3 pb-10">
          <div className="flex items-center justify-between gap-2 px-1">
            <h2 className="text-sm font-bold text-[#002D1E]">
              سفارش‌های مرکزی ({orders.length})
            </h2>
            <SectionHelpPopover
              title="راهنمای سفارش‌های مرکزی"
              size="sm"
              tips={[
                "مسئول مرکزی با «شروع بارگیری» چک‌لیست اقلام را آماده و در صورت کسری، مقدار ارسالی را اصلاح می‌کند.",
                "شعبه پس از دریافت بار می‌تواند «تأیید دریافت کامل» یا «ثبت کسری/مغایرت تحویل» را ثبت کند تا موجودی دقیقاً به‌روزرسانی شود.",
                "از «چاپ حواله» برای پرینت رسید تحویل بار و از «تکرار سفارش» برای ثبت سریع مجدد استفاده کنید.",
              ]}
            />
          </div>
          {canCentralAct && aggregateList.length > 0 && (
            <div className="bg-white rounded-2xl border border-[#DCE6D3] p-4">
              <div className="font-semibold text-sm text-[#002D1E]">
                تجمیع اقلام سفارش‌های در جریان ({pendingForFulfillment.length} سفارش)
              </div>
              <div className="mt-2 space-y-1 max-h-52 overflow-auto">
                {aggregateList.map((a) => (
                  <div
                    key={a.name + a.unit}
                    className="flex justify-between text-xs border-b last:border-0 py-1"
                  >
                    <span>{a.name}</span>
                    <span className="tabular-nums">
                      {a.total} {a.unit}{" "}
                      <span className="text-gray-400">({a.orders} سفارش)</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {!orders.length && (
            <div className="text-center text-sm text-gray-500 py-10">
              سفارشی برای نمایش نیست.
            </div>
          )}
          {orders.map((o) => {
            const pendingAct = pendingStatus.get(o.id);
            const isPending = (pendingAct && ACTION_TO_STATUS[pendingAct]) || null;
            const defaultPatternKind =
              o.status === "ارسال شد"
                ? "order_shipped"
                : o.status === "دریافت شد"
                ? "order_received"
                : "order_created";
            return (
              <div key={o.id} className="bg-white rounded-2xl border border-[#DCE6D3] p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-[#002D1E] flex items-center gap-1.5">
                      <span>
                        سفارش <span className="tabular-nums">{orderCode(o.id)}</span>
                      </span>
                      {o.hasDiscrepancy && (
                        <span className="text-[10px] bg-orange-100 text-orange-800 border border-orange-300 rounded px-1.5 py-0.5 font-normal">
                          دارای تعدیل/مغایرت
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-gray-500 mt-0.5">
                      {o.sourceLabel} · {o.requestedBy} · {o.createdAt}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge tone={toneStatus(o.status)}>{o.status}</Badge>
                    {isPending ? (
                      <span className="text-[10px] text-orange-700 border border-orange-200 bg-orange-50 rounded px-1">
                        در انتظار ثبت ({isPending})
                      </span>
                    ) : null}
                  </div>
                </div>
                {isStale(o) && (
                  <div className="mt-2 text-[11px] text-orange-700 bg-orange-50 border border-orange-200 rounded-lg p-2 flex items-center gap-1">
                    <AlertTriangle size={12} /> بیش از ۳ ساعت در انتظار بررسی
                  </div>
                )}
                <div className="mt-2 text-xs space-y-1">
                  {o.items.map((l: any) => {
                    const hasShipDiff =
                      l.shippedQty !== undefined && Number(l.shippedQty) !== Number(l.quantity);
                    const expectedRec =
                      l.shippedQty !== undefined ? Number(l.shippedQty) : Number(l.quantity);
                    const hasRecDiff =
                      l.receivedQty !== undefined && Number(l.receivedQty) !== expectedRec;
                    return (
                      <div key={l.itemId} className="flex justify-between gap-2 items-center">
                        <span className="min-w-0 break-words">{l.name}</span>
                        <div className="flex items-center gap-1.5 shrink-0 tabular-nums text-gray-600">
                          <span>
                            {l.quantity} {l.unit}
                          </span>
                          {hasShipDiff && (
                            <span className="text-[10px] bg-orange-50 text-orange-800 border border-orange-200 rounded px-1">
                              ارسال: {l.shippedQty}
                            </span>
                          )}
                          {hasRecDiff && (
                            <span className="text-[10px] bg-red-50 text-red-700 border border-red-200 rounded px-1">
                              تحویل: {l.receivedQty}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {(o.shipNote || o.receiveNote) && (
                  <div className="mt-2 text-[11px] bg-[#F7FBF4] border border-[#DCE6D3] rounded-lg p-2 space-y-0.5 text-[#445140]">
                    {o.shipNote && (
                      <div>
                        <b>یادداشت ارسال مرکزی:</b> {o.shipNote}
                      </div>
                    )}
                    {o.receiveNote && (
                      <div>
                        <b>گزارش تحویل شعبه:</b> {o.receiveNote}
                      </div>
                    )}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {canCentralAct && o.status === "در انتظار بررسی" && (
                    <button
                      onClick={() => startChecklist(o)}
                      className="bg-[#002D1E] text-white rounded-lg px-3 py-2 text-[11px]"
                    >
                      شروع بارگیری
                    </button>
                  )}
                  {canCentralAct && o.status === "در انتظار بررسی" && (
                    <button
                      onClick={() => {
                        onAction(o.id, "quick_ship");
                        setFlash("سفارش ارسال شد.");
                        onAskSms(o, "order_shipped");
                      }}
                      className="bg-[#B3480D] text-white rounded-lg px-3 py-2 text-[11px]"
                    >
                      ارسال سریع
                    </button>
                  )}
                  {canCentralAct && o.status === "در حال بارگیری" && (
                    <button
                      onClick={() => startChecklist(o)}
                      className="bg-[#B3480D] text-white rounded-lg px-3 py-2 text-[11px]"
                    >
                      ادامهٔ چک‌لیست
                    </button>
                  )}
                  {canBranchAct && o.status === "ارسال شد" && (
                    <>
                      <button
                        onClick={() => {
                          onAction(o.id, "receive");
                          setFlash("دریافت کامل تأیید شد.");
                          onAskSms(o, "order_received");
                        }}
                        className="bg-[#3F7D4C] text-white rounded-lg px-3 py-2 text-[11px]"
                      >
                        تأیید دریافت کامل
                      </button>
                      <button
                        onClick={() => openReceiveModal(o)}
                        className="bg-white border border-orange-300 text-orange-800 rounded-lg px-2.5 py-2 text-[11px]"
                      >
                        ثبت کسری/مغایرت تحویل
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => onAskSms(o, defaultPatternKind)}
                    className="bg-white border border-[#DCE6D3] text-[#445140] rounded-lg px-3 py-2 text-[11px] flex items-center gap-1"
                  >
                    <Send size={12} /> پیامک
                  </button>
                  <button
                    onClick={() => setPrintOrder(o)}
                    className="bg-white border border-[#DCE6D3] text-[#002D1E] rounded-lg px-2.5 py-2 text-[11px] flex items-center gap-1"
                  >
                    <Printer size={12} /> چاپ حواله
                  </button>
                  {features.showSmartOrderTools && (isBranch || isCEO) && (
                    <button
                      type="button"
                      onClick={() => clonePastOrder(o)}
                      className="bg-[#F7FBF4] border border-[#DCE6D3] text-[#002D1E] rounded-lg px-2.5 py-2 text-[11px] flex items-center gap-1 font-medium"
                    >
                      <Repeat size={12} className="text-[#3F7D4C]" /> تکرار سفارش
                    </button>
                  )}
                  {(o.history || []).length > 0 && (
                    <button
                      onClick={() => setOpenHistory(openHistory === o.id ? null : o.id)}
                      className="bg-white border border-[#DCE6D3] text-[#445140] rounded-lg px-3 py-2 text-[11px]"
                    >
                      تاریخچه ({o.history.length})
                    </button>
                  )}
                </div>
                {openHistory === o.id && (
                  <div className="mt-2 text-[11px] text-gray-600 bg-[#EAF6F3] rounded-lg p-2 space-y-0.5">
                    {(o.history || []).map((h: any, i: number) => (
                      <div key={i} className="flex justify-between">
                        <span>
                          {h.status}
                          {h.note ? ` (${h.note})` : ""}
                        </span>
                        <span>
                          {h.by} · {h.at}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* مودال چک‌لیست بارگیری مرکزی با امکان تعدیل مقدار ارسالی (Partial Fulfillment) */}
      {checklistOrderObj && (
        <Modal
          title={`چک‌لیست بارگیری سفارش ${orderCode(checklistOrderObj.id)}`}
          onClose={() => setChecklistOrder(null)}
          wide
        >
          <div className="space-y-3">
            <div className="text-[11px] text-gray-500 flex items-center justify-between gap-2">
              <span>
                {checkedCount} از {checklistOrderObj.items.length} قلم آماده شد
              </span>
              <SectionHelpPopover
                title="چک‌لیست بارگیری"
                size="sm"
                tips={[
                  "در صورت کسری انبار مرکزی، عدد «ارسالی» را پیش از تکمیل تغییر دهید.",
                  "با ثبت ارسال، مقدار واقعی ارسالی از انبار مرکزی کسر می‌شود و پیامک با مقادیر واقعی آماده می‌گردد.",
                ]}
              />
            </div>
            <div className="w-full bg-gray-100 rounded-full h-1.5">
              <div
                className="bg-[#3F7D4C] h-1.5 rounded-full transition-all"
                style={{
                  width: `${
                    checklistOrderObj.items.length
                      ? (checkedCount / checklistOrderObj.items.length) * 100
                      : 0
                  }%`,
                }}
              />
            </div>
            <div className="space-y-1.5 max-h-72 overflow-auto">
              {checklistOrderObj.items.map((l: any) => {
                const stock =
                  identity.location === "central" ? centralStockFor(l.name) : null;
                const short = stock !== null && stock < Number(l.quantity);
                const c = (checkedItems[checklistOrderObj.id] || {})[l.itemId];
                const shipVal =
                  shippedDraft[l.itemId] !== undefined
                    ? shippedDraft[l.itemId]
                    : Number(l.quantity);
                return (
                  <div
                    key={l.itemId}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border ${
                      c ? "bg-green-50 border-green-200" : "border-[#DCE6D3]"
                    }`}
                  >
                    <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!!c}
                        onChange={() =>
                          setCheckedItems((prev) => ({
                            ...prev,
                            [checklistOrderObj.id]: {
                              ...prev[checklistOrderObj.id],
                              [l.itemId]: !c,
                            },
                          }))
                        }
                        className="w-4 h-4 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#002D1E]">
                          {l.name}{" "}
                          <span className="text-gray-500 font-normal">
                            (درخواست: {l.quantity} {l.unit})
                          </span>
                        </div>
                        {short && (
                          <div className="text-[10px] text-red-600">
                            موجودی مرکزی کافی نیست (فقط {stock} {l.unit})
                          </div>
                        )}
                      </div>
                    </label>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[10px] text-gray-500">ارسالی:</span>
                      <input
                        type="number"
                        min={0}
                        value={shipVal}
                        onChange={(e) =>
                          setShippedDraft((prev) => ({
                            ...prev,
                            [l.itemId]: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-16 border rounded-lg px-2 py-1 text-center font-mono text-xs bg-white"
                      />
                      <span className="text-[10px] text-gray-500">{l.unit}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            <input
              value={shipNote}
              onChange={(e) => setShipNote(e.target.value)}
              placeholder="یادداشت بارگیری / نام راننده یا علت کسری (اختیاری)…"
              className="w-full border rounded-xl px-3 py-2 text-xs"
            />
            <button
              onClick={() => {
                const patchedItems = checklistOrderObj.items.map((l: any) => ({
                  ...l,
                  shippedQty:
                    shippedDraft[l.itemId] !== undefined
                      ? Number(shippedDraft[l.itemId])
                      : Number(l.quantity),
                }));
                onAction(checklistOrderObj.id, "ship", {
                  items: patchedItems,
                  note: shipNote.trim() || undefined,
                });
                const updatedOrderForSms = {
                  ...checklistOrderObj,
                  items: patchedItems,
                  shipNote: shipNote.trim() || undefined,
                };
                setChecklistOrder(null);
                setFlash("ارسال ثبت شد.");
                onAskSms(updatedOrderForSms, "order_shipped");
              }}
              disabled={!allChecked}
              className="w-full bg-[#B3480D] disabled:opacity-40 text-white rounded-xl py-2.5 text-sm font-semibold"
            >
              تکمیل بارگیری و ثبت ارسال
            </button>
          </div>
        </Modal>
      )}

      {/* مودال ثبت کسری یا مغایرت تحویل توسط شعبه */}
      {receiveModalOrder && (
        <Modal
          title={`ثبت تحویل با مغایرت — سفارش ${orderCode(receiveModalOrder.id)}`}
          onClose={() => setReceiveModalOrder(null)}
          wide
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs text-[#002D1E] bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl px-3 py-2">
              <span className="font-semibold">مقادیر واقعی تحویل‌گرفته‌شده</span>
              <SectionHelpPopover
                title="ثبت مغایرت تحویل"
                size="sm"
                tips={[
                  "مقدار واقعی تحویل‌گرفته‌شده در شعبه را وارد کنید؛ فقط همان مقدار واقعی به موجودی انبار شعبه اضافه و مغایرت در گزارش‌ها ثبت می‌شود.",
                ]}
              />
            </div>
            <div className="max-h-72 overflow-auto divide-y border border-[#DCE6D3] rounded-xl">
              {receiveModalOrder.items.map((l: any) => {
                const sent =
                  l.shippedQty !== undefined ? Number(l.shippedQty) : Number(l.quantity);
                const recVal =
                  receivedDraft[l.itemId] !== undefined ? receivedDraft[l.itemId] : sent;
                return (
                  <div
                    key={l.itemId}
                    className="p-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-medium text-[#002D1E]">{l.name}</div>
                      <div className="text-[10px] text-gray-500">
                        ارسالی مرکزی: {sent} {l.unit}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] text-gray-500">تحویل واقعی:</span>
                      <input
                        type="number"
                        min={0}
                        value={recVal}
                        onChange={(e) =>
                          setReceivedDraft((prev) => ({
                            ...prev,
                            [l.itemId]: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-16 border rounded-lg px-2 py-1 text-center font-mono text-xs"
                      />
                      <span className="text-[10px] text-gray-500">{l.unit}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            <input
              value={receiveNote}
              onChange={(e) => setReceiveNote(e.target.value)}
              placeholder="علت مغایرت یا خرابی در مسیر (مثلاً: ۱ کارتن در حمل آسیب دیده بود)…"
              className="w-full border rounded-xl px-3 py-2 text-xs"
            />
            <button
              onClick={() => {
                const patchedItems = receiveModalOrder.items.map((l: any) => ({
                  ...l,
                  receivedQty:
                    receivedDraft[l.itemId] !== undefined
                      ? Number(receivedDraft[l.itemId])
                      : l.shippedQty !== undefined
                      ? Number(l.shippedQty)
                      : Number(l.quantity),
                }));
                onAction(receiveModalOrder.id, "receive", {
                  items: patchedItems,
                  note: receiveNote.trim() || undefined,
                });
                setReceiveModalOrder(null);
                setFlash("تحویل همراه با گزارش مغایرت ثبت شد.");
                onAskSms(receiveModalOrder, "order_received");
              }}
              className="w-full bg-[#3F7D4C] text-white rounded-xl py-2.5 text-sm font-semibold"
            >
              ثبت نهایی تحویل و اعمال در موجودی شعبه
            </button>
          </div>
        </Modal>
      )}

      {/* مودال چاپ برگهٔ حواله / فیش تحویل بار (مناسب پرینتر حرارتی ۸ سانتی‌متری و A4) */}
      {printOrder && (
        <Modal
          title={`برگهٔ حواله و رسید تحویل بار — ${orderCode(printOrder.id)}`}
          onClose={() => setPrintOrder(null)}
          wide
        >
          <div className="space-y-3">
            <div
              id="printable-waybill"
              className="bg-white border-2 border-dashed border-[#002D1E] rounded-xl p-4 text-xs space-y-3"
            >
              <div className="flex items-center justify-between border-b pb-2">
                <div className="flex items-center gap-2">
                  <img
                    src={logoUrl || LOGO_URL}
                    alt={brandName}
                    className="boteh-logo-img w-9 h-9 object-contain rounded-lg"
                  />
                  <div>
                    <div className="font-bold text-sm text-[#002D1E]">
                      حواله ارسال بار — {brandName}
                    </div>
                    <div className="text-[11px] text-gray-500">
                      مقصد: <b>{printOrder.sourceLabel}</b> · درخواست‌کننده:{" "}
                      {printOrder.requestedBy}
                    </div>
                  </div>
                </div>
                <div className="text-left font-mono">
                  <div className="font-bold text-sm">#{orderCode(printOrder.id)}</div>
                  <div className="text-[10px] text-gray-500">{printOrder.createdAt}</div>
                </div>
              </div>

              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="border-b bg-[#F7FBF4] text-[#002D1E]">
                    <th className="py-1.5 px-2">ردیف</th>
                    <th className="py-1.5 px-2">شرح کالا</th>
                    <th className="py-1.5 px-2 text-center">درخواستی</th>
                    <th className="py-1.5 px-2 text-center">ارسالی</th>
                    <th className="py-1.5 px-2 text-center">تحویلی</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {printOrder.items.map((l: any, idx: number) => (
                    <tr key={l.itemId}>
                      <td className="py-1.5 px-2 tabular-nums">{idx + 1}</td>
                      <td className="py-1.5 px-2 font-medium">{l.name}</td>
                      <td className="py-1.5 px-2 text-center tabular-nums">
                        {l.quantity} {l.unit}
                      </td>
                      <td className="py-1.5 px-2 text-center tabular-nums">
                        {l.shippedQty !== undefined ? `${l.shippedQty} ${l.unit}` : "—"}
                      </td>
                      <td className="py-1.5 px-2 text-center tabular-nums">
                        {l.receivedQty !== undefined ? `${l.receivedQty} ${l.unit}` : "☐"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {(printOrder.shipNote || printOrder.receiveNote) && (
                <div className="text-[11px] bg-gray-50 rounded p-2 space-y-1">
                  {printOrder.shipNote && <div>توضیحات ارسال: {printOrder.shipNote}</div>}
                  {printOrder.receiveNote && (
                    <div>توضیحات دریافت: {printOrder.receiveNote}</div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 pt-4 border-t text-center text-[10px] text-gray-500">
                <div className="border rounded-lg p-3">امضای انباردار مرکزی</div>
                <div className="border rounded-lg p-3">امضای راننده / پیک</div>
                <div className="border rounded-lg p-3">امضای تحویل‌گیرنده شعبه</div>
              </div>
            </div>

            <button
              onClick={() => window.print()}
              className="w-full bg-[#002D1E] text-white rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Printer size={14} /> چاپ برگهٔ حواله / ذخیره PDF
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------ کاربران ------------------------------ */
function Users({
  users,
  identity,
  onRefresh,
}: {
  users: any[];
  identity: any;
  onRefresh: () => void;
}) {
  const isCEO = identity.role === "ceo";
  const [form, setForm] = useState({
    name: "",
    code: "",
    role: "staff",
    location: isCEO ? "branch1" : identity.location,
    tempPassword: "",
    phone: "",
  });
  const [editing, setEditing] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const create = async () => {
    setMsg("");
    setErr("");
    try {
      await apiCreateUser(form);
      setForm({ ...form, name: "", code: "", tempPassword: "", phone: "" });
      setMsg("کاربر ساخته شد.");
      onRefresh();
    } catch (e: any) {
      setErr(
        e.message === "branch_scope"
          ? "سرپرست فقط می‌تواند کارمند شعبه خودش را بسازد."
          : e.message === "code_exists"
          ? "این کد پرسنلی تکراری است."
          : e.message === "invalid_phone"
          ? "شمارهٔ موبایل معتبر نیست."
          : "ساخت کاربر انجام نشد (رمز حداقل ۶ کاراکتر)."
      );
    }
  };
  const save = async () => {
    setErr("");
    try {
      await apiEditUser(editing.id, {
        name: editing.name,
        code: editing.code,
        phone: editing.phone,
        active: editing.active,
        role: editing.role,
        location: editing.location,
        resetPassword: editing.newPassword || undefined,
      });
      setEditing(null);
      onRefresh();
    } catch (e: any) {
      setErr(
        e.message === "invalid_phone" ? "شمارهٔ موبایل معتبر نیست." : "ویرایش انجام نشد."
      );
    }
  };
  const remove = async (u: any) => {
    try {
      await apiDeleteUser(u.id);
      onRefresh();
    } catch {
      setErr("حذف انجام نشد.");
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-3 items-start">
      <div className="bg-white rounded-2xl border border-[#DCE6D3] p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="font-semibold text-[#002D1E]">مدیریت کاربران</div>
          <SectionHelpPopover
            title="مدیریت کاربران"
            size="sm"
            tips={[
              isCEO
                ? "مدیرعامل می‌تواند کاربران تمام شعب، شعبه مرکزی و انبار را بسازد یا ویرایش کند."
                : `سرپرست فقط کارمندهای ${LOCATIONS[identity.location]} را مدیریت می‌کند.`,
              "رمز موقت باید حداقل ۶ کاراکتر باشد و ثبت شماره موبایل برای ارسال پیامک سفارش‌ها لازم است.",
            ]}
          />
        </div>
        <div className="grid gap-2">
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="نام و نام خانوادگی"
            className="border rounded-xl px-3 py-2.5 text-sm"
          />
          <input
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
            placeholder="کد پرسنلی"
            className="border rounded-xl px-3 py-2.5 text-sm tabular-nums"
          />
          <input
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            inputMode="numeric"
            placeholder="شمارهٔ موبایل (برای پیامک)"
            className="border rounded-xl px-3 py-2.5 text-sm tabular-nums"
          />
          <input
            type="password"
            value={form.tempPassword}
            onChange={(e) => setForm({ ...form, tempPassword: e.target.value })}
            placeholder="رمز موقت (حداقل ۶ کاراکتر)"
            className="border rounded-xl px-3 py-2.5 text-sm"
          />
          {isCEO ? (
            <div className="grid grid-cols-2 gap-2">
              <select
                value={form.location}
                onChange={(e) =>
                  setForm({
                    ...form,
                    location: e.target.value,
                    role: e.target.value === "branch1" ? "branch_manager" : "staff",
                  })
                }
                className="border rounded-xl px-3 py-2.5 text-sm bg-white"
              >
                {Object.entries(LOCATIONS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="border rounded-xl px-3 py-2.5 text-sm bg-white"
              >
                <option value="branch_manager">سرپرست شعبه</option>
                <option value="accountant">مسئول مالی / حسابدار</option>
                <option value="cashier">صندوقدار</option>
                <option value="staff">کارمند</option>
              </select>
            </div>
          ) : (
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              className="border rounded-xl px-3 py-2.5 text-sm bg-white"
            >
              <option value="staff">کارمند</option>
              <option value="cashier">صندوقدار</option>
            </select>
          )}
          <button
            onClick={create}
            className="bg-[#002D1E] text-white rounded-xl py-3 text-sm"
          >
            افزودن کاربر
          </button>
        </div>
        {msg && <div className="mt-2 text-xs bg-[#EAF6F3] rounded-lg p-2">{msg}</div>}
        {err && (
          <div className="mt-2 text-xs bg-red-50 border border-red-200 text-red-700 rounded-lg p-2">
            {err}
          </div>
        )}
      </div>
      <div className="bg-white rounded-2xl border border-[#DCE6D3] overflow-hidden">
        <div className="px-4 py-3 font-semibold text-sm border-b border-[#DCE6D3]">
          کاربران ({users.length})
        </div>
        {users.map((u) => (
          <div
            key={u.id}
            className="p-3 border-b last:border-0 flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <div className="text-sm font-medium truncate">
                {u.name}
                {u.active === false ? (
                  <span className="text-[10px] text-red-600 mr-2">غیرفعال</span>
                ) : null}
              </div>
              <div className="text-[11px] text-gray-500">
                کد {u.code} · {u.locationLabel} · {u.roleLabel}
              </div>
              <div className="text-[11px] tabular-nums text-gray-500">
                {u.phone || (
                  <span className="text-orange-600">بدون شمارهٔ موبایل</span>
                )}
              </div>
            </div>
            <div className="flex gap-1.5 shrink-0">
              <button
                onClick={() => setEditing({ ...u, newPassword: "" })}
                aria-label={`ویرایش ${u.name}`}
                className="p-2 rounded-lg bg-white border border-[#DCE6D3]"
              >
                <Pencil size={13} />
              </button>
              {u.role !== "ceo" && (
                <button
                  onClick={() => remove(u)}
                  aria-label={`حذف ${u.name}`}
                  className="p-2 rounded-lg bg-white border border-red-200 text-red-600"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          </div>
        ))}
        {!users.length && (
          <div className="text-center text-sm text-gray-500 py-8">کاربری نیست.</div>
        )}
      </div>
      {editing && (
        <Modal title={`ویرایش ${editing.name}`} onClose={() => setEditing(null)}>
          <div className="space-y-2">
            <input
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              className="w-full border rounded-xl px-3 py-2.5 text-sm"
            />
            <input
              value={editing.code}
              onChange={(e) => setEditing({ ...editing, code: e.target.value })}
              className="w-full border rounded-xl px-3 py-2.5 text-sm"
            />
            <input
              value={editing.phone || ""}
              onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
              inputMode="numeric"
              placeholder="شمارهٔ موبایل"
              className="w-full border rounded-xl px-3 py-2.5 text-sm tabular-nums"
            />
            <input
              type="password"
              value={editing.newPassword || ""}
              onChange={(e) => setEditing({ ...editing, newPassword: e.target.value })}
              placeholder="رمز جدید (اختیاری)"
              className="w-full border rounded-xl px-3 py-2.5 text-sm"
            />
            {editing.role !== "ceo" && (
              <div className={isCEO ? "grid grid-cols-2 gap-2" : ""}>
                {isCEO && (
                  <select
                    value={editing.location || "branch1"}
                    onChange={(e) => setEditing({ ...editing, location: e.target.value })}
                    className="w-full border rounded-xl px-3 py-2.5 text-sm bg-white"
                  >
                    {Object.entries(LOCATIONS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  value={editing.role || "staff"}
                  onChange={(e) => setEditing({ ...editing, role: e.target.value })}
                  className="w-full border rounded-xl px-3 py-2.5 text-sm bg-white"
                >
                  {isCEO && <option value="branch_manager">سرپرست شعبه</option>}
                  {isCEO && <option value="accountant">مسئول مالی / حسابدار</option>}
                  <option value="cashier">صندوقدار</option>
                  <option value="staff">کارمند</option>
                </select>
              </div>
            )}
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={editing.active !== false}
                onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                className="w-4 h-4"
              />{" "}
              فعال باشد
            </label>
            <div className="flex gap-2">
              <button
                onClick={save}
                className="flex-1 bg-[#002D1E] text-white rounded-xl py-2.5 text-sm"
              >
                ذخیره
              </button>
            </div>
            {err && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2">
                {err}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

/* --------------------- تنظیمات (پیامک، برند و شعبه‌ها) --------------------- */
function SmsSettings({
  settings,
  status,
  identity,
  log,
  brandConfig,
  darkMode,
  onToggleDarkMode,
  onSave,
  onSaveBrandConfig,
  onReloadLog,
  onTest,
  onRetry,
}: {
  settings: any;
  status: any;
  identity: any;
  log: any[];
  brandConfig: BrandConfig;
  darkMode: boolean;
  onToggleDarkMode: (next: boolean) => void;
  onSave: (s: any) => void;
  onSaveBrandConfig: (b: BrandConfig) => void;
  onReloadLog: () => void;
  onTest: () => void;
  onRetry: (e: any) => void;
}) {
  return (
    <SettingsBrandPanel
      settings={settings}
      status={status}
      identity={identity}
      log={log}
      brandConfig={brandConfig}
      darkMode={darkMode}
      defaultLogoUrl={LOGO_URL}
      defaultSmsTemplates={DEFAULT_SMS_TEMPLATES}
      resizeLogoFile={resizeLogoFileToDataUrl}
      testSmsPattern={apiSmsTestPattern}
      onToggleDarkMode={onToggleDarkMode}
      onSaveSms={onSave}
      onSaveBrandConfig={onSaveBrandConfig}
      onReloadLog={onReloadLog}
      onTestSms={onTest}
      onRetrySms={onRetry}
    />
  );
}

/* --------------------- پنل گزارش‌های مدیریتی، ضایعات و اکسل --------------------- */
function ReportsPanel({
  inventory,
  orders,
  wasteLog,
  auditLog,
  activeLocation,
}: {
  inventory: any[];
  orders: any[];
  wasteLog: WasteEntry[];
  auditLog: AuditEntry[];
  activeLocation: string;
}) {
  const [subTab, setSubTab] = useState<"overview" | "waste" | "discrepancies" | "audit">(
    "overview"
  );

  // ۱. ارزش ریالی موجودی فعلی
  const totalInventoryValue = useMemo(
    () =>
      inventory.reduce(
        (sum, it) => sum + Number(it.quantity || 0) * Number(it.unitPrice || 0),
        0
      ),
    [inventory]
  );

  const lowStockCount = useMemo(
    () => inventory.filter((it) => Number(it.quantity) <= Number(it.minThreshold)).length,
    [inventory]
  );

  // ۲. پرمصرف‌ترین اقلام در سفارش‌ها
  const topRequestedItems = useMemo(() => {
    const map = new Map<string, { name: string; unit: string; totalQty: number; count: number }>();
    orders.forEach((o) => {
      (o.items || []).forEach((it: any) => {
        const key = String(it.name || "").trim();
        if (!key) return;
        const prev = map.get(key) || { name: key, unit: it.unit || "", totalQty: 0, count: 0 };
        prev.totalQty += Number(it.quantity || 0);
        prev.count += 1;
        map.set(key, prev);
      });
    });
    return [...map.values()].sort((a, b) => b.totalQty - a.totalQty).slice(0, 10);
  }, [orders]);

  // ۳. سفارش‌های دارای کسری یا مغایرت تحویل
  const discrepancyOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.hasDiscrepancy ||
          (o.items || []).some(
            (it: any) =>
              (it.shippedQty !== undefined && Number(it.shippedQty) !== Number(it.quantity)) ||
              (it.receivedQty !== undefined &&
                Number(it.receivedQty) !== Number(it.shippedQty ?? it.quantity))
          )
      ),
    [orders]
  );

  // ۴. خروجی CSV سازگار با اکسل فارسی (UTF-8 BOM)
  const downloadCsv = (filename: string, headers: string[], rows: (string | number)[][]) => {
    const escapeCell = (v: any) => {
      const s = String(v ?? "").replace(/"/g, '""');
      return `"${s}"`;
    };
    const csvContent =
      "\uFEFF" +
      [headers.map(escapeCell).join(","), ...rows.map((r) => r.map(escapeCell).join(","))].join(
        "\r\n"
      );
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportInventoryCsv = () => {
    downloadCsv(
      `boteh-inventory-${activeLocation}.csv`,
      ["نام کالا", "دسته‌بندی", "موجودی فعلی", "حداقل موجودی", "واحد", "قیمت واحد (تومان)", "ارزش کل (تومان)"],
      inventory.map((i) => [
        i.name,
        i.category,
        i.quantity,
        i.minThreshold,
        i.unit,
        i.unitPrice || 0,
        Number(i.quantity || 0) * Number(i.unitPrice || 0),
      ])
    );
  };

  const exportOrdersCsv = () => {
    downloadCsv(
      `boteh-orders.csv`,
      ["کد سفارش", "شعبه", "وضعیت", "ثبت‌کننده", "زمان ثبت", "اقلام (درخواستی / ارسالی / دریافتی)", "یادداشت مغایرت"],
      orders.map((o) => [
        orderCode(o.id),
        o.sourceLabel || LOCATIONS[o.sourceLocation] || o.sourceLocation,
        o.status,
        o.requestedBy || "",
        o.createdAt || "",
        (o.items || [])
          .map(
            (i: any) =>
              `${i.name}: درخواست ${i.quantity}${
                i.shippedQty !== undefined ? ` | ارسال ${i.shippedQty}` : ""
              }${i.receivedQty !== undefined ? ` | دریافت ${i.receivedQty}` : ""} ${i.unit}`
          )
          .join(" ؛ "),
        o.receiveNote || o.shipNote || "",
      ])
    );
  };

  const exportWasteCsv = () => {
    downloadCsv(
      `boteh-waste-log.csv`,
      ["زمان", "شعبه", "نام کالا", "مقدار ضایعات", "واحد", "علت", "ثبت‌کننده", "توضیحات"],
      wasteLog.map((w) => [
        w.at,
        w.locationLabel || LOCATIONS[w.location] || w.location,
        w.itemName,
        w.quantity,
        w.unit,
        w.reasonLabel || w.reason,
        w.by,
        w.note || "",
      ])
    );
  };

  return (
    <div className="space-y-3">
      {/* کارت‌های KPI و خروجی اکسل */}
      <div className="bg-white rounded-2xl border border-[#DCE6D3] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold text-sm text-[#002D1E] flex items-center gap-2">
            <BarChart3 size={17} className="text-[#3F7D4C]" />
            <span>گزارش‌های مدیریتی ({LOCATIONS[activeLocation] || activeLocation})</span>
            <SectionHelpPopover
              title="راهنمای گزارش‌ها و خروجی اکسل"
              size="sm"
              tips={[
                "ارزش ریالی کل بر اساس قیمت واحد ثبت‌شده در ویرایش هر کالا محاسبه می‌شود.",
                "خروجی‌های CSV با فرمت UTF-8 فارسی آماده شده‌اند و مستقیم در Excel باز می‌شوند.",
              ]}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={exportInventoryCsv}
              className="inline-flex items-center gap-1 bg-[#002D1E] text-white rounded-xl px-2.5 py-1.5 text-[11px] font-semibold"
            >
              <FileSpreadsheet size={13} />
              اکسل موجودی انبار
            </button>
            <button
              onClick={exportOrdersCsv}
              className="inline-flex items-center gap-1 bg-[#3F7D4C] text-white rounded-xl px-2.5 py-1.5 text-[11px] font-semibold"
            >
              <FileSpreadsheet size={13} />
              اکسل سفارش‌ها
            </button>
            <button
              onClick={exportWasteCsv}
              className="inline-flex items-center gap-1 bg-white border border-[#DCE6D3] text-[#002D1E] rounded-xl px-2.5 py-1.5 text-[11px] font-semibold"
            >
              <FileSpreadsheet size={13} />
              اکسل ضایعات
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl p-3">
            <div className="text-[11px] text-gray-500">ارزش ریالی انبار فعلی</div>
            <div className="text-sm font-bold text-[#002D1E] mt-1">
              {totalInventoryValue > 0
                ? `${totalInventoryValue.toLocaleString("fa-IR")} تومان`
                : "قیمت‌ها ثبت نشده"}
            </div>
          </div>
          <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl p-3">
            <div className="text-[11px] text-gray-500">اقلام زیر حد مجاز</div>
            <div className="text-sm font-bold text-orange-700 mt-1">
              {lowStockCount} قلم از {inventory.length}
            </div>
          </div>
          <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl p-3">
            <div className="text-[11px] text-gray-500">مغایرت‌های ارسال/تحویل</div>
            <div className="text-sm font-bold text-[#002D1E] mt-1">
              {discrepancyOrders.length} سفارش
            </div>
          </div>
          <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl p-3">
            <div className="text-[11px] text-gray-500">ضایعات ثبت‌شده</div>
            <div className="text-sm font-bold text-red-700 mt-1">
              {wasteLog.length} مورد
            </div>
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pt-1">
          {[
            ["overview", "پرمصرف‌ترین اقلام"],
            ["discrepancies", `کسری و مغایرت سفارش‌ها (${discrepancyOrders.length})`],
            ["waste", `دفتر ضایعات (${wasteLog.length})`],
            ["audit", `تاریخچهٔ انبارگردانی و حسابرسی (${auditLog.length})`],
          ].map(([id, label]) => (
            <button
              key={id}
              onClick={() => setSubTab(id as any)}
              className={`px-3 py-1.5 rounded-xl text-xs border whitespace-nowrap ${
                subTab === id
                  ? "bg-[#002D1E] text-white border-[#002D1E]"
                  : "bg-white text-[#445140] border-[#DCE6D3]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {subTab === "overview" && (
        <div className="bg-white rounded-2xl border border-[#DCE6D3] p-4 space-y-2.5">
          <div className="font-semibold text-xs text-[#002D1E]">
            ۱۰ کالای پرمصرف در سفارش‌های ثبت‌شده
          </div>
          {!topRequestedItems.length ? (
            <div className="text-center text-xs text-gray-500 py-6">
              هنوز سفارشی برای تحلیل مصرف ثبت نشده است.
            </div>
          ) : (
            <div className="space-y-2">
              {topRequestedItems.map((it, idx) => {
                const maxQty = topRequestedItems[0]?.totalQty || 1;
                const pct = Math.max(10, Math.round((it.totalQty / maxQty) * 100));
                return (
                  <div key={it.name} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-[#002D1E]">
                        {idx + 1}. {it.name}{" "}
                        <span className="text-[10px] text-gray-500">
                          (در {it.count} سفارش)
                        </span>
                      </span>
                      <span className="font-bold text-[#3F7D4C]">
                        {it.totalQty} {it.unit}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-[#EAF6F3] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#3F7D4C] rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === "discrepancies" && (
        <div className="bg-white rounded-2xl border border-[#DCE6D3] p-4 space-y-2.5">
          <div className="font-semibold text-xs text-[#002D1E]">
            گزارش کسری بارگیری یا مغایرت تحویل در شعبه
          </div>
          {!discrepancyOrders.length ? (
            <div className="text-center text-xs text-gray-500 py-6">
              تمامی سفارش‌ها بدون کسری و مغایرت تحویل شده‌اند.
            </div>
          ) : (
            <div className="space-y-2">
              {discrepancyOrders.map((o) => (
                <div
                  key={o.id}
                  className="bg-orange-50/70 border border-orange-200 rounded-xl p-3 text-xs space-y-1.5"
                >
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-[#002D1E]">
                      سفارش {orderCode(o.id)} — {o.sourceLabel || LOCATIONS[o.sourceLocation]}
                    </span>
                    <Badge tone="orange">{o.status}</Badge>
                  </div>
                  <div className="space-y-1">
                    {(o.items || []).map((i: any, idx: number) => {
                      const req = Number(i.quantity || 0);
                      const shp = i.shippedQty !== undefined ? Number(i.shippedQty) : req;
                      const rec = i.receivedQty !== undefined ? Number(i.receivedQty) : shp;
                      if (req === shp && shp === rec) return null;
                      return (
                        <div key={idx} className="flex justify-between text-[11px]">
                          <span>{i.name}</span>
                          <span className="tabular-nums text-orange-800">
                            درخواست: {req} | ارسال: {shp} | دریافت: {rec} {i.unit}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  {(o.shipNote || o.receiveNote) && (
                    <div className="text-[11px] text-gray-600 pt-1 border-t border-orange-200/60">
                      {o.shipNote ? `توضیح ارسال: ${o.shipNote} ` : ""}
                      {o.receiveNote ? `· توضیح تحویل: ${o.receiveNote}` : ""}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === "waste" && (
        <div className="bg-white rounded-2xl border border-[#DCE6D3] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="font-semibold text-xs text-[#002D1E]">
              دفتر ثبت ضایعات و دورریز کالاها
            </div>
            <SectionHelpPopover
              title="ثبت ضایعات"
              size="sm"
              tips={[
                "برای ثبت ضایعات جدید، در تب «انبار» روی دکمهٔ «ضایعات» کنار هر کالا کلیک کنید.",
              ]}
            />
          </div>
          {!wasteLog.length ? (
            <div className="text-center text-xs text-gray-500 py-6">
              هیچ مورد ضایعاتی ثبت نشده است.
            </div>
          ) : (
            <div className="space-y-1.5">
              {wasteLog.map((w) => (
                <div
                  key={w.id}
                  className="bg-red-50/50 border border-red-200 rounded-xl p-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold text-[#002D1E]">
                      {w.itemName} —{" "}
                      <span className="text-red-700">
                        {w.quantity} {w.unit}
                      </span>{" "}
                      <Badge tone="red">{w.reasonLabel || w.reason}</Badge>
                    </div>
                    <div className="text-[11px] text-gray-500 mt-0.5">
                      {w.locationLabel} · ثبت توسط {w.by} · {w.at}
                      {w.note ? ` · توضیح: ${w.note}` : ""}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === "audit" && (
        <div className="bg-white rounded-2xl border border-[#DCE6D3] p-4 space-y-2.5">
          <div className="font-semibold text-xs text-[#002D1E]">
            لاگ حسابرسی انبارگردانی و تغییرات مهم
          </div>
          {!auditLog.length ? (
            <div className="text-center text-xs text-gray-500 py-6">
              هنوز انبارگردانی یا تغییر حسابرسی ثبت نشده است.
            </div>
          ) : (
            <div className="space-y-1.5">
              {auditLog.map((a) => (
                <div
                  key={a.id}
                  className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl p-2.5 text-xs"
                >
                  <div className="flex justify-between">
                    <span className="font-semibold text-[#002D1E]">{a.summary || a.label}</span>
                    <span className="text-[10px] text-gray-500">
                      {a.at} · {a.by} ({a.locationLabel || LOCATIONS[a.location] || a.location})
                    </span>
                  </div>
                  {a.details && (
                    <div className="text-[11px] text-[#445140] mt-1 leading-5">
                      {a.details}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- راهنمای استقرار یکپارچه گیت‌هاب روی لیارا ---------------- */
function LiaraExportPanel() {
  const [copiedKey, setCopiedKey] = useState("");
  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(""), 2500);
    } catch {
      // ignore
    }
  };

  const liaraConfigText = `{
  "platform": "node",
  "port": 3000,
  "node": {
    "version": "22",
    "mirror": true
  }
}`;

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-2xl border border-[#DCE6D3] p-4 sm:p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="text-sm font-bold text-[#002D1E]">
            استقرار یکپارچه از GitHub روی لیارا (تک‌برنامه)
          </h2>
          <p className="text-xs text-[#6E7D66] leading-6">
            فرانت‌اند و بک‌اند اکنون یک اپلیکیشن واحد Node.js هستند؛ نیازی به ساخت یا آپلود فایل‌های ZIP جداگانه نیست.
            هر تغییری که به مخزن GitHub خود Push کنید، به‌صورت مستقیم روی یک برنامهٔ لیارا بیلد و اجرا می‌شود.
          </p>
        </div>

        <ol className="text-xs text-[#445140] space-y-2 list-decimal pr-5 leading-6">
          <li>پروژه را روی یک مخزن GitHub همگام‌سازی کنید (فایل <span className="font-mono">liara.json</span> در ریشه قرار دارد).</li>
          <li>در پنل لیارا یک برنامهٔ <b>Node.js</b> بسازید و مخزن GitHub را به آن متصل کنید.</li>
          <li>پورت برنامه را روی <span className="font-mono tabular-nums">3000</span> بگذارید (از طریق <span className="font-mono">liara.json</span> تنظیم شده است).</li>
          <li>
            اگر می‌خواهید در محیط لیارا هم دیتای نمونهٔ دمو و تغییر سریع نقش فعال باشد، متغیر محیطی{" "}
            <span className="font-mono">ALLOW_DEMO_RESET=true</span> را اضافه کنید.
          </li>
        </ol>

        <div className="grid sm:grid-cols-2 gap-3 pt-1">
          <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#002D1E]">تنظیمات liara.json</span>
              <button
                type="button"
                onClick={() => copyText("liara", liaraConfigText)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#002D1E] hover:underline"
              >
                <Copy size={12} />
                {copiedKey === "liara" ? "کپی شد" : "کپی"}
              </button>
            </div>
            <pre dir="ltr" className="text-[11px] font-mono text-[#002D1E] overflow-x-auto leading-5">
              {liaraConfigText}
            </pre>
          </div>

          <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-3 space-y-2">
            <div className="text-xs font-semibold text-[#002D1E]">دستورات خودکار بیلد و اجرا</div>
            <div dir="ltr" className="space-y-1.5 text-[11px] font-mono text-[#002D1E]">
              <div>
                <span className="text-[#6E7D66]">Build:</span> npm run build
              </div>
              <div>
                <span className="text-[#6E7D66]">Start:</span> npm start
              </div>
              <div>
                <span className="text-[#6E7D66]">Health:</span> /api/health
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ اپ اصلی ------------------------------ */
export default function App() {
  const [identity, setIdentity] = useState<any>(null);
  const [checking, setChecking] = useState(true);
  const [department, setDepartment] = useState<"portal" | "inventory" | "hr" | "finance">("portal");
  const [tab, setTab] = useState("inventory");
  const [hrInitialTab, setHrInitialTab] = useState<
    "schedule" | "checklist" | "dossiers" | "kpi" | "payroll" | "culture" | undefined
  >(undefined);
  const [financeInitialTab, setFinanceInitialTab] = useState<FinanceTabId | undefined>(undefined);
  const [livePayrollTotal, setLivePayrollTotal] = useState<number | null>(null);
  const [inventory, setInventory] = useState<any[]>([]);
  const [hrData, setHrData] = useState<HrStateData>(() => {
    const cached = cacheGet("hr:data");
    return cached ? resolveHrState(cached) : buildDemoHrState();
  });
  const [financeData, setFinanceData] = useState<FinanceStateData>(() =>
    resolveFinanceState(cacheGet("finance:data"))
  );
  const [catalogMeta, setCatalogMeta] = useState<{ categories: string[]; units: string[] }>({
    categories: DEMO_CATEGORIES,
    units: DEMO_UNITS,
  });
  const [brandConfig, setBrandConfig] = useState<BrandConfig>(DEFAULT_BRAND_CONFIG);
  const [demoMode, setDemoMode] = useState<boolean>(!IS_PRODUCTION_BUILD);
  const [switchingCode, setSwitchingCode] = useState<string>("");
  const [confirmDemoReset, setConfirmDemoReset] = useState<boolean>(false);
  const [resettingDemo, setResettingDemo] = useState<boolean>(false);
  const [demoToast, setDemoToast] = useState<string>("");
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(KEY_DARK_MODE);
      if (saved === "1") return true;
      if (saved === "0") return false;
      return false;
    } catch {
      return false;
    }
  });
  const toggleDarkMode = useCallback((next: boolean) => {
    setDarkMode(next);
    try {
      localStorage.setItem(KEY_DARK_MODE, next ? "1" : "0");
    } catch {
      // ignore
    }
  }, []);
  const [wasteLog, setWasteLog] = useState<WasteEntry[]>([]);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [smsSettings, setSmsSettings] = useState<any>(null);
  const [smsStatus, setSmsStatus] = useState<any>(null);
  const [smsLog, setSmsLog] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [usedCache, setUsedCache] = useState(false);
  const [viewLocation, setViewLocation] = useState("branch1");
  const [ordersMode, setOrdersMode] = useState("list");
  const [smsFor, setSmsFor] = useState<{ order: any; kind: string } | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, number>>({});

  // همگام‌سازی جدول LOCATIONS، عنوان مرورگر و دارک‌مود پیش‌فرض با brandConfig
  useEffect(() => {
    if (brandConfig?.locations) {
      Object.assign(LOCATIONS, brandConfig.locations);
    }
    if (typeof document !== "undefined") {
      const bn = brandConfig?.brandName || DEMO_BRAND_CONFIG.brandName;
      const tg = brandConfig?.tagline || DEMO_BRAND_CONFIG.tagline;
      document.title = `${bn} | ${tg}`;
    }
    try {
      if (localStorage.getItem(KEY_DARK_MODE) === null && brandConfig?.defaultDarkMode) {
        setDarkMode(true);
      }
    } catch {
      // ignore
    }
  }, [brandConfig]);

  const sync = useSync();
  const qtyBuffer = useRef(new Map<string, number>());
  const qtyTimer = useRef<any>(null);
  const failRef = useRef(0);

  const isCEO = identity?.role === "ceo";
  const isBranchManager = identity?.role === "branch_manager";
  const activeLocation = isCEO ? viewLocation : identity?.location || "branch1";

  const pruneDrafts = (arr: any[]) =>
    setQtyDrafts((d) => {
      if (!Object.keys(d).length) return d;
      const next = { ...d };
      let changed = false;
      arr.forEach((it) => {
        const k = String(it.id);
        if (next[k] !== undefined && Number(next[k]) === Number(it.quantity)) {
          delete next[k];
          changed = true;
        }
      });
      return changed ? next : d;
    });

  useEffect(() => {
    setQtyDrafts({});
  }, [activeLocation]);

  const load = useCallback(async () => {
    if (!identity) return;
    if (!hasLoaded) setLoading(true);
    let failed = false;
    try {
      const d = await apiOrders();
      cacheSet("orders", d.orders || []);
      setOrders(d.orders || []);
    } catch {
      const c = cacheGet("orders");
      if (c) {
        setOrders(c);
        failed = true;
      } else failed = true;
    }
    try {
      const pendBrand = syncStore.pendingStorageValue(KEY_BRAND_CONFIG);
      if (pendBrand) {
        const parsed = JSON.parse(pendBrand);
        setBrandConfig({ ...DEFAULT_BRAND_CONFIG, ...parsed });
      } else {
        const r = await apiStorageGet(KEY_BRAND_CONFIG);
        if (r?.value) {
          const parsed = JSON.parse(r.value);
          setBrandConfig({ ...DEFAULT_BRAND_CONFIG, ...parsed });
        }
      }
    } catch {
      // fallback to defaults
    }
    try {
      const pendMeta = syncStore.pendingStorageValue(KEY_CATALOG_META);
      if (pendMeta) {
        const parsed = JSON.parse(pendMeta);
        setCatalogMeta({
          categories: Array.isArray(parsed?.categories) ? parsed.categories : DEFAULT_CATEGORY_ORDER,
          units: Array.isArray(parsed?.units) ? parsed.units : DEFAULT_UNITS,
        });
      } else {
        const r = await apiStorageGet(KEY_CATALOG_META);
        if (r?.value) {
          const parsed = JSON.parse(r.value);
          setCatalogMeta({
            categories: Array.isArray(parsed?.categories) ? parsed.categories : DEFAULT_CATEGORY_ORDER,
            units: Array.isArray(parsed?.units) ? parsed.units : DEFAULT_UNITS,
          });
        }
      }
    } catch {
      // fallback to defaults
    }
    try {
      const pendWaste = syncStore.pendingStorageValue(KEY_WASTE_LOG);
      if (pendWaste) setWasteLog(JSON.parse(pendWaste));
      else {
        const r = await apiStorageGet(KEY_WASTE_LOG);
        if (r?.value) setWasteLog(JSON.parse(r.value));
      }
    } catch {
      // ignore
    }
    try {
      const pendAudit = syncStore.pendingStorageValue(KEY_AUDIT_LOG);
      if (pendAudit) setAuditLog(JSON.parse(pendAudit));
      else {
        const r = await apiStorageGet(KEY_AUDIT_LOG);
        if (r?.value) setAuditLog(JSON.parse(r.value));
      }
    } catch {
      // ignore
    }
    try {
      const pendHr = syncStore.pendingStorageValue(KEY_HR_DATA);
      if (pendHr) {
        const parsed = resolveHrState(JSON.parse(pendHr));
        cacheSet("hr:data", parsed);
        setHrData(parsed);
      } else {
        const r = await apiStorageGet(KEY_HR_DATA);
        if (r?.value) {
          const parsed = resolveHrState(JSON.parse(r.value));
          cacheSet("hr:data", parsed);
          setHrData(parsed);
        } else {
          const cachedHr = cacheGet("hr:data");
          if (cachedHr) setHrData(resolveHrState(cachedHr));
        }
      }
    } catch {
      const cachedHr = cacheGet("hr:data");
      if (cachedHr) setHrData(resolveHrState(cachedHr));
    }
    if (getFinancePermissions(identity?.role, identity?.financeAccess).canAccessFinance) {
      try {
        const pendFin = syncStore.pendingStorageValue(KEY_FINANCE_DATA);
        if (pendFin) {
          const parsed = resolveFinanceState(JSON.parse(pendFin));
          cacheSet(`finance:data:${identity.role}:${identity.location}`, parsed);
          setFinanceData(parsed);
        } else {
          const r = await apiStorageGet(KEY_FINANCE_DATA);
          if (r?.value) {
            const parsed = resolveFinanceState(JSON.parse(r.value));
            cacheSet(`finance:data:${identity.role}:${identity.location}`, parsed);
            setFinanceData(parsed);
          } else {
            const cachedFin = cacheGet(`finance:data:${identity.role}:${identity.location}`);
            if (cachedFin) setFinanceData(resolveFinanceState(cachedFin));
          }
        }
      } catch {
        const cachedFin = cacheGet(`finance:data:${identity.role}:${identity.location}`);
        if (cachedFin) setFinanceData(resolveFinanceState(cachedFin));
      }
    } else {
      setFinanceData(resolveFinanceState(null));
    }
    try {
      const pendKey = syncStore.pendingStorageValue(KEY_INVENTORY(activeLocation));
      if (pendKey) {
        setInventory(JSON.parse(pendKey));
      } else {
        const r = await apiStorageGet(KEY_INVENTORY(activeLocation));
        let inv = r?.value ? JSON.parse(r.value) : [];
        if (
          r === null &&
          !failed &&
          !inv.length &&
          (isCEO || isBranchManager) &&
          !syncStore.pendingHasKey(KEY_INVENTORY(activeLocation))
        ) {
          inv = buildCatalog();
          syncStore.add({
            kind: "storage.set",
            payload: {
              key: KEY_INVENTORY(activeLocation),
              value: JSON.stringify(inv),
            },
            label: "ساخت فهرست اولیهٔ انبار",
          });
        }
        cacheSet("inv:" + activeLocation, inv);
        setInventory(inv);
        pruneDrafts(inv);
      }
    } catch (e: any) {
      if (e.message !== "not_found") {
        const c = cacheGet("inv:" + activeLocation);
        if (c) setInventory(c);
        if (e.status === 0 || e.status >= 500) failed = true;
      }
    }
    try {
      const pendKey = syncStore.pendingSuggestions(activeLocation);
      if (pendKey) setSuggestions(pendKey);
      else {
        const r = await apiStorageGet(KEY_SUGGESTIONS(activeLocation));
        const s = r?.value ? JSON.parse(r.value) : [];
        cacheSet("sug:" + activeLocation, s);
        setSuggestions(s);
      }
    } catch (e: any) {
      if (e.message !== "not_found") {
        const c = cacheGet("sug:" + activeLocation);
        if (c) setSuggestions(c);
      }
    }
    if (isCEO || isBranchManager) {
      try {
        setUsers(await apiUsers());
      } catch {
        // ignore
      }
    }
    try {
      const r = await apiStorageGet(KEY_SMS_SETTINGS);
      const s = r?.value ? JSON.parse(r.value) : null;
      setSmsSettings(s);
    } catch {
      // ignore
    }
    try {
      setSmsStatus(await apiSmsStatus());
    } catch {
      // ignore
    }
    if (isCEO || isBranchManager) {
      try {
        const d = await apiSmsLog();
        setSmsLog(d.log || []);
      } catch {
        // ignore
      }
    }
    failRef.current = failed ? failRef.current + 1 : 0;
    const persistent = failRef.current >= 2;
    setUsedCache(persistent);
    setLoadError(
      persistent && !syncStore.get().online
        ? "اتصال به سرور برقرار نشد؛ دادهٔ ذخیره‌شده روی دستگاه نمایش داده می‌شود."
        : ""
    );
    setHasLoaded(true);
    setLoading(false);
  }, [identity, activeLocation, hasLoaded, isCEO, isBranchManager]);

  useEffect(() => {
    (async () => {
      try {
        const pub = await apiPublicBrand();
        if (pub?.brandConfig) {
          setBrandConfig({ ...DEFAULT_BRAND_CONFIG, ...pub.brandConfig });
        }
        if (typeof pub?.demoMode === "boolean") {
          setDemoMode(pub.demoMode);
        }
      } catch {
        // fallback to defaults
      }
      if (!getAuthToken()) {
        setChecking(false);
        return;
      }
      try {
        setIdentity(await apiMe());
      } catch {
        setAuthToken("");
      } finally {
        setChecking(false);
      }
    })();
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!identity) return;
    const t = setInterval(load, POLL_INTERVAL_MS);
    return () => clearInterval(t);
  }, [identity, load]);

  const prevOps = useRef(sync.ops.length);
  useEffect(() => {
    const p = prevOps.current;
    prevOps.current = sync.ops.length;
    if (p > 0 && sync.ops.length === 0) load();
  }, [sync.ops.length, load]);

  const logout = () => {
    setAuthToken("");
    setIdentity(null);
    setHasLoaded(false);
    setQtyDrafts({});
  };

  const showTransientToast = useCallback((msg: string) => {
    setDemoToast(msg);
    setTimeout(() => {
      setDemoToast((curr) => (curr === msg ? "" : curr));
    }, 3200);
  }, []);

  const switchRoleQuick = async (
    loc: string,
    rl: string,
    cd: string,
    label?: string
  ) => {
    if (switchingCode) return;
    setSwitchingCode(cd);
    try {
      const u = await apiLogin(cd, "123456", rl, loc);
      setIdentity(u);
      setHasLoaded(false);
      setQtyDrafts({});
      if (rl === "cashier" && department === "hr") {
        setDepartment("portal");
      }
      if (rl === "staff" && department === "finance") {
        setDepartment("portal");
      }
      if (label) {
        showTransientToast(`نقش فعال به «${label}» تغییر یافت.`);
      }
    } catch {
      showTransientToast("تغییر نقش انجام نشد. اتصال اینترنت را بررسی کنید.");
    } finally {
      setSwitchingCode("");
    }
  };

  const handleResetDemoData = async () => {
    if (resettingDemo) return;
    setResettingDemo(true);
    try {
      await apiDemoReset();
      try {
        Object.keys(localStorage)
          .filter((k) => k.startsWith(CACHE_PREFIX) || k === SYNC_QUEUE_KEY)
          .forEach((k) => localStorage.removeItem(k));
      } catch {
        // ignore
      }
      setQtyDrafts({});
      setConfirmDemoReset(false);
      setBrandConfig(DEMO_BRAND_CONFIG);
      setHasLoaded(false);
      await load();
      showTransientToast("داده‌های نمونه به حالت اولیه بازگردانده شدند.");
    } catch {
      showTransientToast("بازنشانی داده‌های نمونه با خطا مواجه شد.");
    } finally {
      setResettingDemo(false);
    }
  };

  const queueQty = useCallback(
    (itemId: string, quantity: number) => {
      setQtyDrafts((d) => ({ ...d, [String(itemId)]: quantity }));
      qtyBuffer.current.set(String(itemId), quantity);
      if (qtyTimer.current) clearTimeout(qtyTimer.current);
      qtyTimer.current = setTimeout(() => {
        const items = [...qtyBuffer.current.entries()].map(([id, quantity]) => ({
          id,
          quantity,
        }));
        qtyBuffer.current.clear();
        if (!items.length) return;
        const ids = new Set(items.map((i) => i.id));
        const ops = syncStore
          .get()
          .ops.filter(
            (o: any) =>
              o.kind === "inv.quantities" &&
              o.payload.loc === activeLocation &&
              o.payload.items.every((x: any) => ids.has(String(x.id)))
          );
        ops.forEach((o: any) => syncStore.dropOp(o.opId));
        syncStore.add({
          kind: "inv.quantities",
          payload: { loc: activeLocation, items },
          label: `تعداد ${items.length} قلم`,
        });
      }, 500);
    },
    [activeLocation]
  );

  const clearLocalInventoryCache = useCallback(async () => {
    const ops = syncStore.get().ops || [];
    ops
      .filter(
        (o: any) =>
          o.kind === "inv.quantities" ||
          (o.kind === "storage.set" && String(o.payload?.key || "").startsWith("boteh-inventory-items"))
      )
      .forEach((o: any) => syncStore.dropOp(o.opId));
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith(CACHE_PREFIX + "inv:"))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore
    }
    setQtyDrafts({});
    await load();
  }, [load]);

  const queueFull = async (next: any[], label?: string) => {
    syncStore.add({
      kind: "storage.set",
      payload: { key: KEY_INVENTORY(activeLocation), value: JSON.stringify(next) },
      label: label || "ویرایش انبار",
    });
    setInventory(next);
  };

  const saveCatalogMeta = (nextCategories: string[], nextUnits: string[]) => {
    const next = { categories: nextCategories, units: nextUnits };
    setCatalogMeta(next);
    syncStore.add({
      kind: "storage.set",
      payload: { key: KEY_CATALOG_META, value: JSON.stringify(next) },
      label: "به‌روزرسانی دسته‌ها و واحدها",
    });
  };

  const saveBrandConfig = (nextBrand: BrandConfig) => {
    setBrandConfig(nextBrand);
    Object.assign(LOCATIONS, nextBrand.locations || {});
    syncStore.add({
      kind: "storage.set",
      payload: { key: KEY_BRAND_CONFIG, value: JSON.stringify(nextBrand) },
      label: "شخصی‌سازی برند و شعبه‌ها",
    });
  };

  const saveHrData = (nextHr: HrStateData, label?: string) => {
    setHrData(nextHr);
    cacheSet("hr:data", nextHr);
    syncStore.add({
      kind: "storage.set",
      payload: { key: KEY_HR_DATA, value: JSON.stringify(nextHr) },
      label: label || "به‌روزرسانی منابع انسانی و KPI",
    });
  };

  const saveFinanceData = (nextFin: FinanceStateData, label?: string) => {
    setFinanceData(nextFin);
    if (identity) {
      cacheSet(`finance:data:${identity.role}:${identity.location}`, nextFin);
    }
    syncStore.add({
      kind: "storage.set",
      payload: { key: KEY_FINANCE_DATA, value: JSON.stringify(nextFin) },
      label: label || "به‌روزرسانی اطلاعات مالی و صندوق",
    });
  };

  const syncInvoiceToInventory = async (
    targetLocation: string,
    linkedItems: InvoiceLinkedItem[],
    invoiceLabel: string
  ) => {
    if (!linkedItems.length) return;
    const loc = targetLocation === "all" ? "central" : targetLocation;
    const key = KEY_INVENTORY(loc);
    try {
      let baseItems: any[] = [];
      if (loc === activeLocation && liveInventory.length) {
        baseItems = liveInventory;
      } else {
        const pend = syncStore.pendingStorageValue(key);
        if (pend) {
          baseItems = JSON.parse(pend);
        } else {
          const r = await apiStorageGet(key);
          baseItems = r?.value ? JSON.parse(r.value) : [];
        }
      }
      if (!Array.isArray(baseItems) || !baseItems.length) return;
      const byId = new Map(linkedItems.map((li) => [String(li.itemId), li]));
      let touched = 0;
      const updated = baseItems.map((it) => {
        const match = byId.get(String(it.id));
        if (!match) return it;
        touched += 1;
        return {
          ...it,
          quantity: Math.max(0, (Number(it.quantity) || 0) + (Number(match.quantity) || 0)),
          ...(Number(match.unitPrice) > 0 ? { unitPrice: Number(match.unitPrice) } : {}),
        };
      });
      if (!touched) return;
      if (loc === activeLocation) {
        setInventory(updated);
      }
      syncStore.add({
        kind: "storage.set",
        payload: { key, value: JSON.stringify(updated) },
        label: `افزایش موجودی انبار از ${invoiceLabel} (${touched} قلم)`,
      });
      recordAudit(
        "item_edit",
        `همگام‌سازی ${invoiceLabel} با انبار ${(brandConfig.locations || LOCATIONS)[loc] || loc} (${touched} قلم)`
      );
    } catch {
      // ignore if target branch inventory not yet initialized
    }
  };

  const estimatedMonthlyPayroll = useMemo(() => {
    if (livePayrollTotal !== null) return livePayrollTotal;
    try {
      const rawSettings = localStorage.getItem("boteh-hr-payroll-settings-v1");
      const rawOverrides = localStorage.getItem("boteh-hr-payroll-overrides-v1");
      const settings = resolvePayrollSettings(rawSettings ? JSON.parse(rawSettings) : null);
      const overrides = rawOverrides ? JSON.parse(rawOverrides) : {};
      return computePayrollDrafts(hrData, settings, overrides).totalNetPayable;
    } catch {
      return computePayrollDrafts(hrData).totalNetPayable;
    }
  }, [hrData, livePayrollTotal]);

  const recordWaste = (entry: WasteEntry) => {
    const next = [entry, ...wasteLog].slice(0, 300);
    setWasteLog(next);
    syncStore.add({
      kind: "storage.set",
      payload: { key: KEY_WASTE_LOG, value: JSON.stringify(next) },
      label: `ثبت ضایعات ${entry.itemName}`,
    });
  };

  const recordAudit = (
    action: AuditEntry["action"],
    label: string
  ) => {
    const entry: AuditEntry = {
      id: uid(),
      at: nowLabel(),
      atMs: Date.now(),
      location: activeLocation,
      locationLabel: (brandConfig.locations || LOCATIONS)[activeLocation] || LOCATIONS[activeLocation],
      action,
      label,
      summary: label,
      by: identity?.name || "",
    };
    const next = [entry, ...auditLog].slice(0, 300);
    setAuditLog(next);
    syncStore.add({
      kind: "storage.set",
      payload: { key: KEY_AUDIT_LOG, value: JSON.stringify(next) },
      label: entry.label,
    });
  };

  const queueSuggestions = async (next: any[]) => {
    syncStore.add({
      kind: "storage.set",
      payload: { key: KEY_SUGGESTIONS(activeLocation), value: JSON.stringify(next) },
      label: "پیشنهاد سفارش",
    });
    setSuggestions(next);
  };

  const createOrder = (lines: any[]) => {
    const ts = nowLabel();
    const order = {
      id: "local-" + uid(),
      clientId: uid(),
      sourceLocation: activeLocation,
      sourceLabel: (brandConfig.locations || LOCATIONS)[activeLocation] || LOCATIONS[activeLocation],
      requestedBy: identity.name,
      createdAt: ts,
      createdAtMs: Date.now(),
      status: "در انتظار بررسی",
      items: lines,
      history: [{ status: "ثبت شد", at: ts, by: identity.name }],
    };
    syncStore.add({
      kind: "order.create",
      payload: {
        clientId: order.clientId,
        sourceLocation: order.sourceLocation,
        items: lines,
        order,
      },
      label: `ثبت سفارش ${orderCode(order.id)}`,
    });
    setSuggestions([]);
    syncStore.add({
      kind: "storage.set",
      payload: { key: KEY_SUGGESTIONS(activeLocation), value: JSON.stringify([]) },
      label: "خالی کردن پیشنهادها",
    });
  };

  const orderAction = (
    id: string,
    action: string,
    extra?: { items?: any[]; note?: string }
  ) => {
    syncStore.add({
      kind: "order.action",
      payload: { id, action, ...(extra || {}) },
      label: `تغییر وضعیت سفارش ${orderCode(id)}`,
    });
  };

  const saveSmsSettings = (next: any) => {
    syncStore.add({
      kind: "storage.set",
      payload: { key: KEY_SMS_SETTINGS, value: JSON.stringify(next) },
      label: "تنظیمات پیامک",
    });
    setSmsSettings(next);
  };

  const [smsRetryMsg, setSmsRetryMsg] = useState("");
  const retrySms = async (entry: any) => {
    setSmsRetryMsg("");
    try {
      const cleanKind = String(entry.kind || "manual").replace(/^auto:/, "");
      await apiSmsSend({
        to: entry.to,
        message: entry.message,
        kind: cleanKind,
        orderId: entry.orderId || null,
        location: identity.location,
      });
      setSmsRetryMsg("پیامک دوباره با پترن خدماتی فرستاده شد.");
      try {
        const d = await apiSmsLog();
        setSmsLog(d.log || []);
      } catch {
        // ignore
      }
    } catch (e: any) {
      setSmsRetryMsg("تلاش مجدد ناموفق بود: " + (e.message || ""));
    }
    setTimeout(() => setSmsRetryMsg(""), 6000);
  };

  const liveInventory = useMemo(() => {
    const m = syncStore.pendingQtyMap(activeLocation);
    const hasDrafts = Object.keys(qtyDrafts).length > 0;
    if (!m.size && !hasDrafts) return inventory;
    return inventory.map((it) => {
      const k = String(it.id);
      if (qtyDrafts[k] !== undefined) return { ...it, quantity: qtyDrafts[k] };
      if (m.has(k)) return { ...it, quantity: m.get(k) };
      return it;
    });
  }, [inventory, sync.ops, activeLocation, qtyDrafts]);

  const draftedIds = useMemo(() => new Set(Object.keys(qtyDrafts)), [qtyDrafts]);

  const liveOrders = useMemo(() => {
    const statuses = syncStore.pendingStatusMap();
    const base = orders.map((o) => {
      const a = statuses.get(o.id);
      return a
        ? {
            ...o,
            status: ACTION_TO_STATUS[a],
            history: [
              ...(o.history || []),
              { status: ACTION_TO_STATUS[a], at: "ثبت‌نشده", by: identity?.name || "" },
            ],
          }
        : o;
    });
    const locals = syncStore
      .pendingNewOrders()
      .filter((l) => !base.some((o) => o.clientId && o.clientId === l.clientId));
    const list = [...locals, ...base];
    if (isCEO || identity?.location === "central" || identity?.location === "warehouse")
      return list;
    return list.filter((o) => o.sourceLocation === identity?.location);
  }, [orders, sync.ops, identity, isCEO]);

  const low = liveInventory.filter((i) => Number(i.quantity) <= Number(i.minThreshold));
  const pendingOrdersCount = liveOrders.filter((o) => o.status !== "دریافت شد").length;

  const activeLocationsMap = brandConfig?.locations || LOCATIONS;
  const activeFeatures = useMemo(() => resolveBrandFeatures(brandConfig), [brandConfig]);
  const canAccessFinanceDept =
    activeFeatures.showFinanceDepartment !== false &&
    getFinancePermissions(identity?.role, identity?.financeAccess).canAccessFinance;
  const activeLogoUrl = brandConfig?.logoDataUrl || LOGO_URL;

  const tabs = [
    { id: "inventory", label: "انبار" },
    { id: "orders", label: "سفارش‌های مرکزی" },
    ...((isCEO || isBranchManager) && activeFeatures.showReportsTab
      ? [{ id: "reports", label: "گزارش‌ها و ضایعات" }]
      : []),
    ...(isCEO || isBranchManager ? [{ id: "users", label: "کاربران" }] : []),
    ...(isCEO || isBranchManager ? [{ id: "settings", label: "تنظیمات و برند" }] : []),
    ...(SHOW_DEV_TOOLS ? [{ id: "liara", label: "فایل‌های استقرار" }] : []),
  ];

  if (checking)
    return (
      <div
        className={`min-h-screen flex items-center justify-center bg-[#EAF6F3] text-sm text-gray-500 ${
          darkMode ? "boteh-dark" : ""
        }`}
      >
        <ThemeStyleInjector brandConfig={brandConfig} darkMode={darkMode} />
        در حال بررسی ورود…
      </div>
    );
  if (!identity)
    return (
      <>
        <ThemeStyleInjector brandConfig={brandConfig} darkMode={darkMode} />
        <Login
          onLogin={setIdentity}
          brandConfig={brandConfig}
          darkMode={darkMode}
          demoMode={demoMode}
        />
      </>
    );
  const isBranch = identity.location.startsWith("branch");

  return (
    <div
      className={`min-h-screen bg-[#EAF6F3] transition-colors ${
        darkMode ? "boteh-dark" : ""
      }`}
      dir="rtl"
    >
      <ThemeStyleInjector brandConfig={brandConfig} darkMode={darkMode} />
      {demoToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm z-50 bg-[#002D1E] text-white text-xs font-medium px-4 py-3 rounded-xl shadow-lg border border-white/15 flex items-center justify-between gap-3"
        >
          <span>{demoToast}</span>
          <button
            type="button"
            onClick={() => setDemoToast("")}
            aria-label="بستن اعلان"
            className="text-white/75 hover:text-white shrink-0"
          >
            <X size={14} />
          </button>
        </div>
      )}
      <header className="sticky top-0 z-20 bg-[#EAF6F3]/95 backdrop-blur border-b border-[#DCE6D3]">
        {demoMode && (
          <div className="bg-[#002D1E] text-white px-2.5 sm:px-4 py-1.5 text-[11px]">
            <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0 py-0.5">
                <span className="text-white/70 whitespace-nowrap shrink-0 ml-1 hidden sm:inline">
                  تغییر نقش:
                </span>
                {DEMO_ROLE_PROFILES.map((p) => {
                  const isCurrent = identity.code === p.code;
                  const isSwitching = switchingCode === p.code;
                  return (
                    <button
                      key={p.code}
                      type="button"
                      disabled={Boolean(switchingCode)}
                      onClick={() =>
                        switchRoleQuick(p.location, p.role, p.code, p.shortLabel)
                      }
                      className={`px-2.5 py-1 rounded-lg whitespace-nowrap shrink-0 transition-colors min-h-[30px] ${
                        isCurrent
                          ? "bg-[#3F7D4C] text-white font-semibold"
                          : "bg-white/10 text-white/90 hover:bg-white/20"
                      }`}
                    >
                      {isSwitching ? "…" : p.shortLabel}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {!confirmDemoReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDemoReset(true)}
                    title="بازگردانی تمام اطلاعات نمونه به حالت اولیه"
                    className="inline-flex items-center gap-1 bg-white/10 hover:bg-white/20 text-white px-2.5 py-1 rounded-lg whitespace-nowrap shrink-0 min-h-[30px] transition-colors"
                  >
                    <RefreshCw size={11} className="shrink-0" />
                    <span className="hidden sm:inline">بازنشانی دمو</span>
                    <span className="sm:hidden">بازنشانی</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1 bg-white/15 px-2 py-0.5 rounded-lg whitespace-nowrap shrink-0">
                    <span className="text-[10px] hidden sm:inline">بازنشانی شود؟</span>
                    <button
                      type="button"
                      disabled={resettingDemo}
                      onClick={handleResetDemoData}
                      className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-2 py-0.5 rounded text-[10px]"
                    >
                      {resettingDemo ? "…" : "تأیید"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDemoReset(false)}
                      className="bg-white/15 hover:bg-white/25 text-white px-1.5 py-0.5 rounded text-[10px]"
                    >
                      انصراف
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* هدر موبایل و صفحه پیشخوان (در دسکتاپ داخل ۳ دپارتمان، سایدبار راست جایگزین می‌شود) */}
        <div
          className={`mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between gap-2 ${
            department === "portal"
              ? "max-w-3xl lg:max-w-7xl lg:px-6"
              : "max-w-3xl lg:hidden"
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <div className="text-right min-w-0">
              <div className="text-xs sm:text-sm font-semibold text-[#002D1E] truncate max-w-[115px] sm:max-w-none">{identity.name}</div>
              <div className="text-[10px] sm:text-[11px] text-gray-500 truncate">
                {ROLE_LABELS[identity.role]}
                {isCEO ? "" : ` · ${activeLocationsMap[identity.location] || ""}`}
              </div>
            </div>
            <button
              onClick={load}
              aria-label="به‌روزرسانی اطلاعات"
              title="به‌روزرسانی اطلاعات"
              className="p-2 rounded-lg bg-white border border-[#DCE6D3] shrink-0"
            >
              <RefreshCw size={14} />
            </button>
            <button
              type="button"
              onClick={() => toggleDarkMode(!darkMode)}
              aria-label={darkMode ? "تغییر به حالت روز" : "تغییر به حالت شب"}
              title={darkMode ? "حالت روز (روشن)" : "حالت شب (دارک مود)"}
              className="p-2 rounded-lg bg-white border border-[#DCE6D3] text-[#002D1E] shrink-0"
            >
              {darkMode ? <Sun size={14} className="text-amber-400" /> : <Moon size={14} />}
            </button>
            {department !== "portal" && (
              <button
                type="button"
                onClick={() => setDepartment("portal")}
                aria-label="تغییر دپارتمان کاری"
                title="بازگشت به پیشخوان و انتخاب بخش"
                className="px-2 sm:px-2.5 py-1.5 rounded-lg bg-[#002D1E] text-white border border-[#002D1E] text-[11px] font-bold flex items-center gap-1 shadow-2xs shrink-0"
              >
                <Building2 size={13} />
                <span>بخش‌ها</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton compact className="hidden sm:inline-flex" />
            <div className="text-lg sm:text-xl text-[#002D1E]" style={{ fontFamily: "Lalezar" }}>
              {brandConfig.brandName || "تراز"}
            </div>
            <img
              src={activeLogoUrl}
              alt={`لوگوی ${brandConfig.brandName || "تراز"}`}
              className="boteh-logo-img w-8 h-8 sm:w-9 sm:h-9 object-contain rounded-lg"
            />
            <button
              onClick={logout}
              aria-label="خروج از حساب"
              className="p-2 rounded-lg bg-white border border-[#DCE6D3]"
            >
              <LogOut size={14} />
            </button>
          </div>
        </div>

        {/* تب‌های افقی موبایل (در دسکتاپ به سایدبار حرفه‌ای سمت راست منتقل شده‌اند) */}
        {(department === "inventory" ||
          (activeFeatures.showHrDepartment === false &&
            activeFeatures.showFinanceDepartment === false)) && (
          <div className="lg:hidden max-w-3xl mx-auto px-4 pb-2 flex gap-1.5 overflow-x-auto no-scrollbar">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`shrink-0 flex-1 py-2 px-2.5 rounded-lg text-xs border whitespace-nowrap ${
                  tab === t.id
                    ? "bg-[#002D1E] text-white border-[#002D1E]"
                    : "bg-white text-[#445140] border-[#DCE6D3]"
                }`}
              >
                {t.label}
                {t.id === "inventory" && low.length ? (
                  <span className="mr-1 inline-flex w-4 h-4 items-center justify-center rounded-full bg-orange-600 text-white text-[9px] tabular-nums">
                    {low.length}
                  </span>
                ) : null}
                {t.id === "orders" && pendingOrdersCount ? (
                  <span className="mr-1 inline-flex w-4 h-4 items-center justify-center rounded-full bg-orange-600 text-white text-[9px] tabular-nums">
                    {pendingOrdersCount}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        )}
      </header>

      <main className="mx-auto px-3 sm:px-4 py-4 max-w-3xl lg:max-w-7xl lg:px-6 lg:py-5">
        <SyncBar
          sync={sync}
          isBasement={isBranch}
          loadError={loadError}
          usedCache={usedCache}
        />
        {department === "portal" &&
        (activeFeatures.showHrDepartment !== false ||
          activeFeatures.showFinanceDepartment !== false) ? (
          <ExecutiveDashboard
            brandName={brandConfig.brandName || "تراز"}
            identity={identity}
            inventory={liveInventory}
            orders={liveOrders}
            wasteLog={wasteLog}
            hrData={hrData}
            financeData={financeData}
            locationsMap={activeLocationsMap}
            showHrDepartment={activeFeatures.showHrDepartment !== false}
            showFinanceDepartment={canAccessFinanceDept}
            onEnterInventory={(targetTab) => {
              if (targetTab) setTab(targetTab);
              setDepartment("inventory");
            }}
            onEnterHr={(targetTab) => {
              setHrInitialTab(
                (targetTab as
                  | "schedule"
                  | "checklist"
                  | "dossiers"
                  | "kpi"
                  | "payroll"
                  | "culture") || "schedule"
              );
              setDepartment("hr");
            }}
            onEnterFinance={(targetTab) => {
              if (!canAccessFinanceDept) return;
              setFinanceInitialTab(targetTab || "closing");
              setDepartment("finance");
            }}
          />
        ) : department === "hr" && activeFeatures.showHrDepartment !== false ? (
          <HrDepartment
            hrData={hrData}
            onSaveHrData={saveHrData}
            identity={identity}
            activeLocation={activeLocation}
            brandName={brandConfig.brandName || "تراز"}
            tagline={brandConfig.tagline}
            logoUrl={activeLogoUrl}
            roleLabel={ROLE_LABELS[identity.role] || identity.role}
            darkMode={darkMode}
            onToggleDarkMode={() => toggleDarkMode(!darkMode)}
            onRefresh={load}
            onLogout={logout}
            showFinanceDepartment={canAccessFinanceDept}
            onGoDepartment={(dept) => {
              if (dept === "finance" && !canAccessFinanceDept) return;
              setDepartment(dept);
            }}
            onOpenFinancePayroll={() => {
              if (!canAccessFinanceDept) return;
              setFinanceInitialTab("payroll");
              setDepartment("finance");
            }}
            onPayrollTotalChange={setLivePayrollTotal}
            initialSubTab={hrInitialTab}
            auditLog={auditLog}
            wasteLog={wasteLog}
            systemUsers={users}
            onCreateSystemUser={async (payload: any) => {
              await apiCreateUser(payload);
              try {
                setUsers(await apiUsers());
              } catch {
                // ignore
              }
            }}
          />
        ) : department === "finance" && canAccessFinanceDept ? (
          <FinanceDepartment
            financeData={financeData}
            onSaveFinanceData={saveFinanceData}
            onSyncInvoiceToInventory={syncInvoiceToInventory}
            estimatedMonthlyPayroll={estimatedMonthlyPayroll}
            hrData={hrData}
            systemUsers={users}
            onUpdateUserFinanceAccess={
              isCEO
                ? async (userId, access) => {
                    await apiEditUser(userId, { financeAccess: access });
                    setUsers(await apiUsers());
                  }
                : undefined
            }
            onPayrollTotalChange={setLivePayrollTotal}
            inventory={liveInventory}
            orders={liveOrders}
            wasteLog={wasteLog}
            identity={identity}
            roleLabel={ROLE_LABELS[identity.role] || identity.role}
            locationsMap={activeLocationsMap}
            brandName={brandConfig.brandName || "تراز"}
            tagline={brandConfig.tagline}
            logoUrl={activeLogoUrl}
            darkMode={darkMode}
            onToggleDarkMode={() => toggleDarkMode(!darkMode)}
            onRefresh={load}
            onLogout={logout}
            onGoDepartment={(dept) => setDepartment(dept)}
            initialTab={financeInitialTab}
          />
        ) : (
          <div className="lg:flex lg:items-start lg:gap-5">
            <DesktopSidebar
              brandName={brandConfig.brandName || "تراز"}
              tagline={brandConfig.tagline}
              logoUrl={activeLogoUrl}
              identity={identity}
              roleLabel={ROLE_LABELS[identity.role] || identity.role}
              isCEO={isCEO}
              isBranch={isBranch}
              locationsMap={activeLocationsMap}
              viewLocation={viewLocation}
              onChangeViewLocation={setViewLocation}
              tabs={tabs}
              activeTab={tab}
              onSelectTab={setTab}
              totalItemsCount={liveInventory.length}
              lowStockCount={low.length}
              pendingOrdersCount={pendingOrdersCount}
              darkMode={darkMode}
              onToggleDarkMode={() => toggleDarkMode(!darkMode)}
              onRefresh={load}
              onLogout={logout}
              showHrDepartment={activeFeatures.showHrDepartment !== false}
              showFinanceDepartment={canAccessFinanceDept}
              onGoDepartment={(dept) => {
                if (dept === "finance" && !canAccessFinanceDept) return;
                setDepartment(dept);
              }}
              onQuickNewOrder={() => {
                setOrdersMode("new");
                setTab("orders");
              }}
            />
            <div className="flex-1 min-w-0">
            {isCEO && (tab === "inventory" || tab === "reports") && (
              <div className="lg:hidden mb-2.5 bg-white border border-[#DCE6D3] rounded-xl px-3 py-2 flex items-center justify-between gap-2.5">
                <span className="text-xs font-medium text-[#6E7D66] whitespace-nowrap shrink-0">
                  شعبه فعال:
                </span>
                <select
                  value={viewLocation}
                  onChange={(e) => setViewLocation(e.target.value)}
                  aria-label="انتخاب شعبه فعال"
                  className="flex-1 min-w-0 border border-[#DCE6D3] rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#002D1E] bg-[#F7FBF4]"
                >
                  {Object.entries(activeLocationsMap).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {isBranch && tab === "inventory" && (
              <div className="lg:hidden mb-3">
                <button
                  onClick={() => {
                    setOrdersMode("new");
                    setTab("orders");
                  }}
                  className="w-full flex items-center justify-center gap-2 bg-[#002D1E] text-white rounded-xl py-3 text-sm font-semibold"
                >
                  <Building2 size={16} /> سفارش از شعبه مرکزی
                </button>
              </div>
            )}
            {loading ? (
              <div className="text-center py-12 text-sm text-gray-500">در حال بارگذاری…</div>
            ) : tab === "inventory" ? (
              <>
                {isCEO &&
                  liveInventory.length > 0 &&
                  liveInventory.every((i) => Number(i.quantity) === 0) && (
                    <div className="mb-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-bold">
                          <Database size={15} className="shrink-0 text-amber-700" />
                          <span>
                            موجودی «{activeLocationsMap[activeLocation] || activeLocation}» صفر است
                          </span>
                        </div>
                        <SectionHelpPopover
                          title="بررسی موجودی صفر"
                          size="sm"
                          tips={[
                            "اگر داده‌های قبلی روی دیتابیس دیگری ثبت شده یا کش مرورگر قدیمی است، از بخش مدیریت دیتابیس در تنظیمات می‌توانید وضعیت را بررسی و بازیابی کنید.",
                          ]}
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setTab("settings")}
                          className="px-3 py-1.5 rounded-xl bg-[#002D1E] text-white text-xs font-semibold"
                        >
                          بررسی دیتابیس در تنظیمات
                        </button>
                      </div>
                    </div>
                  )}
                <Inventory
                  inventory={liveInventory}
                  categories={catalogMeta.categories}
                  units={catalogMeta.units}
                  identity={identity}
                  activeLocation={activeLocation}
                  sync={sync}
                  draftedIds={draftedIds}
                  suggestions={suggestions}
                  orders={liveOrders}
                  wasteLog={wasteLog}
                  features={activeFeatures}
                  onQty={queueQty}
                  onSaveFull={queueFull}
                  onSaveSuggestions={queueSuggestions}
                  onSaveCatalogMeta={saveCatalogMeta}
                  onRecordWaste={recordWaste}
                  onRecordAudit={recordAudit}
                />
              </>
            ) : tab === "orders" ? (
              <Orders
                orders={liveOrders}
                inventory={liveInventory}
                categories={catalogMeta.categories}
                identity={identity}
                activeLocation={activeLocation}
                brandName={brandConfig.brandName || "تراز"}
                logoUrl={activeLogoUrl}
                features={activeFeatures}
                suggestions={suggestions}
                onSaveSuggestions={queueSuggestions}
                onCreate={createOrder}
                onAction={orderAction}
                onAskSms={(order, kind) => setSmsFor({ order, kind })}
                mode={ordersMode}
                setMode={setOrdersMode}
              />
            ) : tab === "reports" ? (
              <ReportsPanel
                inventory={liveInventory}
                orders={liveOrders}
                wasteLog={wasteLog}
                auditLog={auditLog}
                activeLocation={activeLocation}
              />
            ) : tab === "users" ? (
              <Users
                users={users}
                identity={identity}
                onRefresh={async () => {
                  try {
                    setUsers(await apiUsers());
                  } catch {
                    // ignore
                  }
                }}
              />
            ) : tab === "liara" ? (
              <LiaraExportPanel />
            ) : (
              <div className="space-y-3">
                {smsRetryMsg && (
                  <div className="text-xs bg-white border border-[#DCE6D3] rounded-xl p-2.5">
                    {smsRetryMsg}
                  </div>
                )}
                <SmsSettings
                  settings={smsSettings}
                  status={smsStatus}
                  identity={identity}
                  log={smsLog}
                  brandConfig={brandConfig}
                  darkMode={darkMode}
                  onToggleDarkMode={toggleDarkMode}
                  onSave={saveSmsSettings}
                  onSaveBrandConfig={saveBrandConfig}
                  onReloadLog={async () => {
                    try {
                      const d = await apiSmsLog();
                      setSmsLog(d.log || []);
                    } catch {
                      // ignore
                    }
                  }}
                  onTest={() => setSmsFor({ order: null, kind: "manual" })}
                  onRetry={retrySms}
                />
                {isCEO && (
                  <DbRecoveryPanel
                    locationsMap={activeLocationsMap}
                    fetchDiagnostics={apiAdminDbDiagnostics}
                    recoverInventory={apiAdminDbRecover}
                    exportFullBackup={apiAdminDbExport}
                    importFullBackup={apiAdminDbImport}
                    previewMongoMigration={apiAdminMongoPreview}
                    importFromMongo={apiAdminMongoImport}
                    onClearBrowserCache={clearLocalInventoryCache}
                    onRecovered={load}
                  />
                )}
              </div>
            )}
            </div>
          </div>
        )}
      </main>
      {smsFor && (
        <SmsModal
          order={smsFor.order}
          identity={identity}
          defaultKind={smsFor.kind}
          onClose={() => setSmsFor(null)}
        />
      )}
    </div>
  );
}
