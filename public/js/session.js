// Shared by index.html, login.html and signup.html.
// Checks for a login session and adjusts the page to match. (dashboard.js does this for the dashboard.)
(async function () {
    let me = null;
    try {
        const res = await fetch("/api/me");
        if (res.ok) me = await res.json();
    } catch (err) {
        return; // no server: stay in guest view
    }
    if (!me) return;

    // Already logged in? The login and signup pages are no use.
    if (/\/(login|signup)\.html$/.test(window.location.pathname)) {
        window.location.replace("dashboard.html");
        return;
    }

    // Header: swap Log in / Sign up for Dashboard / Log out.
    const list = document.querySelector(".site-nav ul");
    if (list) {
        list.querySelectorAll('a[href="login.html"], a[href="signup.html"]').forEach((a) => a.closest("li").remove());

        const dashItem = document.createElement("li");
        const dash = document.createElement("a");
        dash.href = "dashboard.html";
        dash.className = "btn";
        dash.textContent = "Dashboard";
        dashItem.appendChild(dash);

        const outItem = document.createElement("li");
        const logout = document.createElement("button");
        logout.type = "button";
        logout.className = "btn btn-outline";
        logout.textContent = "Log out";
        logout.addEventListener("click", async () => {
            await fetch("/api/logout", { method: "POST" }).catch(() => {});
            window.location.href = "index.html";
        });
        outItem.appendChild(logout);

        list.append(dashItem, outItem);
    }

    // Landing page hero: point the buttons at the account instead of the guest flow.
    const heroLinks = document.querySelectorAll(".hero-actions a");
    heroLinks.forEach((a) => {
        if (a.getAttribute("href") === "dashboard.html") a.textContent = "Go to your dashboard";
        if (a.getAttribute("href") === "signup.html") a.hidden = true;
    });
    const note = document.querySelector(".hero-note");
    if (note) note.textContent = "Signed in as " + me.name + ". Your progress is saved automatically.";
})();
