import React, { useCallback, useEffect, useState } from "react";
import {
  Database,
  RefreshCw,
  RotateCcw,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Unlock,
  ShieldAlert,
} from "lucide-react";
import { SettingsAccordion } from "./SettingsAccordion";

export interface InventoryKeyDiagnostic {
  key: string;
  location: string;
  totalItems: number;
  nonZeroItems: number;
  totalQuantity: number;
  updatedAt: number;
  isBackup?: boolean;
  isLegacy?: boolean;
}

export interface OtherDbCollectionDiagnostic {
  dbName: string;
  collection: string;
  docsCount: number;
  inventoryKeys: InventoryKeyDiagnostic[];
  nonZeroInventoryItems: number;
  hasUsers: boolean;
  hasOrders: boolean;
  isActive?: boolean;
}

export interface DbDiagnosticsResponse {
  ok: boolean;
  version?: string;
  dbName: string;
  uriDbName?: string | null;
  collection: string;
  storageMode?: string;
  documentsCount: number;
  ordersCount?: number;
  inventoryKeys: InventoryKeyDiagnostic[];
  databases: OtherDbCollectionDiagnostic[];
  error?: string;
}

interface DbRecoveryPanelProps {
  locationsMap: Record<string, string>;
  fetchDiagnostics: () => Promise<DbDiagnosticsResponse>;
  recoverInventory: (payload: {
    sourceDb: string;
    sourceCollection: string;
    sourceKey: string;
    targetLocation: string;
  }) => Promise<{ ok: boolean; restoredItems?: number; nonZeroItems?: number; error?: string }>;
  onClearBrowserCache: () => Promise<void>;
  onRecovered?: () => Promise<void>;
}

interface RecoverableSource {
  id: string;
  dbName: string;
  collection: string;
  key: string;
  location: string;
  totalItems: number;
  nonZeroItems: number;
  totalQuantity: number;
  updatedAt: number;
  reason: string;
}

const formatFaDate = (ts?: number) => {
  if (!ts) return "—";
  try {
    return new Date(ts).toLocaleString("fa-IR", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
};

export function DbRecoveryPanel({
  locationsMap,
  fetchDiagnostics,
  recoverInventory,
  onClearBrowserCache,
  onRecovered,
}: DbRecoveryPanelProps) {
  const [data, setData] = useState<DbDiagnosticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [targetBySource, setTargetBySource] = useState<Record<string, string>>({});

  // قفل محافظتی برای جلوگیری از تغییر ناخواسته در دیتابیس
  const [unlocked, setUnlocked] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<{
    src: RecoverableSource;
    targetLocation: string;
  } | null>(null);
  const [confirmCacheClear, setConfirmCacheClear] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);

  const loadDiagnostics = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetchDiagnostics();
      setData(res);
    } catch (e: any) {
      setError(
        e?.status === 404
          ? "نسخه جدید بک‌اند (v13.10) هنوز روی سرور مستقر نشده است."
          : "خواندن وضعیت دیتابیس ناموفق بود."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchDiagnostics]);

  useEffect(() => {
    loadDiagnostics();
  }, [loadDiagnostics]);

  const locLabel = (loc: string) => {
    if (!loc || loc === "legacy") return "کلید قدیمی (شعبه ۱)";
    return locationsMap[loc] || loc;
  };

  const executeRestore = async () => {
    if (!pendingRestore || !unlocked) return;
    const { src, targetLocation } = pendingRestore;
    setBusyKey(src.id);
    setStatusMsg("");
    setError("");
    try {
      const r = await recoverInventory({
        sourceDb: src.dbName,
        sourceCollection: src.collection,
        sourceKey: src.key,
        targetLocation,
      });
      if (r.ok) {
        setStatusMsg(
          `موجودی «${locLabel(targetLocation)}» با موفقیت بازیابی شد (${r.nonZeroItems ?? 0} قلم دارای موجودی از ${r.restoredItems ?? 0} قلم).`
        );
        setPendingRestore(null);
        setUnlocked(false);
        await loadDiagnostics();
        if (onRecovered) await onRecovered();
      } else {
        setError(r.error || "بازیابی انجام نشد.");
      }
    } catch (e: any) {
      setError(e?.message || "خطا هنگام بازیابی موجودی.");
    } finally {
      setBusyKey("");
    }
  };

  const executeClearCache = async () => {
    if (!unlocked) return;
    setClearingCache(true);
    setStatusMsg("");
    setError("");
    try {
      await onClearBrowserCache();
      setStatusMsg("کش محلی و صف قدیمی مرورگر پاک شد و اطلاعات تازه از سرور بارگذاری شد.");
      setConfirmCacheClear(false);
      setUnlocked(false);
    } catch {
      setError("پاک‌سازی کش مرورگر با خطا مواجه شد.");
    } finally {
      setClearingCache(false);
    }
  };

  const recoverableSources: RecoverableSource[] = [];
  if (data) {
    for (const k of data.inventoryKeys || []) {
      if ((k.isLegacy || k.isBackup) && k.nonZeroItems > 0) {
        recoverableSources.push({
          id: `${data.dbName}|${data.collection}|${k.key}`,
          dbName: data.dbName,
          collection: data.collection,
          key: k.key,
          location: k.isLegacy ? "branch1" : k.location,
          totalItems: k.totalItems,
          nonZeroItems: k.nonZeroItems,
          totalQuantity: k.totalQuantity,
          updatedAt: k.updatedAt,
          reason: k.isLegacy ? "کلید نسخهٔ قبلی" : "نسخهٔ پشتیبان خودکار",
        });
      }
    }
    for (const db of data.databases || []) {
      if (db.isActive) continue;
      for (const k of db.inventoryKeys || []) {
        if (k.nonZeroItems > 0) {
          recoverableSources.push({
            id: `${db.dbName}|${db.collection}|${k.key}`,
            dbName: db.dbName,
            collection: db.collection,
            key: k.key,
            location: k.location || "branch1",
            totalItems: k.totalItems,
            nonZeroItems: k.nonZeroItems,
            totalQuantity: k.totalQuantity,
            updatedAt: k.updatedAt,
            reason: `دیتابیس دیگر (${db.dbName})`,
          });
        }
      }
    }
  }

  const summaryText = data
    ? `${data.dbName} · ${data.documentsCount} سند${
        recoverableSources.length > 0 ? ` · ${recoverableSources.length} نسخه قابل بازیابی` : ""
      }`
    : loading
    ? "در حال بررسی اتصال…"
    : "بررسی وضعیت MongoDB و بازیابی موجودی";

  return (
    <SettingsAccordion
      id="db-recovery-panel"
      title="مدیریت و بازیابی دیتابیس"
      summary={summaryText}
      icon={<Database size={17} />}
      defaultOpen={false}
      sensitive
      locked={!unlocked}
      helpTitle="راهنمای بررسی و بازیابی دیتابیس"
      helpTips={[
        "وضعیت دیتابیس فعال و تعداد اقلام غیرصفر ثبت‌شده روی MongoDB را نمایش می‌دهد.",
        "برای جلوگیری از تغییر ناخواسته، بازیابی موجودی و پاک‌سازی کش مرورگر تا زمان باز کردن قفل و تأیید دومرحله‌ای غیرفعال است.",
        "اگر مرورگر کش یا صف همگام‌سازی قدیمی نگه داشته باشد، پاک‌سازی کش داده‌های تازه را از سرور می‌خواند.",
      ]}
      onToggleOpen={(isOpen) => {
        if (!isOpen) {
          setUnlocked(false);
          setPendingRestore(null);
          setConfirmCacheClear(false);
        }
      }}
    >
      {/* نوار کنترل اسکن + قفل محافظتی */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] p-3">
        <div className="flex items-center gap-2 min-w-0">
          {unlocked ? (
            <Unlock size={15} className="text-amber-700 shrink-0" />
          ) : (
            <Lock size={15} className="text-[#445140] shrink-0" />
          )}
          <span className="text-xs font-semibold text-[#002D1E]">
            {unlocked ? "قفل تغییرات حساس باز است" : "تغییرات حساس قفل است"}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={loadDiagnostics}
            disabled={loading}
            aria-label="اسکن مجدد دیتابیس"
            className="px-2.5 py-2 rounded-xl border border-[#DCE6D3] bg-white hover:bg-[#EAF6F3] text-xs font-medium text-[#002D1E] inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            <span>اسکن مجدد</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !unlocked;
              setUnlocked(next);
              if (!next) {
                setPendingRestore(null);
                setConfirmCacheClear(false);
              }
            }}
            className={`px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition ${
              unlocked
                ? "bg-amber-600 text-white hover:bg-amber-700"
                : "bg-[#002D1E] text-white hover:opacity-95"
            }`}
          >
            {unlocked ? <Lock size={13} /> : <Unlock size={13} />}
            <span>{unlocked ? "قفل مجدد" : "باز کردن قفل"}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 size={15} className="shrink-0 text-emerald-700" />
          <span>{statusMsg}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs text-amber-900 flex items-center gap-2">
          <AlertTriangle size={15} className="shrink-0 text-amber-700" />
          <span>{error}</span>
        </div>
      )}

      {data && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-2.5">
              <div className="text-[10px] text-[#6E7D66]">دیتابیس فعال</div>
              <div className="font-mono font-bold text-[#002D1E] mt-0.5 truncate tabular-nums">
                {data.dbName}
              </div>
            </div>
            <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-2.5">
              <div className="text-[10px] text-[#6E7D66]">کالکشن</div>
              <div className="font-mono font-bold text-[#002D1E] mt-0.5 truncate">
                {data.collection}
              </div>
            </div>
            <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-2.5">
              <div className="text-[10px] text-[#6E7D66]">اسناد کل</div>
              <div className="font-bold text-[#002D1E] mt-0.5 tabular-nums">
                {data.documentsCount}
              </div>
            </div>
            <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-2.5">
              <div className="text-[10px] text-[#6E7D66]">سفارش‌ها</div>
              <div className="font-bold text-[#002D1E] mt-0.5 tabular-nums">
                {data.ordersCount ?? 0}
              </div>
            </div>
          </div>

          {/* وضعیت کلیدهای انبار در دیتابیس فعال */}
          <div className="rounded-xl border border-[#DCE6D3] overflow-hidden">
            <div className="bg-[#F7FBF4] px-3 py-2 text-xs font-semibold text-[#002D1E] border-b border-[#DCE6D3]">
              وضعیت انبار شعب ({data.dbName})
            </div>
            <div className="divide-y divide-[#DCE6D3]">
              {(data.inventoryKeys || []).length === 0 ? (
                <div className="px-3 py-3 text-xs text-gray-500">
                  هنوز سند انباری در دیتابیس فعال ثبت نشده است.
                </div>
              ) : (
                data.inventoryKeys.map((k) => (
                  <div
                    key={k.key}
                    className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#002D1E] flex items-center gap-1.5 flex-wrap">
                        <span>{locLabel(k.location)}</span>
                        {k.isBackup && (
                          <span className="text-[10px] font-medium text-amber-700">· پشتیبان</span>
                        )}
                        {k.isLegacy && (
                          <span className="text-[10px] font-medium text-blue-700">· کلید قدیمی</span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-[#6E7D66] mt-0.5 truncate">
                        {k.key} · {formatFaDate(k.updatedAt)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 tabular-nums">
                      <span
                        className={`text-[11px] font-bold ${
                          k.nonZeroItems > 0 ? "text-emerald-700" : "text-orange-700"
                        }`}
                      >
                        {k.nonZeroItems} از {k.totalItems} قلم غیرصفر
                      </span>
                      {k.totalQuantity > 0 && (
                        <span className="text-[11px] text-[#6E7D66] tabular-nums">
                          · جمع {k.totalQuantity}
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* منابع قابل بازیابی */}
          {recoverableSources.length > 0 && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50/40 p-3 space-y-2.5">
              <div className="text-xs font-bold text-emerald-900">
                منابع قابل بازیابی ({recoverableSources.length})
              </div>
              <div className="space-y-2">
                {recoverableSources.map((src) => {
                  const chosenTarget =
                    targetBySource[src.id] ||
                    (locationsMap[src.location] ? src.location : "branch1");
                  const isConfirming = pendingRestore?.src.id === src.id;
                  return (
                    <div
                      key={src.id}
                      className="bg-white rounded-xl border border-emerald-200 p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs min-w-0">
                          <div className="font-bold text-[#002D1E]">
                            {src.reason} · {src.nonZeroItems} قلم غیرصفر (جمع {src.totalQuantity})
                          </div>
                          <div className="text-[10px] font-mono text-[#6E7D66] mt-0.5 truncate">
                            {src.dbName}.{src.collection} → {src.key}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 w-full sm:w-auto">
                          <select
                            aria-label={`مقصد بازیابی برای ${src.key}`}
                            disabled={!unlocked}
                            value={chosenTarget}
                            onChange={(e) =>
                              setTargetBySource((prev) => ({ ...prev, [src.id]: e.target.value }))
                            }
                            className="flex-1 sm:flex-none border border-[#DCE6D3] rounded-xl px-2.5 py-2 text-xs bg-white disabled:opacity-50"
                          >
                            {Object.entries(locationsMap).map(([locKey, label]) => (
                              <option key={locKey} value={locKey}>
                                {label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!unlocked || busyKey === src.id}
                            onClick={() =>
                              setPendingRestore({ src, targetLocation: chosenTarget })
                            }
                            className="px-3 py-2 rounded-xl bg-[#002D1E] text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-40"
                          >
                            <RotateCcw size={12} />
                            <span>{busyKey === src.id ? "در حال بازیابی…" : "بازیابی"}</span>
                          </button>
                        </div>
                      </div>

                      {isConfirming && unlocked && (
                        <div className="rounded-xl bg-amber-50 border border-amber-300 p-2.5 space-y-2 text-xs">
                          <div className="flex items-start gap-2 text-amber-950 leading-5">
                            <ShieldAlert size={15} className="shrink-0 text-amber-700 mt-0.5" />
                            <span>
                              موجودی فعلی <b>{locLabel(chosenTarget)}</b> با{" "}
                              <b>{src.nonZeroItems} قلم غیرصفر</b> از{" "}
                              <span className="font-mono">{src.dbName}</span> جایگزین می‌شود. ادامه می‌دهید؟
                            </span>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={busyKey === src.id}
                              onClick={executeRestore}
                              className="flex-1 bg-amber-700 text-white rounded-xl py-2 text-xs font-semibold disabled:opacity-50"
                            >
                              {busyKey === src.id ? "در حال اجرا…" : "تأیید و اجرای بازیابی"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingRestore(null)}
                              className="px-4 bg-white border border-[#DCE6D3] text-[#445140] rounded-xl py-2 text-xs font-medium"
                            >
                              انصراف
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* اسکن سایر دیتابیس‌ها */}
          {(data.databases || []).length > 0 && (
            <div className="rounded-xl border border-[#DCE6D3] overflow-hidden">
              <div className="bg-[#F7FBF4] px-3 py-2 text-xs font-semibold text-[#002D1E] border-b border-[#DCE6D3]">
                دیتابیس‌های روی سرور MongoDB
              </div>
              <div className="divide-y divide-[#DCE6D3]">
                {data.databases.map((d) => (
                  <div
                    key={`${d.dbName}.${d.collection}`}
                    className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="font-mono text-[#002D1E] flex items-center gap-1.5">
                      <span>
                        {d.dbName}.{d.collection}
                      </span>
                      {d.isActive && (
                        <span className="font-sans text-[10px] font-bold text-[#3F7D4C]">
                          · فعال
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#6E7D66] tabular-nums">
                      {d.docsCount} سند · {d.nonZeroInventoryItems} قلم غیرصفر
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* پاک‌سازی کش محلی مرورگر با قفل و تأیید دومرحله‌ای */}
      <div className="pt-2 border-t border-[#DCE6D3] space-y-2">
        {!confirmCacheClear ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#002D1E]">
              پاک‌سازی کش محلی و صف مرورگر
            </span>
            <button
              type="button"
              disabled={!unlocked}
              onClick={() => setConfirmCacheClear(true)}
              className="w-full sm:w-auto px-3.5 py-2.5 rounded-xl border border-orange-300 bg-orange-50 hover:bg-orange-100 text-orange-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-40"
            >
              <Trash2 size={13} />
              <span>پاک‌سازی کش و بارگذاری مجدد</span>
            </button>
          </div>
        ) : (
          <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 space-y-2 text-xs">
            <div className="flex items-start gap-2 text-amber-950 leading-5">
              <ShieldAlert size={15} className="shrink-0 text-amber-700 mt-0.5" />
              <span>
                کش محلی و تغییرات ارسال‌نشدهٔ انبار در این مرورگر پاک شده و آخرین داده‌ها از سرور بارگذاری می‌شوند. ادامه می‌دهید؟
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={clearingCache}
                onClick={executeClearCache}
                className="flex-1 bg-orange-700 text-white rounded-xl py-2 text-xs font-semibold disabled:opacity-50"
              >
                {clearingCache ? "در حال پاک‌سازی…" : "تأیید و پاک‌سازی کش"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmCacheClear(false)}
                className="px-4 bg-white border border-[#DCE6D3] text-[#445140] rounded-xl py-2 text-xs font-medium"
              >
                انصراف
              </button>
            </div>
          </div>
        )}
      </div>
    </SettingsAccordion>
  );
}
