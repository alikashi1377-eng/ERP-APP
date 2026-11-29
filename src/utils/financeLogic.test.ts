import test from "node:test";
import assert from "node:assert/strict";
import {
  computeClosingTotals,
  computeSupplierDebtSummary,
  classifyChecks,
  computeBranchVarianceAnalysis,
  isoDaysFromNow,
  createDefaultFinanceState,
  validateSayyadId,
  getFinancePermissions,
  filterFinanceForRole,
  mergeFinanceWriteForRole,
} from "./financeLogic";

test("computeClosingTotals includes cardToCardSales, average ticket, net cash, and variance", () => {
  const res = computeClosingTotals({
    posSales: 28000000,
    cardToCardSales: 2000000,
    cashSales: 5000000,
    onlineSales: 10000000,
    pettyCash: 700000,
    expectedTotal: 45500000,
    receiptCount: 225,
  });

  assert.equal(res.actualTotal, 45000000);
  assert.equal(res.netCashInDrawer, 4300000);
  assert.equal(res.variance, -500000);
  assert.equal(res.averageTicket, 200000);
  assert.equal(res.hasAbnormalVariance, false);
});

test("validateSayyadId validates 16-digit Iranian Sayyad ID and formats cleanly", () => {
  const ok = validateSayyadId("۶۴۰۱۸۲۹۳۷۴۶۵۱۰۲۹");
  assert.equal(ok.valid, true);
  assert.equal(ok.digits, "6401829374651029");
  assert.equal(ok.formatted, "6401-8293-7465-1029");

  const short = validateSayyadId("123456");
  assert.equal(short.valid, false);
});

test("computeSupplierDebtSummary tracks remaining debt and synced inventory count", () => {
  const summary = computeSupplierDebtSummary([
    {
      id: "1",
      supplierName: "لبنیات دشت",
      category: "لبنیات و شیر",
      dateLabel: "۱۴۰۴/۰۹/۰۱",
      totalAmount: 10000000,
      paidAmount: 4000000,
      syncedToInventory: true,
      location: "central",
      recordedBy: "مدیر",
      createdAtMs: 1,
    },
    {
      id: "2",
      supplierName: "پخش میوه",
      category: "میوه و صیفی",
      dateLabel: "۱۴۰۴/۰۹/۰۴",
      totalAmount: 8000000,
      paidAmount: 0,
      syncedToInventory: false,
      location: "branch1",
      recordedBy: "سرپرست",
      createdAtMs: 3,
    },
  ]);

  assert.equal(summary.totalDebt, 14000000);
  assert.equal(summary.openInvoicesCount, 2);
  assert.equal(summary.syncedToInventoryCount, 1);
});

test("classifyChecks counts overdue, due_soon, and unregistered Sayyad checks", () => {
  const now = new Date("2026-11-25T12:00:00Z").getTime();
  const res = classifyChecks(
    [
      {
        id: "c1",
        type: "payable",
        payee: "A",
        bankName: "بانک ملت",
        checkNumber: "1",
        sayyadStatus: "unregistered",
        amount: 5000000,
        dueDateIso: isoDaysFromNow(-2, now),
        dueDateLabel: "—",
        status: "pending",
        createdAtMs: now,
      },
      {
        id: "c2",
        type: "payable",
        payee: "B",
        bankName: "بانک سامان",
        checkNumber: "2",
        sayyadId: "1234567890123456",
        sayyadStatus: "confirmed",
        amount: 7000000,
        dueDateIso: isoDaysFromNow(4, now),
        dueDateLabel: "—",
        status: "pending",
        createdAtMs: now,
      },
    ],
    now
  );

  assert.equal(res.overdueCount, 1);
  assert.equal(res.dueSoonCount, 1);
  assert.equal(res.unregisteredSayyadCount, 1);
});

test("computeBranchVarianceAnalysis computes gross profit, fixed expenses, net profit, and inventory asset value", () => {
  const report = computeBranchVarianceAnalysis({
    location: "branch1",
    closings: [
      {
        id: "cl1",
        dateIso: "2026-11-25",
        dateLabel: "۱۴۰۵/۰۹/۰۴",
        location: "branch1",
        posSales: 18000000,
        cashSales: 2000000,
        onlineSales: 0,
        pettyCash: 500000,
        expectedTotal: 20600000,
        recordedBy: "کارمند",
        createdAtMs: 1,
      },
    ],
    orders: [
      {
        id: "o1",
        sourceLocation: "branch1",
        requestedBy: "سرپرست",
        createdAt: "امروز",
        createdAtMs: 1,
        status: "دریافت شد",
        items: [{ itemId: "it1", name: "پسته", unit: "کیلو", quantity: 10, receivedQty: 10 }],
        history: [],
      },
    ],
    wasteLog: [
      {
        id: "w1",
        at: "امروز",
        atMs: 1,
        location: "branch1",
        locationLabel: "شعبه ۱",
        itemId: "it1",
        itemName: "پسته",
        category: "جلاتو",
        unit: "کیلو",
        quantity: 2,
        unitPrice: 500000,
        reason: "فساد",
        by: "کارمند",
      },
    ],
    invoices: [],
    inventory: [
      {
        id: "it1",
        category: "جلاتو",
        name: "پسته",
        unit: "کیلو",
        quantity: 4,
        minThreshold: 2,
        unitPrice: 1000000,
      },
    ],
    fixedExpenses: [
      {
        id: "fx1",
        title: "اجاره",
        category: "اجاره",
        amount: 3000000,
        location: "branch1",
        paidThisMonth: true,
      },
    ],
    targetCogsPercent: 34,
    maxWastePercent: 3,
  });

  assert.equal(report.totalSales, 20000000);
  assert.equal(report.currentInventoryAssetValue, 4000000);
  assert.equal(report.fixedExpensesTotal, 3000000);
  assert.equal(report.estimatedGrossProfit, 20000000 - 11000000 - 500000);
  assert.equal(report.estimatedNetProfit, report.estimatedGrossProfit - 3000000);
  assert.equal(report.anomalyLevel, "alert");
});

test("createDefaultFinanceState starts clean with zero demo records", () => {
  const def = createDefaultFinanceState();
  assert.deepEqual(def.closings, []);
  assert.deepEqual(def.invoices, []);
  assert.deepEqual(def.checks, []);
  assert.deepEqual(def.fixedExpenses, []);
  assert.equal(def.targetCogsPercent, 34);
  assert.equal(def.maxWastePercent, 3);
});

test("RBAC filterFinanceForRole and mergeFinanceWriteForRole enforce strict cashier and branch boundaries", () => {
  const def = {
    ...createDefaultFinanceState(),
    closings: [
      {
        id: "close-test-1",
        dateIso: "2026-11-25",
        dateLabel: "۱۴۰۵/۰۹/۰۴",
        location: "branch1",
        posSales: 20000000,
        cardToCardSales: 0,
        cashSales: 4000000,
        onlineSales: 6000000,
        pettyCash: 500000,
        expectedTotal: 30000000,
        recordedBy: "صندوقدار",
        createdAtMs: 1000,
        locked: false,
      },
      {
        id: "close-test-2",
        dateIso: "2026-11-24",
        dateLabel: "۱۴۰۵/۰۹/۰۳",
        location: "branch1",
        posSales: 18000000,
        cardToCardSales: 0,
        cashSales: 3000000,
        onlineSales: 4000000,
        pettyCash: 200000,
        expectedTotal: 25000000,
        recordedBy: "سرپرست",
        createdAtMs: 900,
        locked: true,
      },
      {
        id: "close-test-3",
        dateIso: "2026-11-23",
        dateLabel: "۱۴۰۵/۰۹/۰۲",
        location: "central",
        posSales: 12000000,
        cardToCardSales: 0,
        cashSales: 2000000,
        onlineSales: 1000000,
        pettyCash: 100000,
        expectedTotal: 15000000,
        recordedBy: "مرکزی",
        createdAtMs: 800,
        locked: true,
      },
    ],
    invoices: [
      {
        id: "inv-test-1",
        supplierName: "تأمین‌کننده الف",
        category: "لبنیات و شیر" as const,
        dateLabel: "۱۴۰۵/۰۹/۰۳",
        totalAmount: 10000000,
        paidAmount: 4000000,
        location: "branch1",
        recordedBy: "مدیر",
        createdAtMs: 1000,
      },
      {
        id: "inv-test-2",
        supplierName: "تأمین‌کننده ب",
        category: "میوه و صیفی" as const,
        dateLabel: "۱۴۰۵/۰۹/۰۲",
        totalAmount: 8000000,
        paidAmount: 8000000,
        location: "central",
        recordedBy: "مدیر",
        createdAtMs: 900,
      },
    ],
    checks: [
      {
        id: "chk-test-1",
        type: "payable" as const,
        payee: "تأمین‌کننده الف",
        bankName: "بانک ملت",
        checkNumber: "1001",
        location: "branch1",
        amount: 6000000,
        dueDateIso: "2026-12-01",
        dueDateLabel: "۱۴۰۵/۰۹/۱۰",
        status: "pending" as const,
        createdAtMs: 1000,
      },
    ],
    fixedExpenses: [
      {
        id: "fx-test-1",
        title: "اجاره شعبه ۱",
        category: "اجاره" as const,
        amount: 30000000,
        location: "branch1",
        paidThisMonth: true,
      },
    ],
  };

  // Cashier permissions & read filtering
  const cashierPerms = getFinancePermissions("cashier");
  assert.deepEqual(cashierPerms.allowedTabs, ["closing"]);
  assert.equal(cashierPerms.canDeleteUnlockedClosing, false);

  const cashierView = filterFinanceForRole(def, "cashier", "branch1");
  assert.equal(cashierView.invoices.length, 0);
  assert.equal(cashierView.checks.length, 0);
  assert.ok(cashierView.closings.every((c) => c.location === "branch1"));

  // Cashier write can only append new closing for branch1 and cannot wipe invoices/checks
  const newClosing = {
    ...def.closings[0],
    id: "close-new-cashier",
    location: "branch1",
    locked: true, // malicious lock attempt must be stripped
  };
  const cashierWrite = mergeFinanceWriteForRole(
    def,
    { ...cashierView, closings: [newClosing], invoices: [], checks: [] },
    "cashier",
    "branch1"
  );
  assert.equal(cashierWrite.allowed, true);
  assert.equal(cashierWrite.merged!.invoices.length, def.invoices.length);
  assert.equal(cashierWrite.merged!.checks.length, def.checks.length);
  const appended = cashierWrite.merged!.closings.find((c) => c.id === "close-new-cashier")!;
  assert.equal(appended.locked, false);

  // Accountant cannot delete locked closings or change P&L targets
  const accWrite = mergeFinanceWriteForRole(
    def,
    { ...def, closings: [], targetCogsPercent: 99 },
    "accountant",
    "central"
  );
  assert.equal(accWrite.allowed, true);
  assert.equal(accWrite.merged!.targetCogsPercent, def.targetCogsPercent);
  assert.ok(accWrite.merged!.closings.some((c) => c.id === "close-test-2"));

  // Staff is completely blocked by default
  const staffWrite = mergeFinanceWriteForRole(def, def, "staff", "branch1");
  assert.equal(staffWrite.allowed, false);

  // CEO grants Cashier access to invoices + canEditAndLock
  const cashierCustom = {
    enabled: true,
    tabs: {
      closing: true,
      invoices: true,
      checks: false,
      pnl: false,
      payroll: false,
    },
    scope: "own" as const,
    canEditAndLock: true,
    canDelete: false,
  };
  const customCashierPerms = getFinancePermissions("cashier", cashierCustom);
  assert.equal(customCashierPerms.isCustomized, true);
  assert.deepEqual(customCashierPerms.allowedTabs, ["closing", "invoices"]);
  assert.equal(customCashierPerms.canLockClosing, true);
  assert.equal(customCashierPerms.canManageInvoices, true);
  assert.equal(customCashierPerms.canAccessPayroll, false);

  const customCashierView = filterFinanceForRole(def, "cashier", "branch1", cashierCustom);
  assert.ok(customCashierView.invoices.every((i) => i.location === "branch1"));
  assert.equal(customCashierView.checks.length, 0);

  // CEO revokes checks and pnl from Branch Manager
  const restrictedMgr = {
    enabled: true,
    tabs: {
      closing: true,
      invoices: true,
      checks: false,
      pnl: false,
      payroll: false,
    },
    scope: "own" as const,
    canEditAndLock: true,
    canDelete: false,
  };
  const mgrPerms = getFinancePermissions("branch_manager", restrictedMgr);
  assert.deepEqual(mgrPerms.allowedTabs, ["closing", "invoices"]);
  const mgrView = filterFinanceForRole(def, "branch_manager", "branch1", restrictedMgr);
  assert.equal(mgrView.checks.length, 0);
  assert.equal(mgrView.fixedExpenses.length, 0);

  // CEO grants Staff access to closing only
  const staffClosingGrant = {
    enabled: true,
    tabs: {
      closing: true,
      invoices: false,
      checks: false,
      pnl: false,
      payroll: false,
    },
    scope: "own" as const,
    canEditAndLock: false,
    canDelete: false,
  };
  const staffPerms = getFinancePermissions("staff", staffClosingGrant);
  assert.equal(staffPerms.canAccessFinance, true);
  assert.deepEqual(staffPerms.allowedTabs, ["closing"]);
  const staffWriteAllowed = mergeFinanceWriteForRole(
    def,
    { ...filterFinanceForRole(def, "staff", "branch1", staffClosingGrant), closings: [newClosing] },
    "staff",
    "branch1",
    staffClosingGrant
  );
  assert.equal(staffWriteAllowed.allowed, true);

  // CEO always keeps full access even if a restrictive customAccess is passed
  const ceoPerms = getFinancePermissions("ceo", staffClosingGrant);
  assert.equal(ceoPerms.canAccessPayroll, true);
  assert.equal(ceoPerms.canUnlockOrDeleteLockedClosing, true);
  assert.equal(ceoPerms.allowedTabs.length, 5);
});

