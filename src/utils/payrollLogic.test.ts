import test from "node:test";
import assert from "node:assert/strict";
import {
  parseShiftDurationHours,
  resolveKpiBonusTier,
  computePayrollDrafts,
  DEFAULT_PAYROLL_SETTINGS,
  resolvePayrollSettings,
} from "./payrollLogic";
import { DEFAULT_HR_STATE } from "./hrLogic";

test("parseShiftDurationHours handles Persian digits, half-hours, overnight shifts, and off days", () => {
  assert.equal(parseShiftDurationHours("۸-۱۶"), 8);
  assert.equal(parseShiftDurationHours("۷:۳۰-۱۶"), 8.5);
  assert.equal(parseShiftDurationHours("۱۶-۱"), 9);
  assert.equal(parseShiftDurationHours("۱۷-۱"), 8);
  assert.equal(parseShiftDurationHours("۹-۲۱"), 12);
  assert.equal(parseShiftDurationHours("off"), 0);
  assert.equal(parseShiftDurationHours("مرخصی"), 0);
});

test("resolveKpiBonusTier supports custom tiers, warning blocking toggle, and low-KPI detection", () => {
  assert.equal(resolveKpiBonusTier(95, 0).percent, 100);
  assert.equal(resolveKpiBonusTier(86, 0).percent, 75);
  assert.equal(resolveKpiBonusTier(80, 0).percent, 45);
  assert.equal(resolveKpiBonusTier(70, 0).percent, 20);
  assert.equal(resolveKpiBonusTier(90, 1).percent, 0);

  // When blockKpiBonusOnWarning is disabled, warning does not wipe out KPI tier
  const relaxed = resolveKpiBonusTier(90, 1, {
    ...DEFAULT_PAYROLL_SETTINGS,
    blockKpiBonusOnWarning: false,
  });
  assert.equal(relaxed.percent, 75);

  // Low KPI detection
  const low = resolveKpiBonusTier(58, 0, DEFAULT_PAYROLL_SETTINGS);
  assert.equal(low.percent, 0);
  assert.equal(low.isLowPerformance, true);
});

test("computePayrollDrafts supports fixed monthly salary mode and per-employee overrides", () => {
  const result = computePayrollDrafts(
    DEFAULT_HR_STATE,
    { ...DEFAULT_PAYROLL_SETTINGS, defaultPayMode: "fixed", defaultFixedMonthlySalary: 15000000 },
    {
      "emp-reza": { payMode: "fixed", fixedMonthlySalary: 18000000, manualBonus: 1000000 },
      "emp-sina": { payMode: "hourly", hourlyRate: 110000 },
    }
  );

  const reza = result.drafts.find((d) => d.employee.id === "emp-reza")!;
  assert.equal(reza.payMode, "fixed");
  assert.equal(reza.basePay, 18000000);
  assert.equal(reza.manualBonus, 1000000);

  const sina = result.drafts.find((d) => d.employee.id === "emp-sina")!;
  assert.equal(sina.payMode, "hourly");
  assert.equal(sina.hourlyRate, 110000);
  assert.equal(sina.basePay, Math.round(sina.regularHours * 110000));
});

test("computePayrollDrafts applies delay, absence, and low-KPI performance penalties", () => {
  const hr = {
    ...DEFAULT_HR_STATE,
    behaviorLogs: [
      ...DEFAULT_HR_STATE.behaviorLogs,
      {
        id: "delay-1",
        employeeId: "emp-reza",
        employeeName: "آقا رضا",
        kind: "notice" as const,
        category: "تأخیر در ورود به شیفت",
        points: -3,
        note: "۲۰ دقیقه تأخیر",
        dateLabel: "آذر ۱۴۰۴",
        createdAtMs: Date.now(),
        recordedBy: "سرپرست",
        location: "branch1",
      },
      {
        id: "warn-1",
        employeeId: "emp-abedi",
        employeeName: "خانم عابدی",
        kind: "warning" as const,
        category: "غیبت غیرموجه بدون هماهنگی قبلی",
        points: -20,
        note: "غیبت بدون هماهنگی",
        dateLabel: "آذر ۱۴۰۴",
        createdAtMs: Date.now(),
        recordedBy: "مدیرعامل",
        location: "branch1",
      },
    ],
  };

  const result = computePayrollDrafts(hr, DEFAULT_PAYROLL_SETTINGS);
  const reza = result.drafts.find((d) => d.employee.id === "emp-reza")!;
  assert.equal(reza.delayCount, 1);
  assert.equal(reza.disciplineDeduction, DEFAULT_PAYROLL_SETTINGS.delayPenaltyPerNotice);

  // خانم عابدی drops below 65 KPI + has 1 absence warning -> bonus = 0 + absence + lowKpiPenalty
  const abedi = result.drafts.find((d) => d.employee.id === "emp-abedi")!;
  assert.equal(abedi.kpiBonusAmount, 0);
  assert.equal(abedi.absenceCount, 1);
  assert.equal(abedi.lowKpiPenaltyAmount, DEFAULT_PAYROLL_SETTINGS.lowKpiPenalty);
  assert.equal(
    abedi.disciplineDeduction,
    DEFAULT_PAYROLL_SETTINGS.absencePenaltyPerWarning + DEFAULT_PAYROLL_SETTINGS.lowKpiPenalty
  );
});

test("resolvePayrollSettings safely upgrades legacy partial settings", () => {
  const upgraded = resolvePayrollSettings({ baseHourlyRate: 120000 });
  assert.equal(upgraded.baseHourlyRate, 120000);
  assert.equal(upgraded.defaultPayMode, "fixed");
  assert.ok(upgraded.kpiTiers.length >= 4);
});
