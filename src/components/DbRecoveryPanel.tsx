import React, { useCallback, useEffect, useRef, useState } from "react";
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
  Download,
  Upload,
  ArrowRightLeft,
} from "lucide-react";
import { SettingsAccordion } from "./SettingsAccordion";
import {
  BackupSummary,
  BotehBackupPayload,
  parseAndValidateBackupPayload,
} from "../utils/dbBackup";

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
  exportFullBackup: () => Promise<{ ok: boolean; backup?: BotehBackupPayload; error?: string }>;
  importFullBackup: (backup: unknown) => Promise<{
    ok: boolean;
    dbName?: string;
    importedCount?: number;
    summary?: BackupSummary;
    error?: string;
  }>;
  previewMongoMigration: (mongoUri: string) => Promise<{
    ok: boolean;
    recommendedDb?: string;
    databases?: Array<{
      dbName: string;
      collection: string;
      docsCount: number;
      ordersCount: number;
      nonZeroInventoryItems: number;
      hasUsers: boolean;
      hasOrders: boolean;
      isRecommended?: boolean;
    }>;
    error?: string;
  }>;
  importFromMongo: (payload: {
    mongoUri: string;
    sourceDb: string;
    sourceCollection: string;
  }) => Promise<{
    ok: boolean;
    sourceDb?: string;
    targetDb?: string;
    importedCount?: number;
    summary?: BackupSummary;
    error?: string;
  }>;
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
  exportFullBackup,
  importFullBackup,
  previewMongoMigration,
  importFromMongo,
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
  const [exportingBackup, setExportingBackup] = useState(false);
  const [importingBackup, setImportingBackup] = useState(false);
  const [pendingJsonImport, setPendingJsonImport] = useState<{
    fileName: string;
    raw: unknown;
    summary: BackupSummary;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [mongoUriInput, setMongoUriInput] = useState("");
  const [scanningMongo, setScanningMongo] = useState(false);
  const [migratingMongo, setMigratingMongo] = useState(false);
  const [mongoPreviewDbs, setMongoPreviewDbs] = useState<
    Array<{
      dbName: string;
      collection: string;
      docsCount: number;
      ordersCount: number;
      nonZeroInventoryItems: number;
      hasUsers: boolean;
      hasOrders: boolean;
      isRecommended?: boolean;
    }>
  >([]);
  const [selectedMongoSource, setSelectedMongoSource] = useState("");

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

  const handleDownloadFullBackup = async () => {
    setExportingBackup(true);
    setError("");
    setStatusMsg("");
    try {
      const res = await exportFullBackup();
      if (!res?.ok || !res.backup) {
        setError(res?.error || "دریافت بکاپ کامل دیتابیس ناموفق بود.");
        return;
      }
      const jsonText = JSON.stringify(res.backup, null, 2);
      const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
      const a = document.createElement("a");
      a.href = url;
      a.download = `boteh-full-backup-${res.backup.dbName || "boteh"}-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatusMsg(
        `بکاپ کامل دیتابیس (${res.backup.docsCount} سند شامل کاربران، سفارش‌ها، انبار، مالی و منابع انسانی) دانلود شد.`
      );
    } catch (e: any) {
      setError(e?.message || "خطا در دانلود بکاپ کامل دیتابیس.");
    } finally {
      setExportingBackup(false);
    }
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    setStatusMsg("");
    try {
      const text = await file.text();
      const parsedJson = JSON.parse(text);
      const validated = parseAndValidateBackupPayload(parsedJson);
      if (validated.ok === false) {
        setError(`فایل بکاپ معتبر نیست (${validated.error}).`);
        return;
      }
      setPendingJsonImport({
        fileName: file.name,
        raw: parsedJson,
        summary: validated.summary,
      });
    } catch {
      setError("خواندن فایل JSON ناموفق بود. مطمئن شوید فایل سالم است.");
    }
  };

  const executeJsonImport = async () => {
    if (!pendingJsonImport || !unlocked) return;
    setImportingBackup(true);
    setError("");
    setStatusMsg("");
    try {
      const res = await importFullBackup(pendingJsonImport.raw);
      if (res?.ok) {
        setStatusMsg(
          `بکاپ با موفقیت روی دیتابیس «${res.dbName || "boteh"}» بازیابی شد (${res.importedCount ?? 0} سند).`
        );
        setPendingJsonImport(null);
        setUnlocked(false);
        await loadDiagnostics();
        if (onRecovered) await onRecovered();
      } else {
        setError(res?.error || "بازیابی فایل بکاپ انجام نشد.");
      }
    } catch (e: any) {
      setError(e?.message || "خطا هنگام ایمپورت بکاپ دیتابیس.");
    } finally {
      setImportingBackup(false);
    }
  };

  const translateMigrationError = (code?: string) => {
    switch (code) {
      case "blocked_private_or_local_host":
        return "آدرس‌های داخلی یا لوکال مجاز نیستند؛ فقط آدرس شبکه عمومی لیارا را وارد کنید.";
      case "invalid_mongo_uri_scheme":
        return "آدرس اتصال باید با mongodb:// یا mongodb+srv:// شروع شود.";
      case "empty_mongo_uri":
      case "missing_mongo_host":
        return "آدرس اتصال MongoDB معتبر نیست.";
      case "invalid_source_db":
        return "نام دیتابیس انتخاب‌شده نامعتبر است.";
      default:
        return code || "خطای ارتباط با دیتابیس مبدا.";
    }
  };

  const handlePreviewMongo = async () => {
    if (!unlocked || !mongoUriInput.trim()) return;
    setScanningMongo(true);
    setError("");
    setStatusMsg("");
    setMongoPreviewDbs([]);
    try {
      const res = await previewMongoMigration(mongoUriInput.trim());
      if (!res?.ok || !Array.isArray(res.databases)) {
        setError(translateMigrationError(res?.error) || "اتصال به MongoDB مبدا برقرار نشد.");
        return;
      }
      if (!res.databases.length) {
        setError("دیتابیسی با سند فعال در MongoDB مبدا پیدا نشد.");
        return;
      }
      setMongoPreviewDbs(res.databases);
      const rec =
        res.databases.find((d) => d.isRecommended) ||
        res.databases.find((d) => d.nonZeroInventoryItems > 0) ||
        res.databases[0];
      if (rec) setSelectedMongoSource(`${rec.dbName}|${rec.collection}`);
    } catch (e: any) {
      setError(translateMigrationError(e?.message));
    } finally {
      setScanningMongo(false);
    }
  };

  const handleExecuteMongoMigration = async () => {
    if (!unlocked || !mongoUriInput.trim() || !selectedMongoSource) return;
    const [sourceDb, sourceCollection] = selectedMongoSource.split("|");
    if (!sourceDb || !sourceCollection) return;
    setMigratingMongo(true);
    setError("");
    setStatusMsg("");
    try {
      const res = await importFromMongo({
        mongoUri: mongoUriInput.trim(),
        sourceDb,
        sourceCollection,
      });
      if (res?.ok) {
        setStatusMsg(
          `مهاجرت کامل از MongoDB («${res.sourceDb}») به «${res.targetDb || "boteh"}» انجام شد (${res.importedCount ?? 0} سند شامل کاربران، سفارش‌ها، انبار، مالی و منابع انسانی).`
        );
        setMongoUriInput("");
        setMongoPreviewDbs([]);
        setSelectedMongoSource("");
        setUnlocked(false);
        await loadDiagnostics();
        if (onRecovered) await onRecovered();
      } else {
        setError(translateMigrationError(res?.error) || "انتقال داده از MongoDB انجام نشد.");
      }
    } catch (e: any) {
      setError(translateMigrationError(e?.message));
    } finally {
      setMigratingMongo(false);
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
          setPendingJsonImport(null);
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
                setPendingJsonImport(null);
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
              {data.storageMode && (
                <div className="text-[10px] text-[#3F7D4C] font-semibold mt-0.5">
                  {data.storageMode === "postgresql"
                    ? "PostgreSQL"
                    : data.storageMode === "mongodb"
                      ? "MongoDB"
                      : "پیش‌نمایش لوکال"}
                </div>
              )}
            </div>
            <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-2.5">
              <div className="text-[10px] text-[#6E7D66]">
                {data.storageMode === "postgresql" ? "جدول" : "کالکشن"}
              </div>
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

      {/* پشتیبان‌گیری و بازیابی کامل دیتابیس (JSON) */}
      <div className="pt-2 border-t border-[#DCE6D3] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-[#002D1E]">
              پشتیبان‌گیری و بازیابی کامل دیتابیس (JSON)
            </div>
            <div className="text-[11px] text-[#6E7D66]">
              خروجی کامل شامل کاربران، رمزها، سفارش‌ها، انبار شعب، مالی، منابع انسانی و تنظیمات پیامک است.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              disabled={exportingBackup}
              onClick={handleDownloadFullBackup}
              className="flex-1 sm:flex-none px-3.5 py-2.5 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] hover:bg-[#EAF6F3] text-[#002D1E] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <Download size={13} />
              <span>{exportingBackup ? "در حال آماده‌سازی…" : "دانلود بکاپ کامل (JSON)"}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              aria-label="انتخاب فایل بکاپ JSON برای بازیابی"
              className="hidden"
              onChange={handleBackupFileSelected}
            />
            <button
              type="button"
              disabled={!unlocked || importingBackup}
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 sm:flex-none px-3.5 py-2.5 rounded-xl bg-[#002D1E] hover:opacity-95 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-40"
            >
              <Upload size={13} />
              <span>بازیابی از فایل بکاپ</span>
            </button>
          </div>
        </div>

        {pendingJsonImport && unlocked && (
          <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 space-y-2.5 text-xs">
            <div className="flex items-start gap-2 text-amber-950 leading-5">
              <ShieldAlert size={15} className="shrink-0 text-amber-700 mt-0.5" />
              <div className="space-y-1">
                <div>
                  فایل <b className="font-mono">{pendingJsonImport.fileName}</b> آماده بازیابی است و مقادیر فعلی دیتابیس با اسناد این فایل جایگزین می‌شوند:
                </div>
                <div className="text-[11px] text-amber-900 tabular-nums">
                  {pendingJsonImport.summary.docsCount} سند · {pendingJsonImport.summary.usersCount} کاربر · {pendingJsonImport.summary.ordersCount} سفارش · {pendingJsonImport.summary.nonZeroInventoryItems} قلم انبار غیرصفر
                  {pendingJsonImport.summary.hasFinance ? " · مالی" : ""}
                  {pendingJsonImport.summary.hasHr ? " · منابع انسانی" : ""}
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={importingBackup}
                onClick={executeJsonImport}
                className="flex-1 bg-amber-700 text-white rounded-xl py-2 text-xs font-semibold disabled:opacity-50"
              >
                {importingBackup ? "در حال بازیابی…" : "تأیید و بازیابی کامل دیتابیس"}
              </button>
              <button
                type="button"
                disabled={importingBackup}
                onClick={() => setPendingJsonImport(null)}
                className="px-4 bg-white border border-[#DCE6D3] text-[#445140] rounded-xl py-2 text-xs font-medium"
              >
                انصراف
              </button>
            </div>
          </div>
        )}
      </div>

      {/* مهاجرت مستقیم از MongoDB قبلی (لیارا) به دیتابیس فعلی */}
      <div className="pt-2 border-t border-[#DCE6D3] space-y-2.5">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-[#002D1E]">
            انتقال مستقیم از MongoDB قبلی (لیارا) به دیتابیس فعلی
          </div>
          <div className="text-[11px] text-[#6E7D66]">
            اگر شبکه عمومی MongoDB لیارا را موقت باز کرده‌اید، لینک اتصال (mongodb://...) را اینجا بزنید تا بدون نیاز به دستور ترمینال همهٔ داده‌ها یکجا به PostgreSQL منتقل شوند.
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="password"
            dir="ltr"
            disabled={!unlocked || migratingMongo}
            value={mongoUriInput}
            onChange={(e) => setMongoUriInput(e.target.value)}
            placeholder="mongodb://root:...@elbrus.liara.cloud:31963/..."
            aria-label="آدرس اتصال MongoDB مبدا برای انتقال"
            className="flex-1 min-w-[220px] rounded-xl border border-[#DCE6D3] bg-white px-3 py-2 text-xs font-mono disabled:opacity-40"
          />
          <button
            type="button"
            disabled={!unlocked || !mongoUriInput.trim() || scanningMongo || migratingMongo}
            onClick={handlePreviewMongo}
            className="w-full sm:w-auto px-3.5 py-2 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] hover:bg-[#EAF6F3] text-[#002D1E] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-40"
          >
            <ArrowRightLeft size={13} />
            <span>{scanningMongo ? "در حال بررسی…" : "اسکن دیتابیس لیارا"}</span>
          </button>
        </div>

        {mongoPreviewDbs.length > 0 && unlocked && (
          <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 space-y-2.5 text-xs">
            <div className="font-semibold text-amber-950">
              دیتابیس‌های یافت‌شده در MongoDB مبدا:
            </div>
            <div className="space-y-1.5">
              {mongoPreviewDbs.map((dbItem) => {
                const key = `${dbItem.dbName}|${dbItem.collection}`;
                return (
                  <label
                    key={key}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3 py-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="mongo-migration-src"
                        checked={selectedMongoSource === key}
                        onChange={() => setSelectedMongoSource(key)}
                      />
                      <span className="font-mono font-bold text-[#002D1E]">
                        {dbItem.dbName}.{dbItem.collection}
                      </span>
                      {dbItem.isRecommended && (
                        <span className="text-[10px] font-bold text-emerald-700">· پیشنهادی</span>
                      )}
                    </div>
                    <span className="text-[11px] text-[#6E7D66] tabular-nums">
                      {dbItem.docsCount} سند · {dbItem.ordersCount} سفارش · {dbItem.nonZeroInventoryItems} قلم انبار
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={migratingMongo || !selectedMongoSource}
                onClick={handleExecuteMongoMigration}
                className="flex-1 bg-amber-700 text-white rounded-xl py-2 text-xs font-semibold disabled:opacity-50"
              >
                {migratingMongo ? "در حال انتقال داده‌ها…" : "شروع انتقال کامل به دیتابیس فعلی"}
              </button>
              <button
                type="button"
                disabled={migratingMongo}
                onClick={() => {
                  setMongoPreviewDbs([]);
                  setSelectedMongoSource("");
                }}
                className="px-4 bg-white border border-[#DCE6D3] text-[#445140] rounded-xl py-2 text-xs font-medium"
              >
                انصراف
              </button>
            </div>
          </div>
        )}
      </div>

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
