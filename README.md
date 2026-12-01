# FinSandbox

**Learn money by playing with time.**

FinSandbox is a web-based financial simulator for college and university students, based on Canadian banking. Users get virtual checking and savings accounts and a small fake store. They can set a monthly budget, take out loans, and fast-forward time to see how their decisions play out. All money is fictional. FinSandbox is an educational tool, not a bank.

Course project for **SOEN 287, Web Programming (Fall 2026)**.

- **Live version:** https://finsandbox.onrender.com/ (free hosting plan: the first load after inactivity can take up to a minute, and saved accounts reset when the service restarts)
- **Graded version:** the Git tag `final`

## Team

| Name | Role |
|---|---|
| Ian Duthler | Individual project: design, front end, back end, tests, documentation |

## Tech stack

- **Front end:** semantic HTML5, responsive CSS, vanilla JavaScript, [Chart.js](https://www.chartjs.org/) (included locally as `chart.umd.min.js`)
- **Back end:** Node.js with Express, `express-session` for sessions, `bcryptjs` for password hashing
- **Storage:** a single JSON file (`server/db/users.json`), with no SQL database
- **Tests:** plain Node unit tests for the simulation engine

## Features

**Public page and accounts**
- Public landing page, usable without logging in
- Guest mode: try the full simulator without an account (progress is lost on refresh)
- Registration and login; passwords are stored only as bcrypt hashes
- Session-based authentication, with logout
- Logged-in users have their simulation saved and restored on every login

**Simulator**
- Checking and savings accounts with transfers between them
- Marketplace of fictional purchases
- Monthly budget: income, groceries (optional automatic payment) and fixed costs such as rent
- Savings interest with an adjustable rate and presets based on typical Canadian rates
- Advance time by 1, 6 or 12 months
- Chart of net worth and savings over time
- Transaction history
- Suggested savings: an income-based guideline or a checking-balance guideline
- Loans: three loan types, monthly payment preview, a payment cap of 35% of income, extra payments and early payoff; net worth subtracts debt

**Security and quality**
- All rules run through one shared file, `engine.js`, in integer cents (no floating-point errors)
- For accounts, the browser sends *actions*, never balances; the server recomputes the result and saves it only if valid
- Per-user data isolation: the user is always taken from the server-side session, never from the request
- Server-side validation of every submitted form (name, email, password, amounts)
- No `innerHTML` or `eval`; all dynamic text is inserted as text
- Session cookie is HttpOnly, SameSite=Lax, and Secure in production; session id regenerated on login
- Request body size limit; generic login error messages

## Project structure

```
FinSandbox/
├── public/                 # everything the browser loads
│   ├── index.html, login.html, signup.html, dashboard.html
│   ├── css/                # auth.css, common.css, index.css, dashboard.css
│   └── js/                 # index.js, login.js, signup.js, dashboard.js,
│                           # engine.js, session.js, chart.umd.min.js
├── server/                 # back end (never served to visitors)
│   ├── server.js           # app setup, sessions, static files
│   ├── routes/             # auth.js, simulation.js
│   ├── middleware/         # requireAuth.js
│   └── db/                 # store.js (JSON file storage); users.json is created at runtime
├── tests/
│   └── engine.test.js      # unit tests for the engine
├── package.json
└── README.md
```

## Setup and run

**Requirements:** [Node.js](https://nodejs.org/) (current LTS) and npm.

```bash
git clone <this repository's URL>
cd FinSandbox
npm install
npm test        # runs the engine unit tests
npm start       # starts the server
```

Then open **http://localhost:3000**.

- Choose **Try it free** to play as a guest, or sign up to create an account.
- `server/db/users.json` is created automatically on the first signup.

### Environment variables

No secrets are stored in the source code.

| Variable | Purpose | Default |
|---|---|---|
| `SESSION_SECRET` | Secret used to sign session cookies. **Required** when `NODE_ENV=production`. | none |
| `NODE_ENV` | Set to `production` only when deployed (makes the cookie Secure and turns on proxy trust). | unset |
| `PORT` | Port to listen on | 3000 |
| `DATA_FILE` | Path of the JSON data file | `server/db/users.json` |

> Do **not** set `NODE_ENV=production` on your own computer. The cookie becomes Secure and is only sent over HTTPS, so login will not work on `http://localhost`.

## Known limitations

- No login rate limiting and no CSRF token (the cookie is SameSite=Lax)
- Sessions are kept in memory, so a server restart logs everyone out
- Single JSON file: suited to one server process; a crash within about a second of a change can lose that change
- Guest progress is not carried into a new account
- Loan rates and terms are illustrative

See the project report for the full security self-review and future work.