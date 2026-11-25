import test from "node:test";
import assert from "node:assert/strict";
import {
  gregorianToJalali,
  jalaliToGregorian,
  isoToJalali,
  jalaliToIso,
  isJalaliLeapYear,
  jalaliMonthLength,
  formatIsoAsJalali,
  formatTomanHint,
  formatNumericInputDisplay,
} from "./jalali";

test("gregorianToJalali and jalaliToGregorian round-trip accurately for Nowruz and leap years", () => {
  // Nowruz 1404 = 2025-03-21
  assert.deepEqual(gregorianToJalali(2025, 3, 21), { jy: 1404, jm: 1, jd: 1 });
  assert.deepEqual(jalaliToGregorian(1404, 1, 1), { gy: 2025, gm: 3, gd: 21 });

  // 1403 is a Jalali leap year (Esfand has 30 days -> 2025-03-20)
  assert.equal(isJalaliLeapYear(1403), true);
  assert.equal(jalaliMonthLength(1403, 12), 30);
  assert.deepEqual(gregorianToJalali(2025, 3, 20), { jy: 1403, jm: 12, jd: 30 });
  assert.equal(jalaliToIso(1403, 12, 30), "2025-03-20");

  // 1404 is not a leap year (Esfand has 29 days -> 2026-03-20)
  assert.equal(isJalaliLeapYear(1404), false);
  assert.equal(jalaliMonthLength(1404, 12), 29);
  assert.equal(jalaliToIso(1404, 12, 29), "2026-03-20");

  // Nowruz 1405 = 2026-03-21
  assert.deepEqual(isoToJalali("2026-03-21"), { jy: 1405, jm: 1, jd: 1 });
});

test("formatIsoAsJalali formats Persian digits and weekday cleanly", () => {
  assert.equal(formatIsoAsJalali("2025-03-21"), "۱۴۰۴/۰۱/۰۱");
  assert.equal(formatIsoAsJalali("2025-03-21", true), "جمعه ۱۴۰۴/۰۱/۰۱");
});

test("formatNumericInputDisplay and formatTomanHint format Iranian currency cleanly", () => {
  assert.equal(formatNumericInputDisplay("۳۵۰۰۰۰۰۰"), "35,000,000");
  assert.equal(formatNumericInputDisplay("14,500,000"), "14,500,000");
  assert.equal(formatTomanHint(35000000), "۳۵ میلیون تومان");
  assert.equal(formatTomanHint(14500000), "۱۴ میلیون و ۵۰۰ هزار تومان");
  assert.equal(formatTomanHint(650000), "۶۵۰ هزار تومان");
});
