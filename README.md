<img width="1800" height="600" alt="omnivox-mcp-banner" src="https://github.com/user-attachments/assets/60e7b206-6b04-4e0b-98f8-251153b3f545" />

# Omnivox MCP

A self-hosted toolbox that logs into Omnivox once and lets anything talk to it: Claude over MCP, any assistant that can call plain HTTP tools, or your own scripts.

Under the hood, it runs a persistent Puppeteer browser logged into your Omnivox session and executes requests through the mobile app's own JavaScript, without any scraping. Challenge-response auth, cookies, and encoding are all handled natively.

### Core Features

- **An MCP server**: 35+ tools covering all of LEA, MIO messaging, schedule, calendar, documents, assignments, transcript, progression chart, and college news.
- **An OpenAPI tools gateway**: every MCP tool doubled as a plain HTTP endpoint, with a live catalog and a full OpenAPI 3.1 spec at `GET /openapi.json`. Virtually any assistant or agent framework that supports JSON-described tools can use it.
- **A raw Omnivox proxy**: `/Mobl/` passes any request straight through the authenticated session, for direct access to JSON data from the Mobile API directly.
- **A research effort**: the mobile API this all sits on is undocumented, so we document it ourselves as we reverse-engineer it. The growing field notes live in [`docs/`](docs/).

Everything runs on your machine (or your server, or a container). One instance = one Omnivox account.

### Which one should I use?

- **An AI agent or assistant**: MCP if it supports it, otherwise the OpenAPI tool gateway. Both serve the same tools, with output shaped for a model to read.
- **Your own code** (dashboards, bots, scripts): the `/Mobl/` proxy. It returns Omnivox's raw JSON, the endpoints and their payloads are documented in [`docs/`](docs/), and it is not tied to prose.

Tool output is mostly markdown written for a model, and it gets reworded whenever that helps the model. Because it's prose, we advise against using it raw in your own code.

## Quick start

To run the server, you need Node.js or Docker. The first login also needs a computer with a screen, for the login window.

**1. Clone and install**

```bash
git clone https://github.com/Beat-YT/omnivox-mcp.git
cd omnivox-mcp
npm install
```

**2. Start the server**

```bash
npm start              # Express server on port 3000
```

On first start, the server generates an access key in `data/accessKey.txt` and waits for a session. That key is your password to the whole thing, so treat it accordingly.

**3. Log in** (on a desktop with a UI)

On Windows, download `omnivox-connection.exe` from the [releases page](https://github.com/Beat-YT/omnivox-mcp/releases/latest) and run it: one portable file, nothing to install. On macOS or Linux, run the same app from source with `cd omnivox-connection && npm install && npm start`.

Log in through its window, then enter the server URL and the access key and click **Send to server** (pasting your MCP URL with `?key=` fills both). The server switches to the session right away: no file to copy, no restart. When the session expires, do the same again.

If the desktop cannot reach the server, download `session.json` instead, place it in the `data/` folder (or your `OMNIVOX_DATA_DIR`) and restart the server.

### Docker

Prefer containers? Copy the example compose file, set your data folder path, start it, then log in with the connection app and send the session to the container's port 3000:

```bash
cp docker-compose.example.yml docker-compose.yml
# Edit docker-compose.yml — replace /path/to/config/folder with your data folder
docker compose up -d
```

For logging in again when the session expires, environment variables, reverse proxy and VPS setup, see [Setup](https://github.com/Beat-YT/omnivox-mcp/wiki/Setup) in the wiki.

## Documentation

The [Wiki](https://github.com/Beat-YT/omnivox-mcp/wiki) is the operator's manual:

- [Setup](https://github.com/Beat-YT/omnivox-mcp/wiki/Setup) — prerequisites, installation, first login, re-authentication, Docker, VPS deployment, environment variables, security precautions
- [Connecting Assistants](https://github.com/Beat-YT/omnivox-mcp/wiki/Connecting-Assistants) — MCP client configs, and non-MCP assistants via the tool catalog / OpenAPI spec
- [Tools](https://github.com/Beat-YT/omnivox-mcp/wiki/Tools) — every tool an assistant gets, with parameters and behavior notes
- [Omnivox API](https://github.com/Beat-YT/omnivox-mcp/wiki/Omnivox-API) — the `/Mobl/` proxy and the mobile API docs, for your own code
- [Troubleshooting](https://github.com/Beat-YT/omnivox-mcp/wiki/Troubleshooting) — common issues and fixes

For the API surface itself, the server is self-documenting: `GET /tools` and `GET /openapi.json` always reflect the running instance, and the Omnivox mobile API notes live in [`docs/`](docs/).

## Using it

### With an MCP assistant

Connect your MCP client to `http://localhost:3000/mcp?key=YOUR_KEY` via Streamable HTTP transport. That's it — the assistant gets every tool and you can ask about grades, schedules, assignments, or messages in natural language.

Also give it [`SKILL.md`](SKILL.md) as a skill or as custom instructions. It explains the IDs, the delta annotations, and the workflows that combine tools well.

### With any other assistant (REST tool gateway)

No MCP? No problem. The gateway exposes the same tools as plain HTTP endpoints. Import `GET /openapi.json` into anything that speaks OpenAPI (custom GPT actions, Open WebUI, Dify, Semantic Kernel, LangChain toolkits, ...), let the assistant call the tools, done. Endpoints, status codes and auth are in [Connecting Assistants](https://github.com/Beat-YT/omnivox-mcp/wiki/Connecting-Assistants#non-mcp-assistants-openapi--json-tool-definitions).

### Web-only services (opt-in)

Some parts of Omnivox are web pages with no API behind them: lockers, advisor appointments, tax slips, print credits, and more. To let an assistant open them, set `ENABLE_EXTERNAL_SERVICE_LINKS=true`. The `get-service-link` tool then returns pre-authenticated links to those pages. It's off by default because each link logs into your full Omnivox account. See [Tools](https://github.com/Beat-YT/omnivox-mcp/wiki/Tools#web-only-services) in the wiki.

### Straight to Omnivox (the proxy)

For anything the tools don't cover, `/Mobl/` forwards requests directly to Omnivox's mobile API through the authenticated browser — any method, any content type, session cookies included:

```bash
curl -X POST http://localhost:3000/Mobl/LeaEtudiant/GetNotesDetailModel \
  -H "x-mcp-auth: YOUR_KEY" -H "Content-Type: application/json" \
  -d '{"AnSession":"20261","noCours":"2434K6EM","noGroupe":"1011"}'
```

On the proxy, send the access key in a header. The proxy forwards the whole URL to Omnivox, so a `?key=` parameter would reach Omnivox too.

Pair it with the endpoint notes in [`docs/`](docs/) and you have the whole mobile API at your fingertips. Status codes and the Omnivox response envelope are in [Omnivox API](https://github.com/Beat-YT/omnivox-mcp/wiki/Omnivox-API).

### In your own projects

The `/Mobl/` proxy is a full Omnivox API for anything that speaks HTTP:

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

## Security

The short version: this behaves like a browser you left logged in on your own computer — nothing more, nothing less. The longer version, because it matters:

### Your password and 2FA are untouched

- **You log in yourself, on the real login page.** The connection app opens the official Omnivox login — password, 2-Step Verification, trusted-device prompt and all. This project never asks for, sees, stores, or replays your password or MFA codes.
- **MFA keeps working.** Omnivox's 2-Step Verification is fully compatible: you complete it once during login, and the resulting session (including the trusted-device cookie) is stored exactly as any browser would store it. Nothing here bypasses, weakens, or automates any Omnivox security mechanism — requests run through Omnivox's own JavaScript, so challenge-response auth and session expiry work exactly as Skytech designed them.
- **Keep MFA enabled.** This project works fine with it, and you should absolutely leave it on.

### What's stored, and where

- **Session cookies and browser profile** — the data folder on your disk (`data/` in the project, gitignored), same as a logged-in browser. Nothing is sent anywhere else.
- **`session.json`**: only until the server has imported it. A session sent from the connection app is written there and installed the same way; the file is deleted once the browser is up, and cookies are never kept as a JSON file after that.
- **Access key** — `data/accessKey.txt`, auto-generated, protects every endpoint the server exposes.
- **No external servers, no telemetry.** Everything runs on your machine or your server; all traffic goes directly between you and Omnivox. The codebase is open — audit it.

### What the access key can do

Treat `accessKey.txt` like your Omnivox password. Anyone holding it gets your full session: reading grades and messages, sending MIO, downloading documents. If it ever leaks, delete it: a new key is generated on restart.

Keep the server on localhost or your LAN unless you actually need it public, and put TLS in front if you do. The full checklist is in [Security Precautions](https://github.com/Beat-YT/omnivox-mcp/wiki/Setup#security-precautions).

### A note for Skytech

This is a personal-use client for a student's own account — functionally a browser with an API, authenticating through your own login flow, MFA included, one account per instance. It doesn't harvest credentials, doesn't circumvent any protection, and can't see anything the logged-in student can't already see in the portal themselves. If you're from Skytech or a college and have concerns, please [open an issue](https://github.com/Beat-YT/omnivox-mcp/issues) — happy to talk.

## Disclaimer

This project is unofficial and not affiliated with, endorsed by, or associated with Skytech Communications, Omnivox, or any Quebec college. It is provided as-is for personal and educational use only. Use it at your own risk — the authors are not responsible for any consequences resulting from its use, including but not limited to account restrictions, data loss, or violations of your institution's terms of service.

## License

ISC
