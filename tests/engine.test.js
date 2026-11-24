// Run with: node engine.test.js
const assert = require("node:assert");
const E = require("../public/js/engine.js");

// parseMoney
assert.strictEqual(E.parseMoney("12"), 1200);
assert.strictEqual(E.parseMoney("$12.5"), 1250);
assert.strictEqual(E.parseMoney("0.07"), 7);
assert.strictEqual(E.parseMoney("0"), null);
assert.strictEqual(E.parseMoney("-5"), null);
assert.strictEqual(E.parseMoney("1.234"), null);
assert.strictEqual(E.parseMoney("abc"), null);

// Known scenario: $1000, save $300, buy $120 headphones, 4% rate
const s = E.createState();
assert.strictEqual(E.transfer(s, "toSavings", 30000).ok, true);
assert.strictEqual(E.purchase(s, "headphones").ok, true);
assert.strictEqual(s.checking, 58000);
assert.strictEqual(s.savings, 30000);
assert.strictEqual(E.advanceMonth(s), 100);       // 300.00 * 4% / 12 = $1.00
assert.strictEqual(s.savings, 30100);
assert.strictEqual(E.advanceMonth(s), 100);       // 301.00 * 4% / 12 = $1.0033 -> $1.00
E.advanceMonths(s, 10);
assert.strictEqual(s.month, 12);
assert.strictEqual(s.series.length, 13);
assert.strictEqual(E.netWorth(s), s.checking + s.savings);

// Rejections leave state untouched
const t = E.createState();
assert.strictEqual(E.transfer(t, "toSavings", 100001).ok, false);
assert.strictEqual(E.transfer(t, "toChecking", 100).ok, false);
assert.strictEqual(E.purchase(t, "nope").ok, false);
assert.strictEqual(E.setRate(t, 99).ok, false);
assert.strictEqual(E.setRate(t, -1).ok, false);
assert.strictEqual(t.checking, 100000);
assert.strictEqual(t.history.length, 1);

// Zero savings earns no interest and adds no history row
const u = E.createState();
assert.strictEqual(E.advanceMonth(u), 0);
assert.strictEqual(u.history.length, 1);

console.log("All engine tests passed.");
