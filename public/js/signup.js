// Client-side checks are for convenience only. The server must validate again.
const form = document.getElementById("signup-form");
const message = document.getElementById("form-message");
const submitBtn = document.getElementById("submit-btn");

function setError(id, text) {
    const input = document.getElementById(id);
    document.getElementById(id + "-error").textContent = text;
    input.setAttribute("aria-invalid", text ? "true" : "false");
    return !text;
}

function validate() {
    const name = form.name.value.trim();
    const email = form.email.value.trim();
    const password = form.password.value;
    const confirm = form.confirm.value;

    const results = [
        setError("name", name ? "" : "Enter a display name."),
        setError("email", !email ? "Enter your email." : !/^\S+@\S+\.\S+$/.test(email) ? "Enter a valid email address." : ""),
        setError("password", password.length >= 8 ? "" : "Use at least 8 characters."),
        setError("confirm", confirm === password ? "" : "Passwords do not match.")
    ];
    return results.every(Boolean);
}

form.addEventListener("submit", async (e) => {
    e.preventDefault();
    message.textContent = "";
    if (!validate()) return;

    submitBtn.disabled = true;
    try {
        // Endpoint to be built with the Express server.
        const res = await fetch("/api/signup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                name: form.name.value.trim(),
                email: form.email.value.trim(),
                password: form.password.value
            })
        });
        if (res.ok) {
            window.location.href = "dashboard.html";
            return;
        }
        const data = await res.json().catch(() => ({}));
        message.textContent = data.error || "Could not create the account. Try a different email.";
    } catch (err) {
        message.textContent = "Could not reach the server. Check your connection and try again.";
    } finally {
        submitBtn.disabled = false;
    }
});
