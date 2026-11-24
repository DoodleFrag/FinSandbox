// Client-side checks are for convenience only. The server must validate again.
const form = document.getElementById("login-form");
const message = document.getElementById("form-message");
const submitBtn = document.getElementById("submit-btn");

function setError(id, text) {
    const input = document.getElementById(id);
    document.getElementById(id + "-error").textContent = text;
    input.setAttribute("aria-invalid", text ? "true" : "false");
    return !text;
}

function validate() {
    const email = form.email.value.trim();
    const password = form.password.value;
    const okEmail = setError("email", !email ? "Enter your email." : !/^\S+@\S+\.\S+$/.test(email) ? "Enter a valid email address." : "");
    const okPass = setError("password", password ? "" : "Enter your password.");
    return okEmail && okPass;
}

form.addEventListener("submit", async (e) => {
    e.preventDefault();
    message.textContent = "";
    if (!validate()) return;

    submitBtn.disabled = true;
    try {
        // Endpoint to be built with the Express server.
        const res = await fetch("/api/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: form.email.value.trim(), password: form.password.value })
        });
        if (res.ok) {
            window.location.href = "dashboard.html";
            return;
        }
        const data = await res.json().catch(() => ({}));
        message.textContent = data.error || "Incorrect email or password.";
    } catch (err) {
        message.textContent = "Could not reach the server. Check your connection and try again.";
    } finally {
        submitBtn.disabled = false;
    }
});
