const express = require("express");
const db = require("../db/store");
const requireAuth = require("../middleware/requireAuth");
const E = require("../../public/js/engine.js");

const router = express.Router();

router.get("/state", requireAuth, (req, res) => res.json({ state: req.user.state }));

// The browser sends an action ("transfer", "advance", ...), never balances.
// The server applies it to a copy, so a rejected action cannot leave a half-changed state.
router.post("/action", requireAuth, (req, res) => {
    const draft = structuredClone(req.user.state);
    const result = E.applyAction(draft, req.body);
    if (result.ok) db.saveState(req.user, draft);
    res.json({ result, state: req.user.state });
});

module.exports = router;
