// FinSandbox server: serves the public/ folder and the /api routes.
const path = require("path");
const express = require("express");
const session = require("express-session");
const authRoutes = require("./routes/auth");
const simulationRoutes = require("./routes/simulation");

const app = express();
const isProd = process.env.NODE_ENV === "production";

let secret = process.env.SESSION_SECRET;
if (!secret) {
    if (isProd) {
        console.error("SESSION_SECRET must be set in production.");
        process.exit(1);
    }
    secret = "dev-only-secret-change-me";
    console.warn("Using a development session secret. Set SESSION_SECRET before deploying.");
}

app.disable("x-powered-by");
if (isProd) app.set("trust proxy", 1); // hosts like Render sit behind a proxy

app.use(express.json({ limit: "10kb" }));
app.use(session({
    name: "finsandbox.sid",
    secret,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", secure: isProd, maxAge: 1000 * 60 * 60 * 24 * 7 }
}));

app.use("/api", authRoutes);
app.use("/api", simulationRoutes);
app.use("/api", (req, res) => res.status(404).json({ error: "Not found." }));

app.use(express.static(path.join(__dirname, "..", "public")));

app.use((err, req, res, next) => {
    if (err.status !== 400) console.error(err);
    res.status(err.status === 400 ? 400 : 500).json({ error: err.status === 400 ? "Bad request." : "Server error." });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log("FinSandbox running at http://localhost:" + PORT));
