// Minimal user storage in one JSON file. Fine for a course project and a single server process.
// For real deployment, swap this module for a database (the rest of the server only uses these functions).
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const FILE = process.env.DATA_FILE || path.join(__dirname, "users.json");

function load() {
    try {
        return JSON.parse(fs.readFileSync(FILE, "utf8"));
    } catch (err) {
        if (err.code === "ENOENT") return [];
        throw err;
    }
}

let users = load();

const SAVE_DELAY_MS = 1000;
let saveTimer = null;
let dirty = false;

// Write to a temp file then rename, so a crash mid-write cannot corrupt users.json.
function flush() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    if (!dirty) return;
    dirty = false;
    const tmp = FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(users, null, 2));
    fs.renameSync(tmp, FILE);
}

// Changes are kept in memory straight away and written to disk at most once per second.
function scheduleSave() {
    dirty = true;
    if (!saveTimer) saveTimer = setTimeout(flush, SAVE_DELAY_MS);
}

// Don't lose pending changes when the server is stopped.
for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => { flush(); process.exit(0); });
}

const findByEmail = (email) => users.find((u) => u.email === email);
const findById = (id) => users.find((u) => u.id === id);

function create({ name, email, passwordHash, state }) {
    const user = { id: crypto.randomUUID(), name, email, passwordHash, state, createdAt: new Date().toISOString() };
    users.push(user);
    dirty = true;
    flush(); // new accounts are written immediately
    return user;
}

function saveState(user, state) {
    user.state = state;
    scheduleSave();
}

module.exports = { findByEmail, findById, create, saveState, flush };
