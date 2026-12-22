import React, { useEffect, useRef, useState } from "react";
import {
  Settings2,
  Palette,
  Eye,
  Building2,
  Send,
  History,
  Upload,
  Sun,
  Moon,
  Check,
  Trash2,
  Lock,
  Unlock,
  RefreshCw,
  ShieldAlert,
  RotateCcw,
} from "lucide-react";
import {
  BRAND_THEMES,
  BrandConfig,
  BrandFeatures,
  DEFAULT_BRAND_CONFIG,
  DEFAULT_BRAND_FEATURES,
  LOCATIONS as BASE_LOCATIONS,
  resolveBrandFeatures,
  resolveBrandTheme,
} from "../utils/botehLogic";
import { SectionHelpPopover } from "./SectionHelpPopover";
import { SettingsAccordion } from "./SettingsAccordion";

export interface SettingsBrandPanelProps {
  settings: any;
  status: any;
  identity: any;
  log: any[];
  brandConfig: BrandConfig;
  darkMode: boolean;
  defaultLogoUrl: string;
  defaultSmsTemplates: Record<string, string>;
  resizeLogoFile: (file: File, maxSize?: number) => Promise<string>;
  testSmsPattern: (payload: { kind: string; to: string }) => Promise<any>;
  onToggleDarkMode: (next: boolean) => void;
  onSaveSms: (s: any) => void;
  onSaveBrandConfig: (b: BrandConfig) => void;
  onReloadLog: () => void;
  onTestSms: () => void;
  onRetrySms?: (entry: any) => void;
}

const FEATURE_ITEMS: Array<[keyof BrandFeatures, string]> = [
  ["showPinnedAndFastCount", "اقلام پرکاربرد (ستاره) و شمارش سریع ±۵"],
  ["showVoiceSearch", "جستجوی صوتی فارسی"],
  ["showQrScanner", "اسکنر QR/بارکد و لیبل قفسه‌ها"],
  ["showShiftNote", "تابلوی یادداشت تحویل شیفت"],
  ["showStocktake", "انبارگردانی دوره‌ای"],
  ["showWasteAndKardex", "ثبت ضایعات و کارتکس گردش کالا"],
  ["showSmartOrderTools", "پیشنهاد هوشمند و قالب‌های سفارش"],
  ["showReportsTab", "تب گزارش‌ها و ضایعات"],
  ["showHrDepartment", "دپارتمان منابع انسانی و KPI"],
  ["showFinanceDepartment", "دپارتمان مالی، صندوق و سود و زیان"],
];

const PAT_VARS: Array<[string, string]> = [
  ["code", "کد سفارش"],
  ["branch", "نام شعبه"],
  ["items", "فهرست اقلام"],
  ["count", "تعداد اقلام"],
  ["status", "وضعیت سفارش"],
  ["date", "تاریخ و ساعت"],
];

const DEF_PAT: Record<string, string[]> = {
  order_created: ["code", "branch", "items"],
  order_shipped: ["code", "branch", "items"],
  order_received: ["code", "branch"],
};

export function SettingsBrandPanel({
  settings,
  status,
  identity,
  log,
  brandConfig,
  darkMode,
  defaultLogoUrl,
  defaultSmsTemplates,
  resizeLogoFile,
  testSmsPattern,
  onToggleDarkMode,
  onSaveSms,
  onSaveBrandConfig,
  onReloadLog,
  onTestSms,
  onRetrySms,
}: SettingsBrandPanelProps) {
  const canEdit = identity?.role === "ceo";

  // فرم برند و ظاهر
  const [brandForm, setBrandForm] = useState<BrandConfig>(
    brandConfig || DEFAULT_BRAND_CONFIG
  );
  const [brandSaved, setBrandSaved] = useState("");
  const [logoError, setLogoError] = useState("");
  const [confirmLogoReset, setConfirmLogoReset] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // قفل و تأیید امکانات
  const [featuresUnlocked, setFeaturesUnlocked] = useState(false);
  const [draftFeatures, setDraftFeatures] = useState<BrandFeatures>(() =>
    resolveBrandFeatures(brandConfig || DEFAULT_BRAND_CONFIG)
  );
  const [pendingPreset, setPendingPreset] = useState<"all" | "simple" | null>(null);
  const [featuresSaved, setFeaturesSaved] = useState("");

  // قفل و تأیید شعبه‌ها
  const [branchesUnlocked, setBranchesUnlocked] = useState(false);
  const [newLocKey, setNewLocKey] = useState("");
  const [newLocLabel, setNewLocLabel] = useState("");
  const [confirmDeleteBranch, setConfirmDeleteBranch] = useState<string | null>(null);
  const [branchesSaved, setBranchesSaved] = useState("");

  // قفل و تأیید پیامک
  const [smsUnlocked, setSmsUnlocked] = useState(false);
  const [confirmSaveSms, setConfirmSaveSms] = useState(false);
  const [smsSaved, setSmsSaved] = useState("");
  const [testTo, setTestTo] = useState("");
  const [testOut, setTestOut] = useState<Record<string, any>>({});

  const [form, setForm] = useState<any>(
    settings || {
      enabled: true,
      autoOnShip: false,
      autoOnReceive: false,
      multiPartSms: true,
      partCharLimit: 140,
      templates: defaultSmsTemplates,
      recipients: { branch1: [], central: [], warehouse: [] },
      extraNumbers: [],
      patterns: {},
    }
  );

  useEffect(() => {
    if (brandConfig) {
      setBrandForm(brandConfig);
      setDraftFeatures(resolveBrandFeatures(brandConfig));
    }
  }, [brandConfig]);

  const settingsSig = JSON.stringify(settings || null);
  useEffect(() => {
    if (settings) setForm(settings);
  }, [settingsSig]);

  const savedFeatures = resolveBrandFeatures(brandForm);
  const currentTheme = resolveBrandTheme(brandForm.themeId);
  const enabledFeaturesCount = FEATURE_ITEMS.filter(([k]) => savedFeatures[k]).length;
  const featuresDirty = FEATURE_ITEMS.some(([k]) => draftFeatures[k] !== savedFeatures[k]);
  const branchEntries = Object.entries(brandForm.locations || DEFAULT_BRAND_CONFIG.locations);

  const flashMsg = (setter: (s: string) => void, msg: string) => {
    setter(msg);
    setTimeout(() => setter(""), 4000);
  };

  /* ---- برند و لوگو ---- */
  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError("");
    try {
      const dataUrl = await resizeLogoFile(file, 160);
      const nextBrand: BrandConfig = { ...brandForm, logoDataUrl: dataUrl };
      setBrandForm(nextBrand);
      onSaveBrandConfig(nextBrand);
      flashMsg(setBrandSaved, "لوگوی جدید ذخیره شد.");
    } catch (err: any) {
      setLogoError(err?.message || "خطا در پردازش تصویر لوگو");
    } finally {
      if (logoInputRef.current) logoInputRef.current.value = "";
    }
  };

  const confirmResetDefaultLogo = () => {
    if (!canEdit) return;
    const nextBrand: BrandConfig = { ...brandForm, logoDataUrl: "" };
    setBrandForm(nextBrand);
    onSaveBrandConfig(nextBrand);
    setConfirmLogoReset(false);
    flashMsg(setBrandSaved, "لوگوی پیش‌فرض بازگردانی شد.");
  };

  const saveBrandIdentity = () => {
    if (!canEdit) return;
    onSaveBrandConfig(brandForm);
    flashMsg(setBrandSaved, "اطلاعات برند ذخیره شد.");
  };

  const selectThemeLive = (themeId: BrandConfig["themeId"]) => {
    if (!canEdit) return;
    const nextBrand: BrandConfig = { ...brandForm, themeId };
    setBrandForm(nextBrand);
    onSaveBrandConfig(nextBrand);
  };

  /* ---- مدیریت امکانات (محافظت‌شده) ---- */
  const toggleDraftFeature = (key: keyof BrandFeatures) => {
    if (!canEdit || !featuresUnlocked) return;
    setDraftFeatures((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const stagePreset = (mode: "all" | "simple") => {
    if (!canEdit || !featuresUnlocked) return;
    const next: BrandFeatures =
      mode === "all"
        ? { ...DEFAULT_BRAND_FEATURES }
        : {
            showVoiceSearch: false,
            showQrScanner: false,
            showPinnedAndFastCount: true,
            showShiftNote: false,
            showStocktake: true,
            showWasteAndKardex: false,
            showSmartOrderTools: false,
            showReportsTab: true,
            showHrDepartment: true,
            showFinanceDepartment: true,
          };
    const nextBrand: BrandConfig = { ...brandForm, features: next };
    setDraftFeatures(next);
    setBrandForm(nextBrand);
    onSaveBrandConfig(nextBrand);
    setPendingPreset(null);
    setFeaturesUnlocked(false);
    flashMsg(
      setFeaturesSaved,
      mode === "all" ? "تمام امکانات فعال و ذخیره شد." : "حالت ساده و خلوت اعمال شد."
    );
  };

  const commitFeatures = () => {
    if (!canEdit || !featuresUnlocked) return;
    const nextBrand: BrandConfig = { ...brandForm, features: draftFeatures };
    setBrandForm(nextBrand);
    onSaveBrandConfig(nextBrand);
    setFeaturesUnlocked(false);
    flashMsg(setFeaturesSaved, "تنظیمات نمایش امکانات ذخیره شد.");
  };

  /* ---- شعبه‌ها (محافظت‌شده) ---- */
  const addBranchLocation = () => {
    if (!canEdit || !branchesUnlocked) return;
    const cleanKey = newLocKey.trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
    const cleanLabel = newLocLabel.trim();
    if (!cleanKey || !cleanLabel) return;
    const next: BrandConfig = {
      ...brandForm,
      locations: {
        ...(brandForm.locations || DEFAULT_BRAND_CONFIG.locations),
        [cleanKey]: cleanLabel,
      },
    };
    setBrandForm(next);
    setNewLocKey("");
    setNewLocLabel("");
  };

  const removeBranchLocation = (k: string) => {
    if (!canEdit || !branchesUnlocked) return;
    if (k === "branch1" || k === "central" || k === "warehouse") return;
    const nextLocs = { ...(brandForm.locations || {}) };
    delete nextLocs[k];
    setBrandForm({ ...brandForm, locations: nextLocs });
    setConfirmDeleteBranch(null);
  };

  const saveBranches = () => {
    if (!canEdit || !branchesUnlocked) return;
    onSaveBrandConfig(brandForm);
    setBranchesUnlocked(false);
    setConfirmDeleteBranch(null);
    flashMsg(setBranchesSaved, "فهرست شعبه‌ها ذخیره شد.");
  };

  /* ---- پیامک (محافظت‌شده) ---- */
  const normPat = (p: any, k: string) => {
    const raw = p?.[k];
    if (!raw) return { id: "", vars: DEF_PAT[k] };
    if (typeof raw === "string") return { id: raw, vars: DEF_PAT[k] };
    return {
      id: raw.id || "",
      vars: raw.vars && raw.vars.length ? raw.vars : DEF_PAT[k],
    };
  };
  const pat = (k: string) => normPat(form.patterns, k);
  const setPat = (k: string, patch: any) =>
    setForm({
      ...form,
      patterns: { ...(form.patterns || {}), [k]: { ...pat(k), ...patch } },
    });
  const toText = (arr: string[]) => (arr || []).join(", ");
  const fromText = (t: string) =>
    String(t || "")
      .split(/[,،\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const executeSaveSms = () => {
    if (!canEdit || !smsUnlocked) return;
    onSaveSms(form);
    setConfirmSaveSms(false);
    setSmsUnlocked(false);
    flashMsg(setSmsSaved, "تنظیمات پیامک ذخیره شد و در صف سرور قرار گرفت.");
  };

  const runPatternTest = async (k: string) => {
    const to = testTo.replace(/[^0-9]/g, "");
    if (to.length < 10) {
      setTestOut((o) => ({
        ...o,
        [k]: { ok: false, hint: "شمارهٔ تست معتبر وارد کنید." },
      }));
      return;
    }
    setTestOut((o) => ({ ...o, [k]: { busy: true } }));
    try {
      const r = await testSmsPattern({ kind: k, to });
      setTestOut((o) => ({
        ...o,
        [k]: { ok: true, bodyId: r.bodyId, values: r.values },
      }));
      onReloadLog();
    } catch (e: any) {
      setTestOut((o) => ({
        ...o,
        [k]: {
          ok: false,
          hint: e?.body?.hint || e?.message || "خطا",
          code: e?.body?.error,
        },
      }));
    }
  };

  const smsStatusSummary = status?.configured
    ? `${form.enabled ? "فعال" : "خاموش"}${status?.dryRun ? " · تمرینی" : " · عملیاتی"}`
    : "پیکربندی نشده";

  return (
    <div className="space-y-3">
      {/* نوار عنوان یکپارچه بخش تنظیمات و برند */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[#002D1E]">تنظیمات و برند</h2>
          <div className="text-[11px] text-[#6E7D66] mt-0.5 truncate">
            {brandForm.brandName || "تراز"} · تم {currentTheme.label} · {branchEntries.length} واحد
          </div>
        </div>
        <SectionHelpPopover
          title="راهنمای تنظیمات و برند"
          tips={[
            "بخش‌های مختلف به‌صورت آکاردئونی دسته‌بندی شده‌اند تا در موبایل و دسکتاپ سریع‌تر به تنظیمات دسترسی داشته باشید.",
            "بخش‌های حساس (امکانات، شعبه‌ها، پیامک و دیتابیس) به‌طور پیش‌فرض قفل هستند تا با لمس ناخواسته تغییر نکنند.",
            canEdit
              ? "به‌عنوان مدیرعامل می‌توانید هر بخش حساس را با دکمهٔ «باز کردن قفل» ویرایش و ذخیره کنید."
              : "تغییر تنظیمات کلیدی فقط برای مدیرعامل فعال است و در این حساب به‌صورت نمایشی دیده می‌شود.",
          ]}
        />
      </div>

      {/* ۱. هویت برند و لوگو */}
      <SettingsAccordion
        title="هویت برند و لوگو"
        summary={`${brandForm.brandName || "تراز"} · ${brandForm.logoDataUrl ? "لوگوی اختصاصی" : "لوگوی پیش‌فرض"}`}
        icon={<Settings2 size={17} />}
        defaultOpen
        helpTitle="هویت برند و لوگو"
        helpTips={[
          "نام برند، شعار و لوگو در سربرگ برنامه، صفحه ورود و حواله‌های چاپی نمایش داده می‌شوند.",
          "تصویر لوگو پس از انتخاب از گوشی یا کامپیوتر به‌صورت خودکار سبک‌سازی و ذخیره می‌شود.",
        ]}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-[#445140]">نام برند</label>
            <input
              disabled={!canEdit}
              value={brandForm.brandName || ""}
              onChange={(e) => setBrandForm({ ...brandForm, brandName: e.target.value })}
              placeholder="نام برند مجموعه شما"
              className="mt-1 w-full border border-[#DCE6D3] rounded-xl px-3 py-2.5 text-sm bg-white disabled:opacity-60"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[#445140]">زیرعنوان / شعار</label>
            <input
              disabled={!canEdit}
              value={brandForm.tagline || ""}
              onChange={(e) => setBrandForm({ ...brandForm, tagline: e.target.value })}
              placeholder="سامانه انبار و سفارش مرکزی"
              className="mt-1 w-full border border-[#DCE6D3] rounded-xl px-3 py-2.5 text-sm bg-white disabled:opacity-60"
            />
          </div>
        </div>

        {/* مدیریت لوگو */}
        <div className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={brandForm.logoDataUrl || defaultLogoUrl}
                alt="لوگوی برند"
                className="boteh-logo-img w-12 h-12 object-contain bg-white border border-[#DCE6D3] rounded-xl p-1 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#002D1E]">تصویر لوگو</div>
                <div className="text-[11px] text-[#6E7D66]">PNG / JPG / WebP</div>
              </div>
            </div>
            {canEdit && (
              <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLogoFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="flex-1 sm:flex-none bg-[#002D1E] text-white rounded-xl px-3.5 py-2.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Upload size={13} />
                  <span>آپلود لوگو</span>
                </button>
                {brandForm.logoDataUrl && !confirmLogoReset && (
                  <button
                    type="button"
                    onClick={() => setConfirmLogoReset(true)}
                    className="bg-white border border-[#DCE6D3] text-[#445140] rounded-xl px-3 py-2.5 text-xs whitespace-nowrap"
                  >
                    بازگردانی پیش‌فرض
                  </button>
                )}
              </div>
            )}
          </div>

          {confirmLogoReset && canEdit && (
            <div className="rounded-xl bg-amber-50 border border-amber-300 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-amber-950 font-medium">لوگوی اختصاصی حذف و لوگوی پیش‌فرض شود؟</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={confirmResetDefaultLogo}
                  className="bg-amber-700 text-white rounded-lg px-3 py-1.5 text-xs font-semibold"
                >
                  تأیید
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmLogoReset(false)}
                  className="bg-white border border-[#DCE6D3] text-[#445140] rounded-lg px-3 py-1.5 text-xs"
                >
                  انصراف
                </button>
              </div>
            </div>
          )}

          {canEdit && (
            <input
              dir={
                brandForm.logoDataUrl && !brandForm.logoDataUrl.startsWith("data:")
                  ? "ltr"
                  : "rtl"
              }
              value={
                brandForm.logoDataUrl && !brandForm.logoDataUrl.startsWith("data:")
                  ? brandForm.logoDataUrl
                  : ""
              }
              onChange={(e) =>
                setBrandForm({ ...brandForm, logoDataUrl: e.target.value.trim() })
              }
              placeholder="یا لینک مستقیم تصویر لوگو را وارد کنید (https://...)"
              className="w-full bg-white border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs"
            />
          )}

          {logoError && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2">
              {logoError}
            </div>
          )}
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={saveBrandIdentity}
            className="w-full bg-[#002D1E] text-white rounded-xl py-2.5 text-xs font-semibold"
          >
            ذخیره اطلاعات برند
          </button>
        )}
        {brandSaved && (
          <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
            {brandSaved}
          </div>
        )}
      </SettingsAccordion>

      {/* ۲. رنگ‌بندی و حالت شب */}
      <SettingsAccordion
        title="رنگ‌بندی و حالت شب"
        summary={`تم ${currentTheme.label} · ${darkMode ? "حالت شب روشن" : "حالت روز"}`}
        icon={<Palette size={17} />}
        defaultOpen={false}
        helpTitle="تم رنگی و حالت شب"
        helpTips={[
          "انتخاب هر تم بلافاصله رنگ‌بندی برنامه را برای همه کاربران به‌روزرسانی می‌کند.",
          "دکمه حالت شب فقط ظاهر دستگاه فعلی شما را تغییر می‌دهد، مگر آنکه گزینه پیش‌فرض دستگاه‌های جدید فعال باشد.",
        ]}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#002D1E]">حالت نمایش این دستگاه</span>
          <button
            type="button"
            onClick={() => onToggleDarkMode(!darkMode)}
            className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border inline-flex items-center gap-1.5 whitespace-nowrap transition ${
              darkMode
                ? "bg-amber-400 text-slate-950 border-amber-400"
                : "bg-[#002D1E] text-white border-[#002D1E]"
            }`}
          >
            {darkMode ? <Sun size={14} /> : <Moon size={14} />}
            <span>{darkMode ? "تغییر به حالت روز" : "فعال‌سازی حالت شب"}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {BRAND_THEMES.map((t) => {
            const active = (brandForm.themeId || "boteh") === t.id;
            return (
              <button
                key={t.id}
                type="button"
                disabled={!canEdit}
                onClick={() => selectThemeLive(t.id)}
                className={`p-3 rounded-xl border text-right transition flex flex-col justify-between gap-2 min-h-[72px] ${
                  active
                    ? "border-2 border-[#002D1E] bg-[#F7FBF4]"
                    : "border-[#DCE6D3] bg-white hover:bg-[#F7FBF4]/60"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-[#002D1E] truncate">{t.label}</span>
                  {active && <Check size={13} className="text-[#3F7D4C] shrink-0" />}
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-4 h-4 rounded-full border border-black/10"
                    style={{ backgroundColor: t.primary }}
                  />
                  <span
                    className="w-4 h-4 rounded-full border border-black/10"
                    style={{ backgroundColor: t.accent }}
                  />
                  <span
                    className="w-4 h-4 rounded-full border border-black/15"
                    style={{ backgroundColor: t.bg }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        {canEdit && (
          <label className="flex items-center justify-between gap-3 text-xs bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl px-3 py-3 cursor-pointer min-h-[44px]">
            <span className="text-[#002D1E]">حالت شب به‌صورت پیش‌فرض برای دستگاه‌های جدید</span>
            <input
              type="checkbox"
              checked={!!brandForm.defaultDarkMode}
              onChange={(e) => {
                const next = { ...brandForm, defaultDarkMode: e.target.checked };
                setBrandForm(next);
                onSaveBrandConfig(next);
              }}
              className="w-4 h-4 shrink-0"
            />
          </label>
        )}
      </SettingsAccordion>

      {/* ۳. مدیریت نمایش امکانات (قفل محافظتی + ذخیره صریح) */}
      <SettingsAccordion
        title="مدیریت نمایش امکانات"
        summary={`${enabledFeaturesCount} از ${FEATURE_ITEMS.length} قابلیت فعال`}
        icon={<Eye size={17} />}
        defaultOpen={false}
        sensitive
        locked={!featuresUnlocked}
        helpTitle="مدیریت نمایش امکانات"
        helpTips={[
          "با غیرفعال کردن هر قابلیت، دکمه یا تب مربوط به آن در محیط برنامه برای کارکنان پنهان می‌شود.",
          "برای جلوگیری از مخفی شدن ناخواستهٔ بخش‌ها، تغییرات فقط پس از باز کردن قفل و زدن «ذخیره تغییرات» اعمال می‌شوند.",
        ]}
        onToggleOpen={(isOpen) => {
          if (!isOpen) {
            setFeaturesUnlocked(false);
            setPendingPreset(null);
            setDraftFeatures(savedFeatures);
          }
        }}
      >
        {canEdit && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] p-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#002D1E]">
              {featuresUnlocked ? (
                <Unlock size={14} className="text-amber-700" />
              ) : (
                <Lock size={14} className="text-[#445140]" />
              )}
              <span>{featuresUnlocked ? "ویرایش امکانات باز است" : "تغییر امکانات قفل است"}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                if (featuresUnlocked) {
                  setFeaturesUnlocked(false);
                  setPendingPreset(null);
                  setDraftFeatures(savedFeatures);
                } else {
                  setFeaturesUnlocked(true);
                }
              }}
              className={`px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                featuresUnlocked
                  ? "bg-amber-600 text-white"
                  : "bg-[#002D1E] text-white"
              }`}
            >
              {featuresUnlocked ? <Lock size={12} /> : <Unlock size={12} />}
              <span>{featuresUnlocked ? "قفل و انصراف" : "باز کردن قفل"}</span>
            </button>
          </div>
        )}

        {canEdit && featuresUnlocked && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPendingPreset("all")}
              className="flex-1 sm:flex-none bg-white border border-[#DCE6D3] text-[#002D1E] rounded-xl px-3 py-2 text-xs font-medium whitespace-nowrap"
            >
              حالت کامل (همه امکانات)
            </button>
            <button
              type="button"
              onClick={() => setPendingPreset("simple")}
              className="flex-1 sm:flex-none bg-white border border-[#DCE6D3] text-[#445140] rounded-xl px-3 py-2 text-xs font-medium whitespace-nowrap"
            >
              حالت ساده و خلوت
            </button>
          </div>
        )}

        {pendingPreset && featuresUnlocked && (
          <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 space-y-2 text-xs">
            <div className="flex items-start gap-2 text-amber-950">
              <ShieldAlert size={15} className="shrink-0 text-amber-700 mt-0.5" />
              <span>
                {pendingPreset === "all"
                  ? "تمام امکانات پیشرفته برای کاربران فعال شود؟"
                  : "در حالت ساده، ابزارهای فرعی (صوتی، QR، ضایعات و یادداشت شیفت) پنهان می‌شوند. اعمال شود؟"}
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => stagePreset(pendingPreset)}
                className="flex-1 bg-[#002D1E] text-white rounded-xl py-2 text-xs font-semibold"
              >
                تأیید و اعمال
              </button>
              <button
                type="button"
                onClick={() => setPendingPreset(null)}
                className="px-4 bg-white border border-[#DCE6D3] text-[#445140] rounded-xl py-2 text-xs"
              >
                انصراف
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {FEATURE_ITEMS.map(([fKey, title]) => {
            const checked = !!draftFeatures[fKey];
            return (
              <label
                key={fKey}
                className={`flex items-center justify-between gap-2.5 px-3 py-2.5 min-h-[44px] rounded-xl border transition ${
                  checked ? "border-[#DCE6D3] bg-[#F7FBF4]/70" : "border-gray-200 bg-white opacity-70"
                } ${canEdit && featuresUnlocked ? "cursor-pointer" : "cursor-default"}`}
              >
                <span className="text-xs font-medium text-[#002D1E] leading-5">{title}</span>
                <input
                  type="checkbox"
                  disabled={!canEdit || !featuresUnlocked}
                  checked={checked}
                  onChange={() => toggleDraftFeature(fKey)}
                  className="w-4 h-4 shrink-0"
                />
              </label>
            );
          })}
        </div>

        {canEdit && featuresUnlocked && featuresDirty && (
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={commitFeatures}
              className="flex-1 bg-[#002D1E] text-white rounded-xl py-2.5 text-xs font-semibold"
            >
              ذخیره تغییرات امکانات
            </button>
            <button
              type="button"
              onClick={() => setDraftFeatures(savedFeatures)}
              className="px-3.5 bg-white border border-[#DCE6D3] text-[#445140] rounded-xl py-2.5 text-xs inline-flex items-center gap-1"
            >
              <RotateCcw size={12} /> بازگردانی
            </button>
          </div>
        )}

        {featuresSaved && (
          <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
            {featuresSaved}
          </div>
        )}
      </SettingsAccordion>

      {/* ۴. شعبه‌ها و واحدهای فعال (قفل محافظتی) */}
      <SettingsAccordion
        title="شعبه‌ها و واحدهای فعال"
        summary={`${branchEntries.length} واحد ثبت‌شده`}
        icon={<Building2 size={17} />}
        defaultOpen={false}
        sensitive
        locked={!branchesUnlocked}
        helpTitle="مدیریت شعبه‌ها و واحدها"
        helpTips={[
          "واحدهای اصلی (شعبه ۱، مرکزی و انبار) قابل حذف نیستند ولی نام نمایشی آن‌ها قابل ویرایش است.",
          "برای افزودن شعبه جدید، یک کد انگلیسی کوتاه (مثل branch2) و نام فارسی وارد کرده و ذخیره کنید.",
        ]}
        onToggleOpen={(isOpen) => {
          if (!isOpen) {
            setBranchesUnlocked(false);
            setConfirmDeleteBranch(null);
          }
        }}
      >
        {canEdit && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] p-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#002D1E]">
              {branchesUnlocked ? (
                <Unlock size={14} className="text-amber-700" />
              ) : (
                <Lock size={14} className="text-[#445140]" />
              )}
              <span>{branchesUnlocked ? "ویرایش شعبه‌ها باز است" : "تغییر شعبه‌ها قفل است"}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setBranchesUnlocked((v) => !v);
                setConfirmDeleteBranch(null);
              }}
              className={`px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                branchesUnlocked ? "bg-amber-600 text-white" : "bg-[#002D1E] text-white"
              }`}
            >
              {branchesUnlocked ? <Lock size={12} /> : <Unlock size={12} />}
              <span>{branchesUnlocked ? "قفل مجدد" : "باز کردن قفل"}</span>
            </button>
          </div>
        )}

        <div className="space-y-2">
          {branchEntries.map(([locKey, locLabel]) => {
            const isCore =
              locKey === "branch1" || locKey === "central" || locKey === "warehouse";
            const isDeleting = confirmDeleteBranch === locKey;
            return (
              <div
                key={locKey}
                className="bg-[#F7FBF4] border border-[#DCE6D3] rounded-xl p-2.5 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] bg-white border border-[#DCE6D3] px-2 py-1.5 rounded-lg text-[#445140] shrink-0">
                    {locKey}
                  </span>
                  <input
                    disabled={!canEdit || !branchesUnlocked}
                    value={locLabel}
                    onChange={(e) =>
                      setBrandForm({
                        ...brandForm,
                        locations: {
                          ...brandForm.locations,
                          [locKey]: e.target.value,
                        },
                      })
                    }
                    className="flex-1 min-w-0 bg-white border border-[#DCE6D3] rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#002D1E] disabled:opacity-70"
                  />
                  {!isCore && canEdit && branchesUnlocked && !isDeleting && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteBranch(locKey)}
                      aria-label={`حذف ${locLabel}`}
                      className="p-2 text-red-600 hover:bg-red-50 rounded-lg shrink-0"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>

                {isDeleting && branchesUnlocked && (
                  <div className="rounded-lg bg-red-50 border border-red-200 p-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-red-800">شعبه «{locLabel}» حذف شود؟</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => removeBranchLocation(locKey)}
                        className="bg-red-600 text-white rounded-lg px-3 py-1 text-xs font-semibold"
                      >
                        تأیید حذف
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteBranch(null)}
                        className="bg-white border border-[#DCE6D3] text-[#445140] rounded-lg px-3 py-1 text-xs"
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

        {canEdit && branchesUnlocked && (
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr_auto] gap-2">
              <input
                dir="ltr"
                value={newLocKey}
                onChange={(e) => setNewLocKey(e.target.value)}
                placeholder="کد (branch2)"
                className="border border-[#DCE6D3] rounded-xl px-3 py-2.5 text-xs bg-white"
              />
              <input
                value={newLocLabel}
                onChange={(e) => setNewLocLabel(e.target.value)}
                placeholder="نام فارسی (مثلاً شعبه ۲ - نیاوران)"
                className="border border-[#DCE6D3] rounded-xl px-3 py-2.5 text-xs bg-white"
              />
              <button
                type="button"
                onClick={addBranchLocation}
                className="bg-[#3F7D4C] text-white rounded-xl px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap"
              >
                + افزودن
              </button>
            </div>
            <button
              type="button"
              onClick={saveBranches}
              className="w-full bg-[#002D1E] text-white rounded-xl py-2.5 text-xs font-semibold"
            >
              ذخیره تغییرات شعبه‌ها
            </button>
          </div>
        )}

        {branchesSaved && (
          <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
            {branchesSaved}
          </div>
        )}
      </SettingsAccordion>

      {/* ۵. سرویس و تنظیمات پیامک (قفل محافظتی + تأیید ذخیره) */}
      <SettingsAccordion
        title="سرویس و تنظیمات پیامک"
        summary={smsStatusSummary}
        icon={<Send size={17} />}
        defaultOpen={false}
        sensitive
        locked={!smsUnlocked}
        helpTitle="راهنمای تنظیمات پیامک"
        helpTips={[
          "در پیامک فارسی (یونیکد)، هر بخش حدود ۷۰ تا ۱۴۰ کاراکتر ظرفیت دارد؛ با فعال بودن ارسال چندمرحله‌ای، سفارش‌های پرقلم بدون بریده شدن در بخش‌های متوالی ارسال می‌شوند.",
          "اگر کد پترن (BodyId) خالی باشد، ارسال از طریق خط پیام آزاد انجام می‌شود.",
          "برای جلوگیری از قطع ناخواستهٔ اطلاع‌رسانی، ویرایش تنظیمات پیامک و کد پترن‌ها قفل است و پس از باز کردن قفل و تأیید نهایی ذخیره می‌شود.",
        ]}
        onToggleOpen={(isOpen) => {
          if (!isOpen) {
            setSmsUnlocked(false);
            setConfirmSaveSms(false);
          }
        }}
      >
        {/* خلاصه وضعیت سرویس */}
        <div className="rounded-xl bg-[#F7FBF4] border border-[#DCE6D3] p-3 space-y-2 text-xs">
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
            <div className="flex justify-between gap-2">
              <span className="text-[#6E7D66]">ارائه‌دهنده</span>
              <span className="font-mono font-semibold text-[#002D1E]">
                {status?.provider || "—"}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#6E7D66]">پیکربندی سرور</span>
              <span
                className={`font-semibold ${
                  status?.configured ? "text-emerald-700" : "text-red-700"
                }`}
              >
                {status?.configured ? "متصل" : "تنظیم‌نشده"}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#6E7D66]">حالت تمرینی</span>
              <span
                className={`font-semibold ${
                  status?.dryRun ? "text-orange-700" : "text-emerald-700"
                }`}
              >
                {status?.dryRun ? "روشن" : "خاموش"}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#6E7D66]">خط ارسال</span>
              <span className="font-mono text-[#002D1E] truncate">
                {status?.sender || "—"}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onTestSms}
            className="w-full bg-white border border-[#DCE6D3] hover:bg-[#EAF6F3] text-[#002D1E] rounded-xl py-2.5 text-xs font-semibold transition"
          >
            {canEdit ? "ارسال آزمایشی / پیام آزاد" : "ارسال پیامک"}
          </button>
        </div>

        {/* قفل محافظتی ویرایش پیامک */}
        {canEdit ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] p-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#002D1E]">
              {smsUnlocked ? (
                <Unlock size={14} className="text-amber-700" />
              ) : (
                <Lock size={14} className="text-[#445140]" />
              )}
              <span>
                {smsUnlocked
                  ? "ویرایش تنظیمات و پترن‌های پیامک باز است"
                  : "تنظیمات حساس پیامک قفل است"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setSmsUnlocked((v) => !v);
                setConfirmSaveSms(false);
              }}
              className={`px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                smsUnlocked ? "bg-amber-600 text-white" : "bg-[#002D1E] text-white"
              }`}
            >
              {smsUnlocked ? <Lock size={12} /> : <Unlock size={12} />}
              <span>{smsUnlocked ? "قفل مجدد" : "باز کردن قفل"}</span>
            </button>
          </div>
        ) : (
          <div className="text-xs text-[#445140] bg-[#EAF6F3] border border-[#DCE6D3] rounded-xl px-3 py-2">
            تغییر تنظیمات پیامک فقط در دسترس مدیرعامل است.
          </div>
        )}

        {/* سوئیچ‌های ارسال */}
        <div className="space-y-1.5">
          {[
            ["enabled", "پیامک فعال باشد", !!form.enabled],
            ["autoOnShip", "ارسال خودکار هنگام «ارسال شد»", !!form.autoOnShip],
            ["autoOnReceive", "ارسال خودکار هنگام «تأیید دریافت»", !!form.autoOnReceive],
            ["multiPartSms", "ارسال چندمرحله‌ای برای سفارش‌های پرقلم", form.multiPartSms !== false],
          ].map(([field, label, checked]) => (
            <label
              key={field as string}
              className={`flex items-center justify-between gap-2 rounded-xl border border-[#DCE6D3] px-3 py-2.5 min-h-[44px] text-xs ${
                canEdit && smsUnlocked ? "bg-white cursor-pointer" : "bg-gray-50/60 opacity-75"
              }`}
            >
              <span className="text-[#002D1E]">{label as string}</span>
              <input
                type="checkbox"
                disabled={!canEdit || !smsUnlocked}
                checked={checked as boolean}
                onChange={(e) => setForm({ ...form, [field as string]: e.target.checked })}
                className="w-4 h-4 shrink-0"
              />
            </label>
          ))}

          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#DCE6D3] bg-[#F7FBF4] px-3 py-2 text-xs">
            <span className="text-[#445140]">سقف کاراکتر هر بخش (پیشنهادی ۱۴۰)</span>
            <input
              type="number"
              min={70}
              max={260}
              disabled={!canEdit || !smsUnlocked}
              value={form.partCharLimit || 140}
              onChange={(e) =>
                setForm({ ...form, partCharLimit: Number(e.target.value) || 140 })
              }
              className="w-20 border border-[#DCE6D3] rounded-lg px-2 py-1.5 text-center tabular-nums bg-white disabled:opacity-60"
            />
          </div>
        </div>

        {/* گیرندگان */}
        <div className="space-y-2.5 pt-1">
          <div className="text-xs font-bold text-[#002D1E]">شماره گیرندگان</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {Object.entries(brandForm.locations || BASE_LOCATIONS).map(([locKey, locLabel]) => (
              <div key={locKey}>
                <label className="text-[11px] text-[#445140]">{locLabel}</label>
                <input
                  dir="ltr"
                  disabled={!canEdit || !smsUnlocked}
                  value={toText(form.recipients?.[locKey])}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      recipients: {
                        ...form.recipients,
                        [locKey]: fromText(e.target.value),
                      },
                    })
                  }
                  placeholder="0912…, 0913…"
                  className="mt-1 w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs font-mono bg-white disabled:opacity-60"
                />
              </div>
            ))}
            <div className="sm:col-span-2">
              <label className="text-[11px] text-[#445140]">شماره‌های عمومی</label>
              <input
                dir="ltr"
                disabled={!canEdit || !smsUnlocked}
                value={toText(form.extraNumbers)}
                onChange={(e) => setForm({ ...form, extraNumbers: fromText(e.target.value) })}
                placeholder="0912…"
                className="mt-1 w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs font-mono bg-white disabled:opacity-60"
              />
            </div>
          </div>
        </div>

        {/* قالب‌ها و کد پترن */}
        <div className="space-y-3 pt-1">
          <div className="text-xs font-bold text-[#002D1E]">قالب‌ها و پترن‌های خدماتی</div>
          {["order_created", "order_shipped", "order_received"].map((k) => (
            <div
              key={k}
              className="rounded-xl border border-[#DCE6D3] bg-[#F7FBF4]/60 p-3 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#002D1E]">
                  {k === "order_created"
                    ? "ثبت درخواست"
                    : k === "order_shipped"
                    ? "ارسال سفارش"
                    : "تأیید دریافت"}
                </label>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-[#6E7D66]">BodyId:</span>
                  <input
                    dir="ltr"
                    inputMode="numeric"
                    disabled={!canEdit || !smsUnlocked}
                    value={pat(k).id}
                    onChange={(e) =>
                      setPat(k, { id: e.target.value.replace(/[^0-9]/g, "") })
                    }
                    placeholder="اختیاری"
                    className="w-24 border border-[#DCE6D3] rounded-lg px-2 py-1 text-xs font-mono bg-white disabled:opacity-60"
                  />
                </div>
              </div>

              <textarea
                dir="rtl"
                disabled={!canEdit || !smsUnlocked}
                rows={2}
                value={form.templates?.[k] || ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    templates: { ...form.templates, [k]: e.target.value },
                  })
                }
                className="w-full border border-[#DCE6D3] rounded-xl px-3 py-2 text-xs leading-6 bg-white disabled:opacity-60"
              />

              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10px] text-[#6E7D66] shrink-0">متغیرها:</span>
                {pat(k).vars.map((v: string, i: number) => (
                  <span
                    key={i}
                    className="inline-flex items-center bg-white border border-[#DCE6D3] rounded-lg px-1.5 py-0.5"
                  >
                    <span className="text-[10px] font-mono text-gray-400">{`{${i}}`}</span>
                    <select
                      disabled={!canEdit || !smsUnlocked}
                      value={v}
                      onChange={(e) => {
                        const vars = [...pat(k).vars];
                        vars[i] = e.target.value;
                        setPat(k, { vars });
                      }}
                      className="text-[10px] bg-transparent border-0 p-0"
                    >
                      {PAT_VARS.map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                    {canEdit && smsUnlocked && pat(k).vars.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPat(k, {
                            vars: pat(k).vars.filter((_: any, j: number) => j !== i),
                          })
                        }
                        className="text-gray-400 hover:text-red-600 px-1"
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
                {canEdit && smsUnlocked && pat(k).vars.length < 5 && (
                  <button
                    type="button"
                    onClick={() => setPat(k, { vars: [...pat(k).vars, "count"] })}
                    className="text-[10px] border border-dashed border-[#DCE6D3] bg-white rounded-lg px-2 py-0.5 text-[#002D1E]"
                  >
                    ＋ متغیر
                  </button>
                )}
              </div>

              {pat(k).id && canEdit && (
                <div className="pt-1 flex items-center gap-1.5 flex-wrap">
                  <input
                    dir="ltr"
                    value={testTo}
                    onChange={(e) => setTestTo(e.target.value.replace(/[^0-9]/g, ""))}
                    placeholder="شمارهٔ تست (09...)"
                    className="w-36 text-[11px] border border-[#DCE6D3] rounded-lg px-2.5 py-1.5 bg-white tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => runPatternTest(k)}
                    className="text-[11px] bg-[#002D1E] text-white rounded-lg px-3 py-1.5 font-medium whitespace-nowrap"
                  >
                    تست پترن
                  </button>
                  {testOut[k] && (
                    <span
                      className={`text-[10px] ${
                        testOut[k].busy
                          ? "text-gray-500"
                          : testOut[k].ok
                          ? "text-emerald-700"
                          : "text-red-700"
                      }`}
                    >
                      {testOut[k].busy
                        ? "در حال ارسال…"
                        : testOut[k].ok
                        ? `✓ ثبت شد (${(testOut[k].values || []).join(" ; ")})`
                        : `✗ ${testOut[k].hint || "خطا"}${testOut[k].code ? ` (${testOut[k].code})` : ""}`}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* ذخیره با تأیید دومرحله‌ای */}
        {canEdit && smsUnlocked && (
          !confirmSaveSms ? (
            <button
              type="button"
              onClick={() => setConfirmSaveSms(true)}
              className="w-full bg-[#002D1E] text-white rounded-xl py-3 text-xs font-semibold"
            >
              ذخیره تنظیمات پیامک
            </button>
          ) : (
            <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 space-y-2 text-xs">
              <div className="flex items-start gap-2 text-amber-950">
                <ShieldAlert size={15} className="shrink-0 text-amber-700 mt-0.5" />
                <span>تنظیمات جدید پیامک و کد پترن‌ها روی سرور ذخیره شوند؟</span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={executeSaveSms}
                  className="flex-1 bg-amber-700 text-white rounded-xl py-2 text-xs font-semibold"
                >
                  تأیید و ذخیره نهایی
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmSaveSms(false)}
                  className="px-4 bg-white border border-[#DCE6D3] text-[#445140] rounded-xl py-2 text-xs"
                >
                  انصراف
                </button>
              </div>
            </div>
          )
        )}

        {smsSaved && (
          <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
            {smsSaved}
          </div>
        )}
      </SettingsAccordion>

      {/* ۶. گزارش آخرین پیامک‌ها */}
      <SettingsAccordion
        title="گزارش آخرین پیامک‌ها"
        summary={`${(log || []).length} پیامک ثبت‌شده`}
        icon={<History size={17} />}
        defaultOpen={false}
        headerExtra={
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onReloadLog();
            }}
            aria-label="به‌روزرسانی گزارش پیامک‌ها"
            title="به‌روزرسانی"
            className="w-7 h-7 rounded-lg border border-[#DCE6D3] bg-[#F7FBF4] hover:bg-white flex items-center justify-center text-[#002D1E]"
          >
            <RefreshCw size={13} />
          </button>
        }
      >
        {!(log || []).length ? (
          <div className="text-center text-xs text-gray-500 py-6">پیامکی ثبت نشده است.</div>
        ) : (
          <div className="space-y-2 max-h-80 overflow-auto">
            {(log || []).map((e) => (
              <div
                key={e.id}
                className={`text-[11px] border rounded-xl p-2.5 space-y-1 ${
                  e.ok ? "bg-emerald-50/60 border-emerald-200" : "bg-red-50/70 border-red-200"
                }`}
              >
                <div className="flex flex-wrap justify-between gap-1 text-[#002D1E] font-medium">
                  <span>
                    {e.atLabel} · {e.by}
                  </span>
                  <span className="text-[10px]">
                    {e.pattern ? `پترن ${e.pattern} · ` : ""}
                    {e.totalParts > 1 ? `بخش ${e.partIndex}/${e.totalParts} · ` : ""}
                    {e.ok ? (e.dryRun ? "تمرینی" : "ارسال شد") : "خطا"}
                  </span>
                </div>
                <div className="text-[#445140] leading-5">{e.message}</div>
                <div className="text-[10px] text-[#6E7D66] tabular-nums">
                  {(e.to || []).join(", ")}
                  {e.orderCode ? ` · سفارش ${e.orderCode}` : ""}
                </div>
                {e.error && <div className="text-red-700 leading-5">{e.error}</div>}
                {!e.ok && onRetrySms && (
                  <button
                    type="button"
                    onClick={() => onRetrySms(e)}
                    className="mt-1 inline-flex items-center gap-1 bg-white border border-red-300 text-red-700 rounded-lg px-2.5 py-1.5 text-[10px] font-semibold"
                  >
                    <RefreshCw size={11} /> تلاش مجدد
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </SettingsAccordion>
    </div>
  );
}
