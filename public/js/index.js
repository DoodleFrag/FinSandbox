// Landing-page demo. Display only: the real calculations will live on the server.
(function () {
    const START_SAVINGS = 300;
    const OTHER_CASH = 600;          // $1000 - $300 saved - $100 spent
    const MONTHLY_RATE = 0.025 / 12;
    const MAX_MONTHS = 12;

    const line = document.getElementById("demo-line");
    const dot = document.getElementById("demo-dot");
    const savingsEl = document.getElementById("demo-savings");
    const interestEl = document.getElementById("demo-interest");
    const netEl = document.getElementById("demo-net");
    const buttons = document.querySelectorAll(".demo-buttons button");

    const money = (n) => "$" + n.toFixed(2);
    const savingsAt = (m) => START_SAVINGS * Math.pow(1 + MONTHLY_RATE, m);

    const minNet = OTHER_CASH + START_SAVINGS;
    const maxNet = OTHER_CASH + savingsAt(MAX_MONTHS);
    const x = (m) => 20 + (m / MAX_MONTHS) * 285;
    const y = (net) => 120 - ((net - minNet) / (maxNet - minNet)) * 100;

    function render(months) {
        const savings = savingsAt(months);
        const net = OTHER_CASH + savings;
        const pts = [];
        for (let m = 0; m <= months; m++) {
            pts.push(x(m).toFixed(1) + "," + y(OTHER_CASH + savingsAt(m)).toFixed(1));
        }
        line.setAttribute("points", pts.join(" "));
        dot.setAttribute("cx", x(months).toFixed(1));
        dot.setAttribute("cy", y(net).toFixed(1));
        savingsEl.textContent = money(savings);
        interestEl.textContent = money(savings - START_SAVINGS);
        netEl.textContent = money(net);
        buttons.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.months) === months)));
    }

    buttons.forEach((b) => b.addEventListener("click", () => render(Number(b.dataset.months))));
    render(MAX_MONTHS);
})();
