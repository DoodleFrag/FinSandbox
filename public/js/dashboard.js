// Guest mode: the whole simulation lives in memory and disappears on refresh.
(function () {
    const E = window.FinEngine;
    // Storage adapter. Guests keep state in memory (lost on refresh).
    // For logged-in users, add a second adapter that loads state from the server
    // and sends actions (transfer, purchase, advance) instead of balances.
    const guestStore = { mode: "guest", load: () => E.createState(), save: () => {} };
    const store = guestStore;

    let state = store.load();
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
        store.save(state);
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
            btn.addEventListener("click", () => report(E.purchase(state, item.id)));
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
                report(E.setRate(state, p.percent));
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

    function render() {
        $("month-label").textContent = "Month " + state.month;
        $("checking").textContent = money(state.checking);
        $("checking").classList.toggle("overdrawn", state.checking < 0);
        $("savings").textContent = money(state.savings);
        $("net").textContent = money(E.netWorth(state));
        renderSuggestion();
        renderHistory();
        renderChart();
    }

    $("transfer-form").addEventListener("submit", (e) => {
        e.preventDefault();
        const cents = E.parseMoney($("amount").value);
        if (cents === null) return report({ ok: false, error: "Enter an amount like 300 or 25.50." });
        const result = E.transfer(state, $("direction").value, cents);
        if (result.ok) $("amount").value = "";
        report(result);
    });

    $("rate-form").addEventListener("submit", (e) => {
        e.preventDefault();
        const text = $("rate").value.trim();
        report(E.setRate(state, text === "" ? NaN : Number(text)));
    });

    document.querySelectorAll("[data-months]").forEach((btn) => {
        btn.addEventListener("click", () => report(E.advanceMonths(state, Number(btn.dataset.months))));
    });

    $("reset").addEventListener("click", () => {
        if (!window.confirm("Start over? Your current simulation will be lost.")) return;
        state = store.load();
        syncInputs();
        setStatus("Fresh start. You have $1,000.00 in checking.");
        render();
    });

    $("budget-form").addEventListener("submit", (e) => {
        e.preventDefault();
        const vals = ["income", "groceries", "fixed"].map((id) => E.parseMoney($(id).value, true));
        if (vals.includes(null)) return report({ ok: false, error: "Enter budget amounts like 1500 or 120.50 (0 is fine)." });
        report(E.setBudget(state, vals[0], vals[1], vals[2], $("auto-groceries").checked));
    });

    document.querySelectorAll("[data-mode]").forEach((btn) => {
        btn.addEventListener("click", () => { suggestMode = btn.dataset.mode; renderSuggestion(); });
    });

    $("sug-apply").addEventListener("click", () => {
        report(E.transfer(state, "toSavings", Number($("sug-apply").dataset.amount)));
    });

    buildShop();
    buildPresets();
    syncInputs();
    render();
})();