// FinSandbox simulation engine.
// Pure logic, no DOM. All money is stored as integer cents to avoid floating-point drift.
// Runs in the browser (window.FinEngine) and in Node (require) so it can be tested and later reused by the server.
(function (root) {
    const START_CHECKING = 100000; // $1,000.00
    const MAX_RATE = 15;           // percent per year
    const MAX_ADVANCE = 24;        // most months one action may advance
    const MAX_HISTORY = 300;       // transaction rows kept per account
    const MAX_SERIES = 120;        // chart points kept per account (10 years of months)
    const MIN_LOAN = 10000;        // $100.00
    const MAX_LOAN = 5000000;      // $50,000.00
    const MAX_LOANS = 5;           // loans open at once
    const PAYMENT_LIMIT = 0.35;    // total loan payments may use up to 35% of monthly income
    const SAVE_SHARE = 0.2;        // 50/30/20 guideline: 20% of income to savings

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

    // Illustrative Canadian-style loans. Personal-loan averages are roughly 7.5% to 11% depending on the source,
    // and advertised rates run from about 6% up to the 35% legal cap. The student-loan rate is a placeholder.
    const LOAN_TYPES = [
        { id: "student",  name: "Student loan",     ratePercent: 4,  termMonths: 60 },
        { id: "personal", name: "Personal loan",    ratePercent: 8,  termMonths: 36 },
        { id: "highcost", name: "High-cost loan",   ratePercent: 25, termMonths: 12 }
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
            groceries: 40000,   // monthly, taken from checking automatically
            fixedCosts: 0,      // rent, phone, transit, etc.
            autoGroceries: false, // opt-in: pay groceries automatically each month
            loans: [],            // open loans (see takeLoan)
            loanSeq: 0,           // counter used to give each loan an id
            // kind: "in" | "out" | "transfer". amount is always positive cents.
            history: [{ month: 0, description: "Starting balance", amount: START_CHECKING, kind: "in" }],
            series: [{ month: 0, net: START_CHECKING, savings: 0 }]
        };
    }

    // Accounts saved before loans existed have no loans list, so every read treats a missing one as empty.
    const loansOf = (s) => s.loans || [];
    const totalDebt = (s) => loansOf(s).reduce((n, l) => n + l.balance, 0);
    const loanPayments = (s) => loansOf(s).reduce((n, l) => n + l.payment, 0);
    const maxLoanPayment = (s) => Math.round(s.income * PAYMENT_LIMIT);
    const netWorth = (s) => s.checking + s.savings - totalDebt(s);
    const monthlyCosts = (s) => (s.autoGroceries ? s.groceries : 0) + s.fixedCosts + loanPayments(s);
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
        const remaining = [];
        loansOf(state).forEach((loan) => {
            const n = nextPayment(loan);
            state.checking -= n.pay;
            state.history.push({ month: state.month, description: "Loan payment: " + loan.name + (n.closes ? " (paid off)" : ""), amount: n.pay, kind: "out" });
            if (!n.closes) {
                loan.balance -= n.pay - n.interest;
                loan.monthsLeft -= 1;
                remaining.push(loan);
            }
        });
        if (state.loans) state.loans = remaining;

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

    // ----- Loans -----
    // Standard amortizing payment, in cents: P * r / (1 - (1 + r)^-n), where r is the monthly rate.
    function monthlyPayment(principal, ratePercent, months) {
        const r = ratePercent / 1200;
        if (r === 0) return Math.round(principal / months);
        return Math.round((principal * r) / (1 - Math.pow(1 + r, -months)));
    }

    // What the next monthly payment is. The final payment (or any payment that covers everything owed)
    // pays the exact remaining balance plus interest, so a loan always ends at exactly $0.00.
    function nextPayment(loan) {
        const interest = Math.round((loan.balance * loan.ratePercent) / 1200);
        const owed = loan.balance + interest;
        const closes = loan.monthsLeft <= 1 || loan.payment >= owed;
        return { interest, pay: closes ? owed : loan.payment, closes };
    }

    // Plays a loan forward to the end without changing it: how many months and how much in total.
    function simulate(loan) {
        const sim = { balance: loan.balance, ratePercent: loan.ratePercent, payment: loan.payment, monthsLeft: loan.monthsLeft };
        let months = 0;
        let total = 0;
        while (sim.balance > 0 && months < 1200) {
            const n = nextPayment(sim);
            months += 1;
            total += n.pay;
            if (n.closes) break;
            sim.balance -= n.pay - n.interest;
            sim.monthsLeft -= 1;
        }
        return { months, total };
    }

    const loanMonthsLeft = (loan) => simulate(loan).months;

    // Preview shown before borrowing.
    function quoteLoan(typeId, cents) {
        const type = LOAN_TYPES.find((t) => t.id === typeId);
        if (!type || !Number.isInteger(cents) || cents <= 0) return null;
        const payment = monthlyPayment(cents, type.ratePercent, type.termMonths);
        const total = simulate({ balance: cents, ratePercent: type.ratePercent, payment, monthsLeft: type.termMonths }).total;
        return { type, payment, months: type.termMonths, totalCost: total, totalInterest: total - cents };
    }

    function takeLoan(state, typeId, cents) {
        const type = LOAN_TYPES.find((t) => t.id === typeId);
        if (!type) return fail("Choose a loan type.");
        if (!Number.isInteger(cents) || cents < MIN_LOAN || cents > MAX_LOAN) {
            return fail("Borrow between " + formatMoney(MIN_LOAN) + " and " + formatMoney(MAX_LOAN) + ".");
        }
        if (state.income <= 0) return fail("Set a monthly income first. Lenders only lend to people who can make the payments.");
        if (loansOf(state).length >= MAX_LOANS) return fail("You can have at most " + MAX_LOANS + " loans open at once.");

        const payment = monthlyPayment(cents, type.ratePercent, type.termMonths);
        const limit = maxLoanPayment(state);
        const afterBorrowing = loanPayments(state) + payment;
        if (afterBorrowing > limit) {
            return fail("This loan would raise your monthly loan payments to " + formatMoney(afterBorrowing) +
                        ", above your limit of " + formatMoney(limit) + " (" + Math.round(PAYMENT_LIMIT * 100) + 
                        "% of income).");
        }

        if (!state.loans) state.loans = [];
        state.loanSeq = (state.loanSeq || 0) + 1;
        state.loans.push({ id: "L" + state.loanSeq, name: type.name, principal: cents, balance: cents, ratePercent: type.ratePercent, payment, monthsLeft: type.termMonths });
        state.checking += cents;
        state.history.push({ month: state.month, description: "Loan received: " + type.name, amount: cents, kind: "in" });
        recordNow(state);
        return ok("Borrowed " + formatMoney(cents) + ". You will pay " + formatMoney(payment) + " a month for " + type.termMonths + " months.");
    }

    function extraPayment(state, loanId, cents) {
        const loan = loansOf(state).find((l) => l.id === loanId);
        if (!loan) return fail("That loan was not found.");
        if (!Number.isInteger(cents) || cents <= 0) return fail("Enter an amount greater than $0.");
        if (cents >= loan.balance) return fail("That would clear the loan. Use Pay off instead (" + formatMoney(loan.balance) + ").");
        if (cents > state.checking) return fail("Checking only has " + formatMoney(state.checking) + ".");
        state.checking -= cents;
        loan.balance -= cents;
        state.history.push({ month: state.month, description: "Extra payment: " + loan.name, amount: cents, kind: "out" });
        recordNow(state);
        return ok("Paid " + formatMoney(cents) + " extra. The loan will now finish in " + loanMonthsLeft(loan) + " months.");
    }

    function payOffLoan(state, loanId) {
        const loan = loansOf(state).find((l) => l.id === loanId);
        if (!loan) return fail("That loan was not found.");
        if (loan.balance > state.checking) {
            return fail("Paying off " + loan.name + " takes " + formatMoney(loan.balance) + ", but checking has " + formatMoney(state.checking) + ".");
        }
        const interestSaved = simulate(loan).total - loan.balance;
        state.checking -= loan.balance;
        state.loans = state.loans.filter((l) => l !== loan);
        state.history.push({ month: state.month, description: "Loan paid off: " + loan.name, amount: loan.balance, kind: "out" });
        recordNow(state);
        return ok("Paid off " + loan.name + ". That saves about " + formatMoney(interestSaved) + " in future interest.");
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
            case "borrow": return takeLoan(state, a.loanType, a.cents);
            case "extraPayment": return extraPayment(state, a.loanId, a.cents);
            case "payOff": return payOffLoan(state, a.loanId);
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
    transfer, purchase, setRate, setBudget, advanceMonth, advanceMonths, recommend, advanceMonths, recommend, applyAction,
    LOAN_TYPES, MIN_LOAN, MAX_LOAN, PAYMENT_LIMIT, totalDebt, loanPayments, maxLoanPayment, quoteLoan, loanMonthsLeft,
    activeLoans: loansOf};
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.FinEngine = api;
    
})(this);
