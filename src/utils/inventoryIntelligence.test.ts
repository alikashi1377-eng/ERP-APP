import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyExpiryStatus,
  sortItemsFefo,
  computeAutoOrderPlan,
  isIranWeekendSoon,
} from "./inventoryIntelligence";

test("classifyExpiryStatus flags expired, <=24h urgent, <=48h soon, and ok items accurately", () => {
  const now = new Date("2026-11-25T10:00:00").getTime();

  const expired = classifyExpiryStatus("2026-11-24", now);
  assert.equal(expired.status, "expired");
  assert.equal(expired.isAlert, true);

  const urgent = classifyExpiryStatus("2026-11-25", now); // ~14 hours left
  assert.equal(urgent.status, "urgent_24h");
  assert.equal(urgent.isAlert, true);

  const soon = classifyExpiryStatus("2026-11-26", now); // ~38 hours left
  assert.equal(soon.status, "soon_48h");
  assert.equal(soon.isAlert, true);

  const ok = classifyExpiryStatus("2026-12-05", now);
  assert.equal(ok.status, "ok");
  assert.equal(ok.isAlert, false);

  const none = classifyExpiryStatus("", now);
  assert.equal(none.status, "none");
  assert.equal(none.isAlert, false);
});

test("sortItemsFefo orders expired and soonest-expiring items first", () => {
  const now = new Date("2026-11-25T10:00:00").getTime();
  const sorted = sortItemsFefo(
    [
      { id: "no-exp", expiresAt: undefined },
      { id: "ok", expiresAt: "2026-12-10" },
      { id: "exp", expiresAt: "2026-11-23" },
      { id: "urgent", expiresAt: "2026-11-25" },
    ],
    now
  );
  assert.deepEqual(
    sorted.map((x) => x.id),
    ["exp", "urgent", "ok", "no-exp"]
  );
});

test("computeAutoOrderPlan boosts weekend quantities relative to weekday based on 14-day history", () => {
  const now = new Date("2026-11-25T10:00:00").getTime(); // Wednesday (tomorrow is Thursday = Iran weekend)
  assert.equal(isIranWeekendSoon(now), true);

  const inventory = [
    {
      id: "milk",
      category: "شیر",
      name: "شیر تازه",
      unit: "لیتر",
      quantity: 2,
      minThreshold: 5,
    },
    {
      id: "pistachio",
      category: "جلاتو",
      name: "جلاتو پسته",
      unit: "کیلو",
      quantity: 1,
      minThreshold: 2,
    },
  ];

  // 2 weekday orders of 10 milk each
  const orders = [
    {
      id: "o1",
      sourceLocation: "branch1",
      requestedBy: "امیر",
      createdAt: "هفته پیش",
      createdAtMs: now - 3 * 86400000, // Sunday (weekday)
      status: "دریافت شد",
      items: [{ itemId: "milk", name: "شیر تازه", unit: "لیتر", quantity: 10, receivedQty: 10 }],
      history: [],
    },
    {
      id: "o2",
      sourceLocation: "branch1",
      requestedBy: "امیر",
      createdAt: "دو روز پیش",
      createdAtMs: now - 2 * 86400000, // Monday (weekday)
      status: "دریافت شد",
      items: [{ itemId: "milk", name: "شیر تازه", unit: "لیتر", quantity: 10, receivedQty: 10 }],
      history: [],
    },
  ];

  const weekdayPlan = computeAutoOrderPlan(inventory, orders, "branch1", "weekday", now);
  const weekendPlan = computeAutoOrderPlan(inventory, orders, "branch1", "weekend", now);

  assert.equal(weekdayPlan.effectiveMode, "weekday");
  assert.equal(weekendPlan.effectiveMode, "weekend");

  const milkWday = weekdayPlan.recommendations.find((r) => r.itemId === "milk")!;
  const milkWknd = weekendPlan.recommendations.find((r) => r.itemId === "milk")!;
  assert.ok(milkWknd.recommendedQty > milkWday.recommendedQty);
  assert.equal(milkWknd.isWeekendBoosted, true);
});
