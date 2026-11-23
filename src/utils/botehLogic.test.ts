import test from "node:test";
import assert from "node:assert/strict";
import {
  toEnglishDigits,
  normalizePhone,
  shortBranchLabel,
  orderVars,
  renderTemplate,
  applyInventoryDelta,
  splitOrderItemsIntoChunks,
  splitPlainMessage,
  computeStocktakeDiffs,
  computeSmartOrderSuggestions,
  itemSkuCode,
  matchItemByScanOrQuery,
  computeItemKardex,
  ACTION_TO_STATUS,
  resolveBrandFeatures,
  resolveBrandTheme,
} from "./botehLogic";

test("toEnglishDigits converts Persian and Arabic digits to English", () => {
  assert.equal(toEnglishDigits("۰۹۱۲۳۴۵۶۷۸۹"), "09123456789");
  assert.equal(toEnglishDigits("٠٩١٢٣٤٥٦٧٨٩"), "09123456789");
});

test("normalizePhone normalizes various Iranian mobile formats", () => {
  assert.equal(normalizePhone("09123456789"), "09123456789");
  assert.equal(normalizePhone("+989123456789"), "09123456789");
  assert.equal(normalizePhone("00989123456789"), "09123456789");
  assert.equal(normalizePhone("9123456789"), "09123456789");
  assert.equal(normalizePhone("۰۹۱۲-۳۴۵-۶۷۸۹"), "09123456789");
  assert.equal(normalizePhone("12345"), "");
});

test("shortBranchLabel strips redundant 'شعبه ' prefix for pattern 573291", () => {
  assert.equal(shortBranchLabel("شعبه ۱"), "۱");
  assert.equal(shortBranchLabel("شعبه مرکزی"), "مرکزی");
  assert.equal(shortBranchLabel("انبار مرکزی"), "انبار مرکزی");
});

test("splitOrderItemsIntoChunks splits long order item lists into multi-part SMS chunks without losing items", () => {
  const longItems = [
    { itemId: "1", name: "موز", unit: "کارتن", quantity: 1 },
    { itemId: "2", name: "سیب", unit: "سبد", quantity: 4 },
    { itemId: "3", name: "نسکافه", unit: "کیلو", quantity: 2 },
    { itemId: "4", name: "درب کاسه کیلویی", unit: "کارتن", quantity: 1 },
    { itemId: "5", name: "بطری ۰.۵ لیتری", unit: "بسته", quantity: 1 },
    { itemId: "6", name: "قیف مینیاتوری", unit: "عدد", quantity: 100 },
    { itemId: "7", name: "وایتکس", unit: "عدد", quantity: 1 },
    { itemId: "8", name: "چیپس", unit: "بسته", quantity: 10 },
    { itemId: "9", name: "ذرت منجمد", unit: "بسته", quantity: 2 },
    { itemId: "10", name: "پنیر پیتزا مطهر", unit: "بسته", quantity: 2 },
  ];
  const chunks = splitOrderItemsIntoChunks(longItems, 120);
  assert.equal(chunks.length, 2);
  assert.ok(chunks[0].startsWith("(بخش 1/2)"));
  assert.ok(chunks[1].startsWith("(بخش 2/2)"));
  assert.ok(chunks[1].includes("پنیر پیتزا مطهر ×2 بسته"));
});

test("splitPlainMessage splits long plain messages cleanly across multiple parts", () => {
  const msg =
    "بوته | سفارش EDE123 برای شعبه ۱ ارسال شد: موز ×1 کارتن، سیب ×4 سبد، نسکافه ×2 کیلو، درب کاسه کیلویی ×1 کارتن، بطری ۰.۵ لیتری ×1 بسته، قیف مینیاتوری ×100 عدد، وایتکس ×1 عدد، چیپس ×10 بسته، ذرت منجمد ×2 بسته، پنیر پیتزا مطهر ×2 بسته";
  const parts = splitPlainMessage(msg, 130);
  assert.equal(parts.length, 2);
  assert.ok(parts[0].startsWith("(1/2)"));
  assert.ok(parts[1].startsWith("(2/2)"));
});

test("orderVars and renderTemplate produce expected Persian SMS text", () => {
  const sampleOrder = {
    id: "abc123xyz789",
    sourceLocation: "branch1",
    sourceLabel: "شعبه ۱",
    status: "ارسال شد",
    items: [
      { itemId: "1", name: "پسته", unit: "کیلوگرم", quantity: 3 },
      { itemId: "2", name: "وانیل", unit: "کیلوگرم", quantity: 2 },
    ],
  };
  const varsPlain = orderVars(sampleOrder, false);
  assert.equal(varsPlain.code, "XYZ789");
  assert.equal(varsPlain.branch, "شعبه ۱");
  assert.equal(varsPlain.count, 2);
  assert.equal(
    renderTemplate("بوته | سفارش {code} برای {branch} ارسال شد: {items}", varsPlain),
    "بوته | سفارش XYZ789 برای شعبه ۱ ارسال شد: پسته ×3 کیلوگرم، وانیل ×2 کیلوگرم"
  );

  const varsPattern = orderVars(sampleOrder, true);
  assert.equal(varsPattern.branch, "۱");
});

test("applyInventoryDelta respects shippedQty and receivedQty during partial fulfillment", () => {
  const initial = [
    { id: "item1", category: "جلاتو", name: "پسته", unit: "کیلوگرم", quantity: 10, minThreshold: 2 },
    { id: "item2", category: "جلاتو", name: "وانیل", unit: "کیلوگرم", quantity: 2, minThreshold: 2 },
  ];
  const orderItems = [
    { itemId: "item1", name: "پسته", unit: "کیلوگرم", quantity: 8, shippedQty: 6, receivedQty: 5 },
    { itemId: "item2", name: "وانیل", unit: "کیلوگرم", quantity: 5, shippedQty: 2, receivedQty: 2 },
  ];
  // Out deducts shippedQty (6 and 2)
  const outRes = applyInventoryDelta(initial, orderItems, "out");
  assert.equal(outRes.touched, 2);
  assert.equal(outRes.next[0].quantity, 4);
  assert.equal(outRes.next[1].quantity, 0);

  // In adds receivedQty (5 and 2)
  const inRes = applyInventoryDelta(outRes.next, orderItems, "in");
  assert.equal(inRes.next[0].quantity, 9);
  assert.equal(inRes.next[1].quantity, 2);
});

test("computeStocktakeDiffs detects inventory discrepancies accurately", () => {
  const inv = [
    { id: "1", category: "میوه تازه", name: "موز", unit: "کارتن", quantity: 10, minThreshold: 3, unitPrice: 500000 },
    { id: "2", category: "میوه تازه", name: "سیب", unit: "سبد", quantity: 5, minThreshold: 2, unitPrice: 300000 },
  ];
  const diffs = computeStocktakeDiffs(inv, { "1": 8, "2": 5 });
  assert.equal(diffs.length, 1);
  assert.equal(diffs[0].id, "1");
  assert.equal(diffs[0].diff, -2);
  assert.equal(diffs[0].valueDiff, -1000000);
});

test("computeSmartOrderSuggestions recommends items below threshold factoring in past order usage", () => {
  const inv = [
    { id: "m1", category: "میوه تازه", name: "موز", unit: "کارتن", quantity: 1, minThreshold: 4 },
    { id: "m2", category: "میوه تازه", name: "سیب", unit: "سبد", quantity: 10, minThreshold: 3 },
  ];
  const orders = [
    {
      id: "o1",
      sourceLocation: "branch1",
      requestedBy: "امیر",
      createdAt: "",
      createdAtMs: 1,
      status: "دریافت شد",
      items: [{ itemId: "m1", name: "موز", unit: "کارتن", quantity: 12 }],
      history: [],
    },
  ];
  const sugs = computeSmartOrderSuggestions(inv, orders, "branch1");
  assert.equal(sugs.length, 1);
  assert.equal(sugs[0].itemId, "m1");
  assert.equal(sugs[0].quantity, 12);
});

test("ACTION_TO_STATUS maps all order actions cleanly", () => {
  assert.equal(ACTION_TO_STATUS.load, "در حال بارگیری");
  assert.equal(ACTION_TO_STATUS.ship, "ارسال شد");
  assert.equal(ACTION_TO_STATUS.quick_ship, "ارسال شد");
  assert.equal(ACTION_TO_STATUS.receive, "دریافت شد");
});

test("itemSkuCode and matchItemByScanOrQuery resolve barcode, SKU, and Persian voice queries", () => {
  const inv = [
    { id: "جلاتو__پسته", category: "جلاتو", name: "پسته", unit: "کیلوگرم", quantity: 5, minThreshold: 2 },
    { id: "شیر__ساده", category: "شیر", name: "شیر دستگاه ساده", unit: "لیتر", quantity: 10, minThreshold: 3, barcode: "MILK-01" },
  ];
  const pSku = itemSkuCode(inv[0]);
  assert.match(pSku, /^BT-\d{4}$/);
  assert.equal(itemSkuCode(inv[1]), "MILK-01");

  // Match by auto SKU or numeric part
  assert.equal(matchItemByScanOrQuery(inv, pSku)[0]?.name, "پسته");
  assert.equal(matchItemByScanOrQuery(inv, pSku.replace("BT-", ""))[0]?.name, "پسته");
  // Match by custom barcode
  assert.equal(matchItemByScanOrQuery(inv, "milk-01")[0]?.name, "شیر دستگاه ساده");
  // Match by Persian voice query with punctuation
  assert.equal(matchItemByScanOrQuery(inv, "پسته،")[0]?.name, "پسته");
});

test("computeItemKardex aggregates inflows, outflows, and waste events for an item", () => {
  const item = { id: "جلاتو__پسته", name: "پسته", unit: "کیلوگرم" };
  const orders = [
    {
      id: "ord100",
      sourceLocation: "branch1",
      sourceLabel: "شعبه ۱",
      requestedBy: "امیر",
      createdAt: "۰۸/۳۰، ۱۲:۰۰",
      createdAtMs: 1000,
      status: "دریافت شد",
      items: [{ itemId: "جلاتو__پسته", name: "پسته", unit: "کیلوگرم", quantity: 4, shippedQty: 4, receivedQty: 4 }],
      history: [],
    },
  ];
  const wasteLog = [
    {
      id: "w1",
      at: "۰۸/۳۰، ۱۴:۰۰",
      atMs: 2000,
      location: "branch1",
      locationLabel: "شعبه ۱",
      itemId: "جلاتو__پسته",
      itemName: "پسته",
      category: "جلاتو",
      unit: "کیلوگرم",
      quantity: 1,
      unitPrice: 0,
      reason: "خرابی / فساد",
      note: "",
      by: "امیر",
    },
  ];
  const branchEvents = computeItemKardex(item, orders, wasteLog, "branch1");
  assert.equal(branchEvents.length, 2);
  assert.equal(branchEvents[0].type, "waste");
  assert.equal(branchEvents[1].type, "in");

  const centralEvents = computeItemKardex(item, orders, wasteLog, "central");
  assert.equal(centralEvents.length, 1);
  assert.equal(centralEvents[0].type, "out");
});

test("resolveBrandFeatures and resolveBrandTheme apply defaults and respect overrides", () => {
  const defaultFeatures = resolveBrandFeatures(null);
  assert.equal(defaultFeatures.showVoiceSearch, true);
  assert.equal(defaultFeatures.showQrScanner, true);
  assert.equal(defaultFeatures.showReportsTab, true);

  const customFeatures = resolveBrandFeatures({
    brandName: "کافه تست",
    tagline: "تست",
    locations: { branch1: "شعبه ۱" },
    features: {
      ...defaultFeatures,
      showVoiceSearch: false,
      showQrScanner: false,
    },
  });
  assert.equal(customFeatures.showVoiceSearch, false);
  assert.equal(customFeatures.showQrScanner, false);
  assert.equal(customFeatures.showStocktake, true);

  assert.equal(resolveBrandTheme("espresso").primary, "#2C1810");
  assert.equal(resolveBrandTheme("ocean").primary, "#0F2942");
  assert.equal(resolveBrandTheme("berry").primary, "#3B0D1E");
  assert.equal(resolveBrandTheme(undefined).id, "boteh");
});

import {
  DEFAULT_BOTEH_EMPLOYEES,
  DEFAULT_CLOSING_CHECKLIST,
  DEFAULT_DUTY_SYMBOLS,
  resolveHrState,
  computeEmployeeKpiList,
} from "./hrLogic";

test("resolveHrState pre-populates Boteh's 11 employees, 6 duty symbols, and 6-section closing checklist", () => {
  const state = resolveHrState(null);
  assert.equal(state.employees.length, 11);
  assert.equal(state.dutySymbols.length, 6);
  assert.equal(state.checklistSections.length, 6);
  assert.equal(DEFAULT_BOTEH_EMPLOYEES[0].name, "آقا رضا");
  assert.equal(DEFAULT_BOTEH_EMPLOYEES[10].name, "آقا علی کریمی");
  assert.equal(DEFAULT_DUTY_SYMBOLS[0].label, "سرویس بهداشتی");
  assert.equal(DEFAULT_CLOSING_CHECKLIST[2].title, "طبقه بک (آشپزخانه و آماده‌سازی)");
});

test("computeEmployeeKpiList calculates accurate KPI scores from base score, rewards, notices, warnings, and checklists", () => {
  const baseState = resolveHrState(null);
  const customState = {
    ...baseState,
    behaviorLogs: [
      {
        id: "b1",
        employeeId: "emp-alimardiha",
        employeeName: "آقا علی مردیها",
        kind: "reward" as const,
        category: "نظم و تعهد کاری",
        note: "تحویل بی‌نقص انبار",
        points: 10,
        recordedBy: "علی کاشی",
        dateLabel: "۱۴۰۴/۰۹/۰۵",
        createdAtMs: 1000,
        location: "branch1",
      },
      {
        id: "b2",
        employeeId: "emp-sajjad",
        employeeName: "آقا سجاد",
        kind: "warning" as const,
        category: "خاموشی و ایمنی تجهیزات",
        note: "فراموشی شیر گاز",
        points: -15,
        recordedBy: "سرپرست شعبه",
        dateLabel: "۱۴۰۴/۰۹/۰۵",
        createdAtMs: 2000,
        location: "branch1",
      },
    ],
    checklistSubmissions: [
      {
        id: "chk-1",
        dateLabel: "۱۴۰۴/۰۹/۰۵",
        createdAtMs: 1500,
        location: "branch1",
        submittedBy: "آقا علی مردیها",
        responsibleEmployeeId: "emp-alimardiha",
        responsibleEmployeeName: "آقا علی مردیها",
        checkedItemIds: ["f3-1", "f3-2", "f3-3"],
        totalItems: 3,
        completionPercent: 100,
        missingCriticalCount: 0,
        supervisorStatus: "approved" as const,
        supervisorBy: "سرپرست شعبه",
      },
    ],
  };

  const kpis = computeEmployeeKpiList(customState);
  const ali = kpis.find((k) => k.employee.id === "emp-alimardiha");
  const sajjad = kpis.find((k) => k.employee.id === "emp-sajjad");
  assert.ok(ali);
  assert.ok(sajjad);
  assert.ok(ali.totalScore > 85);
  assert.equal(ali.rewardPoints, 10);
  assert.equal(ali.checklistBonusPoints, 3);
  assert.equal(sajjad.penaltyPoints, 15);
  assert.ok(ali.totalScore > sajjad.totalScore);
});


