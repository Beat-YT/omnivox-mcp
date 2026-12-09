<img width="1800" height="600" alt="omnivox-mcp-banner" src="https://github.com/user-attachments/assets/60e7b206-6b04-4e0b-98f8-251153b3f545" />

# Omnivox MCP

A self-hosted toolbox that logs into Omnivox once and lets anything talk to it — Claude over MCP, any assistant that can call plain HTTP tools, or your own scripts.

Under the hood it runs a persistent Puppeteer browser logged into your Omnivox session, executing requests through the mobile app's own JavaScript (without any scraping) — so challenge-response auth, cookies, and encoding are all handled natively.

### Core Features

- **An MCP server**: 35+ tools covering all of LEA, MIO messaging, schedule, calendar, documents, assignments, and college news.
- **An OpenAPI tools gateway**: every MCP tool doubled as a plain HTTP endpoint, with a live catalog and a full OpenAPI 3.1 spec at `GET /openapi.json`. Virtually any assistant or agent framework that supports JSON-described tools can use it.
- **A raw Omnivox proxy**: `/Mobl/*` passes any request straight through the authenticated session, for direct access to JSON data from the Mobile API directly.
- **A research effort**: the mobile API this all sits on is undocumented, so we document it ourselves as we reverse-engineer it. The growing field notes live in [`docs/`](docs/).

Everything runs on your machine (or your server, or a container). One instance = one Omnivox account.

## Quick start

**1. Clone and install**

```bash
git clone https://github.com/Beat-YT/omnivox-mcp.git
cd omnivox-mcp
npm install
```

**2. Get your `session.json`** (first time only, on a desktop with a UI)

On Windows, download `omnivox-connection.exe` from the [releases page](https://github.com/Beat-YT/omnivox-mcp/releases/latest) and run it: one portable file, nothing to install. On macOS or Linux, run the same app from source with `cd omnivox-connection && npm install && npm start`.

Log in through its window, save `session.json`, and place it in a folder named `data/` at the project root (or your `OMNIVOX_DATA_DIR`).

**3. Start the server**

```bash
npm start              # Express server on port 3000
```

`session.json` is the only file you handle. When the server finds it at startup, it sets up its config and browser session from it, then deletes it. From then on the session lives in the data folder's browser profile.

The server starts with MCP-over-HTTP at `/mcp?key=...`, the REST tool gateway, and the proxy. An access key is auto-generated at `data/accessKey.txt` — that's your password to the whole thing, treat it accordingly.

*(There's also a stdio mode, `npm run start:stdio`, where an MCP client launches the server as a subprocess — deprecated and not recommended.)*

### Docker

Prefer containers? Put your `session.json` in a data folder, then copy the example compose file and set your data folder path:

```bash
cp docker-compose.example.yml docker-compose.yml
# Edit docker-compose.yml — replace /path/to/config/folder with your data folder
docker compose up -d
```

The included [`docker-compose.example.yml`](docker-compose.example.yml) mounts your data folder into the container at `/data/omnivox`, exposes port 3000, sets a session-keeping refresh interval, and wires up a healthcheck. Your customized `docker-compose.yml` is gitignored.

### Re-authentication

If your session expires or you want a different account, log in again with the connection app, place the new `session.json` in your data folder and restart the server. That is all: a `session.json` in the data folder means "use this session instead", so the server erases its previous config and browser profile, sets itself up from the file, then deletes it. Your access key is kept.

`npm run reset` clears `browser/`, `config.json`, and `accessKey.txt` from the data folder so the server starts from nothing. You don't need it before installing a new `session.json`.

### Configuration

Set these as environment variables or in a `.env` file at the project root:

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | Server port |
| `OMNIVOX_DATA_DIR` | `data/` at the project root | Data directory: where you place `session.json`, and where the server keeps its config, browser profile, and access key |
| `OMNIVOX_SESSION` | *(none)* | Contents of `session.json` (JSON or base64), for hosts where a volume isn't an option. Last resort: only used when there is no `session.json` and the `browser/` folder doesn't exist. |
| `BROWSER_LAUNCH_ARGS` | *(none)* | Extra Chrome flags appended to the default launch arguments, space-separated. Useful in Docker where Chrome runs as root and needs `--no-sandbox --disable-setuid-sandbox`. |
| `BROWSER_SLEEP` | `false` | When `true`, the browser closes after 5 minutes of inactivity and relaunches on the next request. Saves memory at the cost of a cold-start delay. Not recommended for Docker setups |
| `BROWSER_REFRESH_INTERVAL` | *(disabled)* | Interval in **minutes** between automatic page refreshes to keep the Omnivox session alive. Recommended for long-lived instances (e.g. `10`). Disabled when `BROWSER_SLEEP` is `true`. |
| `BROWSER_LOCALE` | `en-CA` | Language the emulated tablet reports to Omnivox (`navigator.languages`, `Intl`, `Accept-Language`). `fr-CA` is the other realistic value. |
| `BROWSER_TIMEZONE` | `America/Toronto` | Time zone the emulated tablet reports to Omnivox pages. |
| `MCP_SERVER_URL` | *(none)* | Optional. Public base URL that enables download link generation (`get-document-link` / `get-assignment-file-link`). Set to your public domain (e.g. `https://omnivox.example.com`). |
| `ENABLE_EXTERNAL_SERVICE_LINKS` | `false` | When `true` or `1`, enables `get-service-link` tool which hands pre-authenticated links to web-only Omnivox services (lockers, advisor appointments, progression chart, ...). These link logs into the full web portal, which is why it is off by default. Enable at your own risk. With `MCP_SERVER_URL` set the tool returns a short link; otherwise it returns the raw single-use URL. |
| `DISABLE_LOGGER` | `3000` | Disables server.log file writing in data folder |

## Using it

### With an MCP assistant

Connect your MCP client to `http://localhost:3000/mcp?key=YOUR_KEY` via Streamable HTTP transport. That's it — the assistant gets all 34 tools and you can ask about grades, schedules, assignments, or messages in natural language.

### With any other assistant (REST tool gateway)

No MCP? No problem. The gateway exposes the same tools as the MCP server, with the same names, descriptions and input schemas, as plain HTTP endpoints. Import the spec into anything that speaks OpenAPI (custom GPT actions, Open WebUI, Dify, Semantic Kernel, LangChain toolkits, ...), let the assistant call the tools, done.

| Endpoint | What it returns |
|---|---|
| `GET /openapi.json` | OpenAPI 3.1 spec: one `POST /tools/{name}` operation per tool, with its description, its input as JSON Schema, and its response type |
| `GET /tools` | The same catalog as a flat JSON list (`?names=a,b` to filter) |
| `POST /tools/{name}` | Runs the tool. Arguments go in the JSON body (`{}` when there are none) |

What a tool call returns:

- **`200`**: the tool's answer. Most tools return markdown (`text/markdown`) written for the model to read as is. The few tools that declare an output schema (`get-terms`, `get-course-info`, `get-teachers`, `search-people`, ...) return JSON instead; the spec says which is which.
- **`400`**: invalid arguments, with the failing fields in `issues`.
- **`409`**: Omnivox refused to answer: a mandatory document or survey to complete, a maintenance window, an unavailable module, or an expired session. `error` holds a message meant to be relayed to the user.
- **`404`**: unknown or disabled tool. **`500`**: server-side failure.

Every endpoint needs the access key, as `Authorization: Bearer YOUR_KEY` (what the spec declares), an `x-mcp-auth` header, or a `?key=` query parameter.

```bash
# List all available tools (with their input schemas)
curl http://localhost:3000/tools -H "x-mcp-auth: YOUR_KEY"

# Get your courses
curl -X POST http://localhost:3000/tools/get-courses-summary \
  -H "x-mcp-auth: YOUR_KEY" -d '{}'

# Check your grades
curl -X POST http://localhost:3000/tools/get-grades-summary \
  -H "x-mcp-auth: YOUR_KEY" -d '{}'

# Read your inbox
curl -X POST http://localhost:3000/tools/get-mio-messages \
  -H "x-mcp-auth: YOUR_KEY" -d '{}'
```

The tools endpoint accepts JSON bodies regardless of `Content-Type` — no need to set it explicitly.

### Straight to Omnivox (the proxy)

For anything the tools don't cover, `/Mobl/*` forwards requests directly to Omnivox's mobile API through the authenticated browser — any method, any content type, session cookies included:

```bash
curl -X POST http://localhost:3000/Mobl/LeaEtudiant/GetNotesDetailModel \
  -H "x-mcp-auth: YOUR_KEY" -H "Content-Type: application/json" \
  -d '{"AnSession":"20261","noCours":"2434K6EM","noGroupe":"1011"}'
```

Pair it with the endpoint notes in [`docs/`](docs/) and you have the whole mobile API at your fingertips.

### Which one should I use?

- **An AI agent or assistant**: MCP if it supports it, otherwise the OpenAPI tool gateway. Both serve the same tools, with output shaped for a model to read.
- **Your own code** (dashboards, bots, scripts): the `/Mobl/*` proxy. It returns Omnivox's raw JSON, the endpoints and their payloads are documented in [`docs/`](docs/), and it is not tied to how the tools word things for a model.

### In your own projects

The `/Mobl/*` proxy is a full Omnivox API for anything that speaks HTTP:

- **Grade dashboard** — pull your grades into a web app or spreadsheet
- **Schedule widget** — your timetable on a home screen or desktop widget
- **Assignment tracker** — notifications for new assignments and deadlines
- **Discord/Slack bot** — get pinged when grades or messages land
- **Mobile app** — a custom Omnivox client with just the features you care about
- **Data export** — archive your grades, documents, and messages

Python, JavaScript, Swift, Kotlin, Go — whatever you like. Start from our [`docs`](docs/).

## The research corner

Omnivox's mobile API has no public documentation, so this repo doubles as a field guide. [`docs/`](docs/) collects what we've mapped so far:

- **Per-module endpoint docs** — request bodies and response shapes for every `/Mobl/` controller we've charted, from LÉA grades to MIO messaging.
- **[The service manifest](docs/services.md)** — how `GetOffreService` describes the modules the app is assembled from, what the flags actually mean, and how its change-detection hash is built.
- **[The native bridge](docs/native-bridge.md)** — how the mobile pages talk to the host app through `ComNatifOvx.js`: per-platform transports, the command/callback convention, and why it stays backward compatible with old app versions.
- **[The web handoff](docs/web-handoff.md)**: how a portal-only module in the manifest turns into the pre-authenticated URL the app opens in a native window, layer by layer.
- **Conventions** — the ×100 fixed-point grade encoding, int-sentinel "no value" markers, term ID format, the common response envelope.

Some of it was found by reading the app's bundle, some by probing live endpoints — including a few natively-served endpoints the official app doesn't even use anymore (that's how per-evaluation grades work here without HTML scraping). If you chart new territory, contributions are warmly welcome.

## Will this break?

The usual worry, on reading that this fakes the native app's JavaScript bridge: *surely the next Omnivox update kills it.* It doesn't, and not by luck. The mobile pages are served fresh from Omnivox on every load, but the native app only changes when a user installs a store update, so Skytech's own JS has to keep working against every app build still installed anywhere. It is written to assume nothing about the bridge: unknown commands are swallowed, unanswered callbacks are tolerated, and anything new is gated behind the app version the user agent declares. We pin that version, so the page never asks for something the emulated bridge doesn't know.

What can drift is the ordinary stuff: a `/Mobl/` response shape (fixed in a transformer, like any API client) and a session that eventually expires (log in again). The bridge is the *least* likely thing here to need attention. The mechanics, with the exact gates, are in [the native bridge notes](docs/native-bridge.md#backward-compatibility).

## Documentation

The [Wiki](https://github.com/Beat-YT/omnivox-mcp/wiki) is the operator's manual:

- [Setup](https://github.com/Beat-YT/omnivox-mcp/wiki/Setup) — prerequisites, installation, first login, Docker, VPS deployment, security precautions
- [Connecting Assistants](https://github.com/Beat-YT/omnivox-mcp/wiki/Connecting-Assistants) — MCP client configs, and non-MCP assistants via the tool catalog / OpenAPI spec
- [Troubleshooting](https://github.com/Beat-YT/omnivox-mcp/wiki/Troubleshooting) — common issues and fixes

For the API surface itself, the server is self-documenting: `GET /tools` and `GET /openapi.json` always reflect the running instance, and the Omnivox mobile API notes live in [`docs/`](docs/).

## Security

The short version: this behaves like a browser you left logged in on your own computer — nothing more, nothing less. The longer version, because it matters:

### Your password and 2FA are untouched

- **You log in yourself, on the real login page.** The connection app opens the official Omnivox login — password, 2-Step Verification, trusted-device prompt and all. This project never asks for, sees, stores, or replays your password or MFA codes.
- **MFA keeps working.** Omnivox's 2-Step Verification is fully compatible: you complete it once during login, and the resulting session (including the trusted-device cookie) is stored exactly as any browser would store it. Nothing here bypasses, weakens, or automates any Omnivox security mechanism — requests run through Omnivox's own JavaScript, so challenge-response auth and session expiry work exactly as Skytech designed them.
- **Keep MFA enabled.** This project works fine with it, and you should absolutely leave it on.

### What's stored, and where

- **Session cookies and browser profile** — the data folder on your disk (`data/` in the project, gitignored), same as a logged-in browser. Nothing is sent anywhere else.
- **`session.json`**: only until the server has imported it. It is deleted on the first start, and cookies are never kept as a JSON file after that.
- **Access key** — `data/accessKey.txt`, auto-generated, protects every endpoint the server exposes.
- **No external servers, no telemetry.** Everything runs on your machine or your server; all traffic goes directly between you and Omnivox. The codebase is open — audit it.

### What the access key can do

Treat `accessKey.txt` like your Omnivox password. Anyone holding it gets your full session: reading grades and messages, sending MIO, downloading documents. If it ever leaks:

1. Delete `accessKey.txt` (a new key is generated on restart), and
2. `npm run reset` + re-login if you want to invalidate the session itself.

### Hardening checklist

- **Don't expose the server to the internet unless you actually need to.** Localhost or LAN is the happy default. If you must go public: TLS via a reverse proxy (e.g. Nginx — [sample config](https://github.com/Beat-YT/omnivox-mcp/wiki/Setup#reverse-proxy-with-nginx-recommended)), and consider IP allowlisting.
- **In Docker, bind to loopback** unless you're fronting it with a proxy: `"127.0.0.1:3000:3000"` instead of `"3000:3000"`.
- **Keep the data folder private** — it's gitignored already; add file permissions, and disk encryption if it's a laptop.
- One instance, one account, by design — there is nothing multi-tenant to leak across.
- More in [Security Precautions](https://github.com/Beat-YT/omnivox-mcp/wiki/Setup#security-precautions).

### A note for Skytech

This is a personal-use client for a student's own account — functionally a browser with an API, authenticating through your own login flow, MFA included, one account per instance. It doesn't harvest credentials, doesn't circumvent any protection, and can't see anything the logged-in student can't already see in the portal themselves. If you're from Skytech or a college and have concerns, please [open an issue](https://github.com/Beat-YT/omnivox-mcp/issues) — happy to talk.

## Disclaimer

This project is unofficial and not affiliated with, endorsed by, or associated with Skytech Communications, Omnivox, or any Quebec college. It is provided as-is for personal and educational use only. Use it at your own risk — the authors are not responsible for any consequences resulting from its use, including but not limited to account restrictions, data loss, or violations of your institution's terms of service.

## License

ISC
