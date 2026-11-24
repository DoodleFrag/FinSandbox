// FinSandbox simulation engine.
// Pure logic, no DOM. All money is stored as integer cents to avoid floating-point drift.
// Runs in the browser (window.FinEngine) and in Node (require) so it can be tested and later reused by the server.
(function (root) {
    const START_CHECKING = 100000; // $1,000.00
    const MAX_RATE = 15;           // percent per year

    const MARKETPLACE = [
        { id: "coffee",     name: "Coffee and a snack", price: 550 },
        { id: "lunch",      name: "Lunch out",          price: 1500 },
        { id: "streaming",  name: "Streaming month",    price: 1299 },
        { id: "textbook",   name: "Used textbook",      price: 9000 },
        { id: "concert",    name: "Concert ticket",     price: 8500 },
        { id: "headphones", name: "Headphones",         price: 12000 },
        { id: "groceries", name: "Groceries",            price: 12000 },
        { id: "sneakers",   name: "Sneakers",           price: 14000 },
        { id: "trip",       name: "Weekend trip",       price: 25000 }
    ];

    const fmt = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
    const formatMoney = (cents) => fmt.format(cents / 100);

    // "12", "12.5", "$12.50" -> cents. Returns null if invalid or not positive.
    function parseMoney(text) {
        const s = String(text).trim().replace(/^\$/, "");
        if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
        const [dollars, frac = ""] = s.split(".");
        const cents = parseInt(dollars, 10) * 100 + parseInt((frac + "00").slice(0, 2), 10);
        return cents > 0 ? cents : null;
    }

    function createState() {
        return {
            month: 0,
            checking: START_CHECKING,
            savings: 0,
            ratePercent: 4,
            // kind: "in" | "out" | "transfer". amount is always positive cents.
            history: [{ month: 0, description: "Starting balance", amount: START_CHECKING, kind: "in" }],
            series: [{ month: 0, net: START_CHECKING, savings: 0 }]
        };
    }

    const netWorth = (s) => s.checking + s.savings;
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

    // Interest is paid monthly on the savings balance: balance * annual% / 100 / 12, rounded to the nearest cent.
    function advanceMonth(state) {
        const interest = Math.round((state.savings * state.ratePercent) / 1200);
        state.month += 1;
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
        return ok("Advanced " + n + (n === 1 ? " month" : " months") + ". Interest earned: " + formatMoney(total) + ".");
    }

    // Keep the chart's current-month point in step with purchases and transfers.
    function recordNow(state) {
        state.series[state.series.length - 1] = { month: state.month, net: netWorth(state), savings: state.savings };
    }

    const api = { MARKETPLACE, MAX_RATE, formatMoney, parseMoney, createState, netWorth, transfer, purchase, setRate, advanceMonth, advanceMonths };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.FinEngine = api;
})(this);
