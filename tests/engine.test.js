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
E.setBudget(s, 0, 0, 0);
E.setRate(s, 4);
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
E.setBudget(u, 0, 0, 0);
assert.strictEqual(E.advanceMonth(u), 0);
assert.strictEqual(u.history.length, 1);

assert.strictEqual(E.parseMoney("0", true), 0);

// Income and recurring costs: +$1500, -$120 groceries, -$900 fixed = +$480 a month
const b = E.createState();
E.setBudget(b, 150000, 12000, 90000, true);
E.advanceMonth(b);
assert.strictEqual(b.checking, 100000 + 48000);
assert.strictEqual(b.history.filter((h) => h.month === 1).length, 3);

// Overdraft: costs exceed funds, checking goes negative and the message warns
const o = E.createState();
E.setBudget(o, 0, 12000, 100000, true);
const r = E.advanceMonths(o, 1);
assert.strictEqual(o.checking, 100000 - 112000);
assert.ok(r.message.includes("overdrawn"));

// Budget validation
assert.strictEqual(E.setBudget(E.createState(), -1, 0, 0).ok, false);
assert.strictEqual(E.setBudget(E.createState(), 1.5, 0, 0).ok, false);

// recommend(): income mode, $1500 income, $120 costs, $1000 in checking
const a = E.createState();
a.autoGroceries = true;
let rec = E.recommend(a, "income");
assert.strictEqual(rec.save, 30000);              // 20%
assert.strictEqual(rec.keep, 120000);             // 80%
assert.strictEqual(rec.transfer, 30000);
const c = E.createState();
c.autoGroceries = true;
c.checking = 15000;
assert.strictEqual(E.recommend(c, "income").transfer, 3000);   // 150 - 120 costs
const d = E.createState();
E.setBudget(d, 0, 12000, 0);
assert.strictEqual(E.recommend(d, "income").transfer, 0);      // no income
// balance mode: keep one month of costs, save the rest
rec = E.recommend(a, "balance");
assert.strictEqual(rec.keep, 12000);
assert.strictEqual(rec.transfer, 88000);
const e = E.createState();
e.autoGroceries = true;
e.checking = 5000;
assert.strictEqual(E.recommend(e, "balance").transfer, 0);     // below the buffer
const f = E.createState();
E.setBudget(f, 0, 0, 0);
assert.strictEqual(E.recommend(f, "balance").transfer, 0);     // no costs defined

// Groceries are opt-in: off by default, not charged and not counted in costs
const g = E.createState();
assert.strictEqual(g.autoGroceries, false);
E.setBudget(g, 0, 12000, 0, false);
E.advanceMonth(g);
assert.strictEqual(g.checking, 100000);
assert.strictEqual(E.monthlyCosts(g), 0);
E.setBudget(g, 0, 12000, 0, true);
E.advanceMonth(g);
assert.strictEqual(g.checking, 88000);
assert.strictEqual(E.monthlyCosts(g), 12000);

// applyAction: the single entry point used by the browser and the server
const x = E.createState();
assert.strictEqual(E.applyAction(x, { type: "advance", months: 3 }).ok, true);
assert.strictEqual(x.month, 3);
assert.strictEqual(E.applyAction(x, { type: "advance", months: 0 }).ok, false);
assert.strictEqual(E.applyAction(x, { type: "advance", months: 25 }).ok, false);
assert.strictEqual(E.applyAction(x, { type: "advance", months: 1.5 }).ok, false);
assert.strictEqual(E.applyAction(x, { type: "nope" }).ok, false);
assert.strictEqual(E.applyAction(x, null).ok, false);
assert.strictEqual(E.applyAction(x, { type: "transfer", direction: "toSavings", cents: 5000 }).ok, true);
assert.strictEqual(E.applyAction(x, { type: "reset" }).ok, true);
assert.strictEqual(x.month, 0);
assert.strictEqual(x.checking, 100000);

// Saved accounts stay small: old history rows and chart points are dropped
const big = E.createState();
E.applyAction(big, { type: "setBudget", income: 150000, groceries: 12000, fixedCosts: 50000, autoGroceries: true });
for (let i = 0; i < 40; i++) E.applyAction(big, { type: "advance", months: 24 }); // 960 months
assert.ok(big.history.length <= 300);
assert.ok(big.series.length <= 120);
assert.strictEqual(big.series[big.series.length - 1].month, big.month);          // newest point kept
assert.strictEqual(big.history[big.history.length - 1].month, big.month);        // newest rows kept
assert.strictEqual(E.netWorth(big), big.checking + big.savings);                 // balances untouched

console.log("All engine tests passed.");
