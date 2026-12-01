// Guest mode: the whole simulation lives in memory and disappears on refresh.
(function () {
    const E = window.FinEngine;
    // Storage adapter. Guests keep state in memory (lost on refresh).
    // For logged-in users, add a second adapter that loads state from the server
    // and sends actions (transfer, purchase, advance) instead of balances.
    const guestStore = {
        mode: "guest",
        load: () => E.createState(),
        act: async (current, action) => ({ result: E.applyAction(current, action), state: current })
    };
    const accountStore = {
        mode: "account",
        async load() {
            const res = await fetch("/api/state");
            if (!res.ok) throw new Error("Could not load state");
            return (await res.json()).state;
        },
        async act(current, action) {
            try {
                const res = await fetch("/api/action", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(action)
                });
                if (res.status === 401) {
                    window.location.href = "login.html";
                    return { result: { ok: false, error: "Your session expired. Please log in again." }, state: current };
                }
                const data = await res.json();
                return { result: data.result || { ok: false, error: data.error || "Something went wrong." }, state: data.state || current };
            } catch (err) {
                return { result: { ok: false, error: "Could not reach the server." }, state: current };
            }
        }
    };

    let store = guestStore;
    let state = E.createState();
    let chart = null;
    let suggestMode = "income";

    const $ = (id) => document.getElementById(id);
    const money = E.formatMoney;
    const dollars = (cents) => (cents / 100).toFixed(2);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function setStatus(text, isError) {
        const el = $("status");
        el.textContent = text;
        el.classList.toggle("error", Boolean(isError));
    }

    function report(result) {
        setStatus(result.ok ? result.message : result.error, !result.ok);
        render();
    }

    // Every user action goes through here, so guests and accounts share one code path.
    async function run(action) {
        const out = await store.act(state, action);
        state = out.state;
        report(out.result);
        return out.result;
    }

    function showAccountUi(me) {
        document.querySelector("#mode-banner p").textContent = "Signed in as " + me.name + ". Your simulation is saved automatically.";
        const list = document.querySelector(".site-nav ul");
        list.textContent = "";
        const homeItem = document.createElement("li");
        const home = document.createElement("a");
        home.href = "index.html";
        home.textContent = "Home";
        homeItem.appendChild(home);
        const outItem = document.createElement("li");
        const logout = document.createElement("button");
        logout.type = "button";
        logout.className = "btn";
        logout.textContent = "Log out";
        logout.addEventListener("click", async () => {
            await fetch("/api/logout", { method: "POST" }).catch(() => {});
            window.location.href = "index.html";
        });
        outItem.appendChild(logout);
        list.append(homeItem, outItem);
    }

    // Logged in? Use the account store. No session (or no server at all)? Stay a guest.
    async function init() {
        try {
            const res = await fetch("/api/me");
            if (res.ok) {
                const me = await res.json();
                store = accountStore;
                state = await store.load();
                showAccountUi(me);
            }
        } catch (err) {
            store = guestStore;
            state = guestStore.load();
        }
        buildShop();
        buildPresets();
        buildLoanTypes();
        syncInputs();
        render();
    }

    function buildShop() {
        const list = $("shop");
        E.MARKETPLACE.forEach((item) => {
            const li = document.createElement("li");
            const name = document.createElement("span");
            name.textContent = item.name;
            const price = document.createElement("span");
            price.className = "price";
            price.textContent = money(item.price);
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "btn btn-dark";
            btn.textContent = "Buy";
            btn.setAttribute("aria-label", "Buy " + item.name + " for " + money(item.price));
            btn.addEventListener("click", () => run({ type: "purchase", itemId: item.id }));
            const right = document.createElement("span");
            right.append(price, " ", btn);
            li.append(name, right);
            list.appendChild(li);
        });
    }

    function buildPresets() {
        E.RATE_PRESETS.forEach((p) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "btn";
            btn.textContent = p.label + " " + p.percent + "%";
            btn.addEventListener("click", () => {
                $("rate").value = p.percent;
                run({ type: "setRate", percent: p.percent });
            });
            $("presets").appendChild(btn);
        });
    }

    function syncInputs() {
        $("income").value = dollars(state.income);
        $("groceries").value = dollars(state.groceries);
        $("fixed").value = dollars(state.fixedCosts);
        $("rate").value = state.ratePercent;
        $("auto-groceries").checked = state.autoGroceries;
    }

    function renderSuggestion() {
        const rec = E.recommend(state, suggestMode);
        $("sug-save").textContent = money(rec.save);
        $("sug-keep").textContent = money(rec.keep);
        $("sug-text").textContent = rec.text;
        $("sug-apply").disabled = rec.transfer <= 0;
        $("sug-apply").dataset.amount = rec.transfer;
        document.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === suggestMode)));
    }

    function renderHistory() {
        const body = $("history");
        body.textContent = "";
        state.history.slice().reverse().forEach((h) => {
            const tr = document.createElement("tr");
            const m = document.createElement("td");
            m.textContent = h.month;
            const d = document.createElement("td");
            d.textContent = h.description;
            const a = document.createElement("td");
            a.className = "num " + (h.kind === "in" ? "amt-in" : h.kind === "out" ? "amt-out" : "");
            a.textContent = (h.kind === "in" ? "+" : h.kind === "out" ? "-" : "") + money(h.amount);
            tr.append(m, d, a);
            body.appendChild(tr);
        });
    }

    function renderChart() {
        if (typeof Chart === "undefined") {
            $("chart-fallback").hidden = false;
            return;
        }
        const labels = state.series.map((p) => p.month);
        const net = state.series.map((p) => p.net / 100);
        const sav = state.series.map((p) => p.savings / 100);
        if (!chart) {
            chart = new Chart($("chart"), {
                type: "line",
                data: {
                    labels,
                    datasets: [
                        { label: "Net worth", data: net, borderColor: "#4646be", backgroundColor: "#4646be", borderWidth: 3, pointRadius: 3, tension: 0 },
                        { label: "Savings", data: sav, borderColor: "#b89e00", backgroundColor: "#b89e00", borderWidth: 3, borderDash: [6, 4], pointRadius: 3, tension: 0 }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: reducedMotion ? false : { duration: 300 },
                    scales: {
                        x: { title: { display: true, text: "Month" } },
                        y: { title: { display: true, text: "Balance ($)" }, ticks: { callback: (v) => "$" + v } }
                    }
                }
            });
        } else {
            chart.data.labels = labels;
            chart.data.datasets[0].data = net;
            chart.data.datasets[1].data = sav;
            chart.update();
        }
    }

    function buildLoanTypes() {
        E.LOAN_TYPES.forEach((t) => {
            const opt = document.createElement("option");
            opt.value = t.id;
            opt.textContent = t.name + " · " + t.ratePercent + "%";
            $("loan-type").appendChild(opt);
        });
    }

    // Preview of what the loan in the form would cost, shown before borrowing.
    function renderLoanQuote() {
    const el = $("loan-quote");
    const cents = E.parseMoney($("loan-amount").value);
    const q = cents === null ? null : E.quoteLoan($("loan-type").value, cents);
    el.textContent = q
        ? "You would pay " + money(q.payment) + " a month for " + q.months + " months. Total interest: " + money(q.totalInterest) + "."
        : "Enter an amount to see the monthly payment and total interest.";
    }

    function renderLoans() {
        const debt = E.totalDebt(state);
        $("debt-wrap").hidden = debt === 0;
        $("debt").textContent = money(debt);

        const list = $("loan-list");
        list.textContent = "";
        E.activeLoans(state).forEach((loan) => {
            const li = document.createElement("li");
            li.className = "loan";

            const title = document.createElement("h3");
            const name = document.createElement("span");
            name.textContent = loan.name;
            const bal = document.createElement("span");
            bal.className = "loan-balance";
            bal.textContent = money(loan.balance) + " owed";
            title.append(name, bal);

            const info = document.createElement("p");
            const left = E.loanMonthsLeft(loan);
            info.textContent = money(loan.payment) + " a month at " + loan.ratePercent + "% a year. " + left + (left === 1 ? " month" : " months") + " left.";

            const actions = document.createElement("div");
            actions.className = "loan-actions";
            const input = document.createElement("input");
            input.setAttribute("inputmode", "decimal");
            input.setAttribute("autocomplete", "off");
            input.placeholder = "Extra $";
            input.setAttribute("aria-label", "Extra payment toward " + loan.name);
            const extra = document.createElement("button");
            extra.type = "button";
            extra.className = "btn btn-dark";
            extra.textContent = "Pay extra";
            extra.addEventListener("click", () => {
                const cents = E.parseMoney(input.value);
                if (cents === null) return report({ ok: false, error: "Enter an extra payment like 50 or 120.50." });
                run({ type: "extraPayment", loanId: loan.id, cents });
            });
            const payoff = document.createElement("button");
            payoff.type = "button";
            payoff.className = "btn";
            payoff.textContent = "Pay off (" + money(loan.balance) + ")";
            payoff.addEventListener("click", () => run({ type: "payOff", loanId: loan.id }));
            actions.append(input, extra, payoff);

            li.append(title, info, actions);
            list.appendChild(li);
        });
    }

    function render() {
        $("month-label").textContent = "Month " + state.month;
        $("checking").textContent = money(state.checking);
        $("checking").classList.toggle("overdrawn", state.checking < 0);
        $("savings").textContent = money(state.savings);
        $("net").textContent = money(E.netWorth(state));
        renderSuggestion();
        renderHistory();
        renderLoans();
        renderLoanQuote();
        renderChart();
        
    }

    $("transfer-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const cents = E.parseMoney($("amount").value);
        if (cents === null) return report({ ok: false, error: "Enter an amount like 300 or 25.50." });
        const result = await run({ type: "transfer", direction: $("direction").value, cents });
        if (result.ok) $("amount").value = "";
    });

    $("rate-form").addEventListener("submit", (e) => {
        e.preventDefault();
        const text = $("rate").value.trim();
        run({ type: "setRate", percent: text === "" ? NaN : Number(text) });
    });

    document.querySelectorAll("[data-months]").forEach((btn) => {
        btn.addEventListener("click", () => run({ type: "advance", months: Number(btn.dataset.months) }));
    });

    $("budget-form").addEventListener("submit", (e) => {
        e.preventDefault();
        const vals = ["income", "groceries", "fixed"].map((id) => E.parseMoney($(id).value, true));
        if (vals.includes(null)) return report({ ok: false, error: "Enter budget amounts like 1500 or 120.50 (0 is fine)." });
        run({ type: "setBudget", income: vals[0], groceries: vals[1], fixedCosts: vals[2], autoGroceries: $("auto-groceries").checked });
    });

    $("sug-apply").addEventListener("click", () => {
        run({ type: "transfer", direction: "toSavings", cents: Number($("sug-apply").dataset.amount) });
    });

    $("reset").addEventListener("click", async () => {
        if (!window.confirm("Start over? Your current simulation will be lost.")) return;
        await run({ type: "reset" });
        syncInputs();
    });

    document.querySelectorAll("[data-mode]").forEach((btn) => {
        btn.addEventListener("click", () => { suggestMode = btn.dataset.mode; renderSuggestion(); });
    });

    $("loan-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    
    const cents = E.parseMoney($("loan-amount").value);
    if (cents === null) return report({ ok: false, error: "Enter an amount like 2000 or 1500.50." });

    const result = await run({ type: "borrow", loanType: $("loan-type").value, cents });
    if (result.ok) $("loan-amount").value = "";
    });

    $("loan-amount").addEventListener("input", renderLoanQuote);
    $("loan-type").addEventListener("change", renderLoanQuote);

    init();
})();