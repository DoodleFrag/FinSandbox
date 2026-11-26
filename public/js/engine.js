// FinSandbox simulation engine.
// Pure logic, no DOM. All money is stored as integer cents to avoid floating-point drift.
// Runs in the browser (window.FinEngine) and in Node (require) so it can be tested and later reused by the server.
(function (root) {
    const START_CHECKING = 100000; // $1,000.00
    const MAX_RATE = 15;           // percent per year
    const SAVE_SHARE = 0.2;        // 50/30/20 guideline: 20% of income to savings
    const MAX_ADVANCE = 24;        // most months one action may advance
    const MAX_HISTORY = 300;       // transaction rows kept per account
    const MAX_SERIES = 120;        // chart points kept per account (10 years of months)

    const MARKETPLACE = [
        { id: "coffee",     name: "Coffee and a snack", price: 550 },
        { id: "lunch",      name: "Lunch out",          price: 1500 },
        { id: "streaming",  name: "Streaming month",    price: 1299 },
        { id: "textbook",   name: "Used textbook",      price: 9000 },
        { id: "concert",    name: "Concert ticket",     price: 8500 },
        { id: "headphones", name: "Headphones",         price: 12000 },
        { id: "sneakers",   name: "Sneakers",           price: 14000 },
        { id: "trip",       name: "Weekend trip",       price: 25000 }
    ];

    // Approximate advertised Canadian savings rates (late 2026). Update as rates change.
    const RATE_PRESETS = [
    { label: "Big-bank regular", percent: 0.5 },
    { label: "Typical high-interest account", percent: 2.5 },
    { label: "Promo rate (usually temporary)", percent: 4.5 }
    ];

    const fmt = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
    const formatMoney = (cents) => fmt.format(cents / 100);

    // "12", "12.5", "$12.50" -> cents. Returns null if invalid (or zero, unless allowZero).
    function parseMoney(text, allowZero) {
    const s = String(text).trim().replace(/^\$/, "");
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
    const [dollars, frac = ""] = s.split(".");
    const cents = parseInt(dollars, 10) * 100 + parseInt((frac + "00").slice(0, 2), 10);
    return cents > 0 || allowZero ? cents : null;
    }

    function createState() {
        return {
            month: 0,
            checking: START_CHECKING,
            savings: 0,
            ratePercent: 2.5,
            income: 150000,     // monthly, paid into checking when a month advances
            groceries: 12000,   // monthly, taken from checking automatically
            fixedCosts: 0,      // rent, phone, transit, etc.
            autoGroceries: false, // opt-in: pay groceries automatically each month
            // kind: "in" | "out" | "transfer". amount is always positive cents.
            history: [{ month: 0, description: "Starting balance", amount: START_CHECKING, kind: "in" }],
            series: [{ month: 0, net: START_CHECKING, savings: 0 }]
        };
    }

    const netWorth = (s) => s.checking + s.savings;
    const monthlyCosts = (s) => (s.autoGroceries ? s.groceries : 0) + s.fixedCosts;
    const validCents = (n) => Number.isInteger(n) && n >= 0 && n <= 99999999999;

    const fail = (error) => ({ ok: false, error });
    const ok = (message) => ({ ok: true, message });

    function transfer(state, direction, cents) {
        if (!Number.isInteger(cents) || cents <= 0) return fail("Enter an amount greater than $0.");
        if (direction === "toSavings") {
            if (cents > state.checking) return fail("Checking only has " + formatMoney(state.checking) + ".");
            state.checking -= cents;
            state.savings += cents;
            state.history.push({ month: state.month, description: "Transfer: checking to savings", amount: cents, kind: "transfer" });
        } else if (direction === "toChecking") {
            if (cents > state.savings) return fail("Savings only has " + formatMoney(state.savings) + ".");
            state.savings -= cents;
            state.checking += cents;
            state.history.push({ month: state.month, description: "Transfer: savings to checking", amount: cents, kind: "transfer" });
        } else {
            return fail("Choose a transfer direction.");
        }
        recordNow(state);
        return ok("Moved " + formatMoney(cents) + ".");
    }

    function purchase(state, itemId) {
        const item = MARKETPLACE.find((i) => i.id === itemId);
        if (!item) return fail("That item does not exist.");
        if (item.price > state.checking) {
            return fail("Checking has " + formatMoney(state.checking) + ", but " + item.name + " costs " + formatMoney(item.price) + ". Move money from savings first.");
        }
        state.checking -= item.price;
        state.history.push({ month: state.month, description: "Bought: " + item.name, amount: item.price, kind: "out" });
        recordNow(state);
        return ok("Bought " + item.name + " for " + formatMoney(item.price) + ".");
    }

    function setRate(state, percent) {
        if (typeof percent !== "number" || !Number.isFinite(percent) || percent < 0 || percent > MAX_RATE) {
            return fail("Enter a rate between 0 and " + MAX_RATE + "%.");
        }
        state.ratePercent = Math.round(percent * 100) / 100;
        return ok("Savings rate set to " + state.ratePercent + "% a year. It applies from the next month.");
    }

    // All three are monthly amounts in cents; 0 is allowed.
    function setBudget(state, income, groceries, fixedCosts, autoGroceries) {
        if (![income, groceries, fixedCosts].every(validCents)) return fail("Enter amounts of $0 or more.");
        state.income = income;
        state.groceries = groceries;
        state.fixedCosts = fixedCosts;
        state.autoGroceries = Boolean(autoGroceries);
        return ok("Monthly budget saved. It applies from the next month.");
    }

    // Interest is paid monthly on the savings balance: balance * annual% / 100 / 12, rounded to the nearest cent.
    // One month: income in, recurring costs out, then savings interest.
    function advanceMonth(state) {
        state.month += 1;
        if (state.income > 0) {
            state.checking += state.income;
            state.history.push({ month: state.month, description: "Monthly income", amount: state.income, kind: "in" });
        }
        if (state.autoGroceries && state.groceries > 0) {
            state.checking -= state.groceries;
            state.history.push({ month: state.month, description: "Groceries", amount: state.groceries, kind: "out" });
        }
        if (state.fixedCosts > 0) {
            state.checking -= state.fixedCosts;
            state.history.push({ month: state.month, description: "Fixed costs", amount: state.fixedCosts, kind: "out" });
        }
        const interest = Math.round((state.savings * state.ratePercent) / 1200);
        if (interest > 0) {
            state.savings += interest;
            state.history.push({ month: state.month, description: "Savings interest", amount: interest, kind: "in" });
        }
        state.series.push({ month: state.month, net: netWorth(state), savings: state.savings });
        return interest;
    }

    function advanceMonths(state, n) {
        let total = 0;
        for (let i = 0; i < n; i++) total += advanceMonth(state);
        let msg = "Advanced " + n + (n === 1 ? " month" : " months") + ". Interest earned: " + formatMoney(total) + ".";
        if (state.checking < 0) msg += " Checking is overdrawn by " + formatMoney(-state.checking) + ". Move money from savings.";
        return ok(msg);
    }

    // Guideline only (not financial advice).
    // "income":  save 20% of income, keep the other 80% (planned spending) in checking.
    // "balance": keep one month of recurring costs in checking, save the rest.
    // transfer = what to move to savings right now, never more than checking has above one month of costs.
    function recommend(state, mode) {
        const costs = monthlyCosts(state);
        const spare = Math.max(0, state.checking - costs);
        if (mode === "income") {
            if (state.income <= 0) {
                return { mode, save: 0, keep: 0, transfer: 0, text: "Set a monthly income to get an income-based suggestion." };
            }
            const save = Math.round(state.income * SAVE_SHARE);
            const keep = Math.max(costs, state.income - save);
            const transfer = Math.min(save, spare);
            return {
                mode, save, keep, transfer,
                text: "Save " + formatMoney(save) + " a month (20% of your " + formatMoney(state.income) + " income) and plan to spend about " +
                formatMoney(keep) + ". Right now you can move " + formatMoney(transfer) + " without dipping below your " + formatMoney(costs) + " of monthly costs."
            };
        }
        if (costs <= 0) {
            return { mode, save: 0, keep: 0, transfer: 0, text: "Turn on automatic groceries or add fixed costs so there is a monthly cost to keep in checking." };
        }
        return {
            mode, save: spare, keep: costs, transfer: spare,
            text: state.checking < costs
                ? "Checking (" + formatMoney(state.checking) + ") is below one month of costs (" + formatMoney(costs) + "). Save nothing yet."
                : "Keep " + formatMoney(costs) + " in checking (one month of costs) and save the other " + formatMoney(spare) + "."
        };
    }

    // Keep the chart's current-month point in step with purchases and transfers.
    function recordNow(state) {
        state.series[state.series.length - 1] = { month: state.month, net: netWorth(state), savings: state.savings };
    }

    // Applies one named action to a state. Used by the browser (guests) and the server (accounts),
    // so both follow exactly the same rules.
    function runAction(state, action) {
        const a = action || {};
        switch (a.type) {
            case "transfer": return transfer(state, a.direction, a.cents);
            case "purchase": return purchase(state, a.itemId);
            case "setRate": return setRate(state, a.percent);
            case "setBudget": return setBudget(state, a.income, a.groceries, a.fixedCosts, a.autoGroceries);
            case "advance":
                if (!Number.isInteger(a.months) || a.months < 1 || a.months > MAX_ADVANCE) {
                    return fail("Choose between 1 and " + MAX_ADVANCE + " months.");
                }
                return advanceMonths(state, a.months);
            case "reset":
                Object.assign(state, createState());
                return ok("Fresh start. You have " + formatMoney(START_CHECKING) + " in checking.");
            default: return fail("Unknown action.");
        }
    }

    // Keeps an account small: only the most recent rows and chart points are kept.
    function trimState(state) {
        if (state.history.length > MAX_HISTORY) state.history.splice(0, state.history.length - MAX_HISTORY);
        if (state.series.length > MAX_SERIES) state.series.splice(0, state.series.length - MAX_SERIES);
    }

    // The one entry point used by the browser (guests) and the server (accounts).
    function applyAction(state, action) {
        const result = runAction(state, action);
        trimState(state);
        return result;
    }

    const api = { MARKETPLACE, RATE_PRESETS, MAX_RATE, formatMoney, parseMoney, createState, netWorth, monthlyCosts,
    transfer, purchase, setRate, setBudget, advanceMonth, advanceMonths, recommend, advanceMonths, recommend, applyAction };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.FinEngine = api;
    
})(this);
