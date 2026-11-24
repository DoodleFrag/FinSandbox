const express = require("express");
const bcrypt = require("bcryptjs");
const db = require("../db/store");
const requireAuth = require("../middleware/requireAuth");
const E = require("../../public/js/engine.js");

const router = express.Router();
const EMAIL_RE = /^\S+@\S+\.\S+$/;
// Compared against when the email is unknown, so "no such user" takes as long as "wrong password".
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

// New session id on every login prevents session fixation.
function startSession(req, user, done) {
    req.session.regenerate((err) => {
        if (err) return done(err);
        req.session.userId = user.id;
        req.session.save(done);
    });
}

router.post("/signup", async (req, res, next) => {
    try {
        const body = req.body || {};
        const name = String(body.name || "").trim();
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");

        if (!name || name.length > 40) return res.status(400).json({ error: "Enter a display name up to 40 characters." });
        if (!EMAIL_RE.test(email) || email.length > 254) return res.status(400).json({ error: "Enter a valid email address." });
        if (password.length < 8 || password.length > 72) return res.status(400).json({ error: "Use a password of 8 to 72 characters." });

        const passwordHash = await bcrypt.hash(password, 12);
        if (db.findByEmail(email)) return res.status(409).json({ error: "That email is already registered. Try logging in." });

        const user = db.create({ name, email, passwordHash, state: E.createState() });
        startSession(req, user, (err) => (err ? next(err) : res.status(201).json({ name: user.name })));
    } catch (err) {
        next(err);
    }
});

router.post("/login", async (req, res, next) => {
    try {
        const body = req.body || {};
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");

        const user = db.findByEmail(email);
        const match = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
        if (!user || !match) return res.status(401).json({ error: "Incorrect email or password." });

        startSession(req, user, (err) => (err ? next(err) : res.json({ name: user.name })));
    } catch (err) {
        next(err);
    }
});

router.post("/logout", (req, res) => {
    req.session.destroy(() => {
        res.clearCookie("finsandbox.sid");
        res.json({ ok: true });
    });
});

router.get("/me", requireAuth, (req, res) => res.json({ name: req.user.name }));

module.exports = router;
