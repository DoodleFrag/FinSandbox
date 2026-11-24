const db = require("../db/store");

// Attaches req.user or answers 401. The user id comes from the server-side session, never from the request body.
module.exports = function requireAuth(req, res, next) {
    const user = req.session && req.session.userId ? db.findById(req.session.userId) : null;
    if (!user) return res.status(401).json({ error: "Log in required." });
    req.user = user;
    next();
};
