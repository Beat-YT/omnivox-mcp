# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Omnivox-MCP is an MCP (Model Context Protocol) server that exposes a Quebec college student portal (Omnivox/Lea) through both MCP tools and REST API endpoints. It scrapes and transforms data from Omnivox's mobile API into structured, validated responses. See `SKILL.md` for tool descriptions and usage documentation.

## Commands

- **Start server (HTTP):** `npm start` — default mode, Express server on port 3000 (or `PORT` env var) with REST API and MCP-over-HTTP
- **Start server (stdio):** `npm run start:stdio` — communicates over stdin/stdout for MCP clients like Claude Desktop *(deprecated, not recommended)*
- **No test suite or build step configured.** The project runs TypeScript directly via `tsx`.

## Transport Modes

The server supports two transport modes, selected at startup:

- **HTTP (default):** `npm start` — starts an Express server with the Streamable HTTP MCP transport at `/mcp?key=...`, REST tool gateway, and access key authentication.
- **stdio (deprecated, not recommended):** `npm run start:stdio` — the MCP client launches the server as a subprocess and communicates over stdin/stdout. No Express server, no access key, no REST API. All logs go to stderr to keep stdout clean for the MCP protocol.

stdio mode is legacy. Do not write any code that covers for it, such as a tool description that changes with the transport mode.

## Architecture

### Startup Flow (`src/index.js`)

Both modes share the same entry point. The `--http` flag selects the transport:

**Always runs:**
1. MCP tools (auto-discovered from `src/mcp/tools/`)
2. Puppeteer browser instance

**stdio mode (default — no `--http` flag) (deprecated, not recommended):**
3. Connects `mcpServer` to a `StdioServerTransport`

**HTTP mode (`--http` flag):**
3. Calls `StartExpressServer()` from `src/express/server.ts`, which:
   - Initializes the access key (generates/loads API auth key)
   - Sets up Express app with MCP-over-HTTP router at `/mcp`
   - Applies access key validation middleware
   - Auto-discovers route files from `src/express/routes/`
   - Listens on `PORT` (default 3000)

### Layer Architecture

```
MCP Tools (src/mcp/tools/)     Express Routes (src/express/routes/) [HTTP mode only]
        \                              /
         \                            /
    Transformers (src/mcp/transformers/) + Schemas (src/mcp/schemas/)
                    |
          API Requests (src/omnivox-api/requests/)
                    |
              Puppeteer Browser
          (src/omnivox-api/puppet/)
```

- **API Requests** (`src/omnivox-api/requests/`): Raw calls to Omnivox mobile API endpoints through the shared `omnivox` client (`src/omnivox-api/puppet/index.ts`). POST/JSON requests use `omnivox.postJson()` which runs `Skytech.Commun.Utils.HttpRequestWorker.PostJSON` inside `page.evaluate()` and throws `OmnivoxMoblError` when the response envelope signals a block, maintenance window or unavailable module (see `docs/README.md`). File uploads use `omnivox.postFile()`, which sends a file from disk as multipart form data through the app's `PostFormData`: Chrome reads the file itself through a file input, so the bytes never pass through Node. File downloads use `omnivox.download()`, which does not go through the page at all: the file endpoints need the session cookies but not the challenge, so `src/omnivox-api/puppet/download.ts` requests the file from Node with undici, using the browser's cookies and user agent and Chrome's navigation headers, and returns the body as a stream. Consumers pipe it (to the HTTP response or to disk) and never buffer it, so file size does not matter.
- **Transformers** (`src/mcp/transformers/`): Convert raw API responses into validated Zod schemas. Each transformer maps to a specific schema.
- **Schemas** (`src/mcp/schemas/`): Zod schemas defining the structured output shapes.
- **MCP Server** (`src/mcp/server.ts`): Creates and exports the `mcpServer` instance.
- **MCP Tools** (`src/mcp/tools/`): Register tools on the `mcpServer` instance (imported from `src/mcp/server.ts`). Auto-discovered at startup by scanning the directory.
- **Express Server** (`src/express/server.ts`): Creates the Express app, MCP-over-HTTP transport, access key middleware, and route auto-discovery. Exports `StartExpressServer()`. Only used in HTTP mode.
- **Routes** (`src/express/routes/`): Express routers auto-discovered at startup. Only used in HTTP mode.

### Omnivox Proxy (HTTP mode only)

The `/Mobl/*` route (`src/express/routes/proxy.ts`) is a pass-through proxy to Omnivox's mobile API. Any HTTP method and content type is accepted. It uses `omnivox.request()` from the Puppeteer module to execute the request inside the logged-in browser page, forwarding it with Omnivox's session cookies and returning the raw response (status, content type, body). The envelope is not inspected on this path; clients see exactly what Omnivox returned. The one exception is a logged-out session: the request is not sent and the route answers `409` with the `OmnivoxSessionExpiredError` message in `error`. This lets external clients hit Omnivox endpoints directly through the server's authenticated session without going through an MCP tool.

With the header `X-Mcp-Direct-Request: true` (or `1`), the route uses `omnivox.requestWithoutChallenge()` instead: the request is sent from Node with the session cookies and without the challenge, and the response is streamed byte for byte. Use it for files and images, since `omnivox.request()` reads the body as text. Do not use it for the JSON endpoints: they need the challenge, and without it can answer `200` with no data.

### REST Tool Gateway and OpenAPI (HTTP mode only)

Not every agent harness speaks MCP. Several of them (OpenAI-style "actions", LangChain/LlamaIndex OpenAPI toolkits, Dify, Open WebUI, and similar) load tools from an OpenAPI document instead: each operation in the spec becomes a tool the model can call, and each call is a stateless HTTP request with a JSON body. The REST gateway exists so this server works as a tool provider for those harnesses, with the same tool set as MCP. It is a first-class integration surface, not a debugging aid.

- **`GET /openapi.json`** (`src/express/routes/openapi.ts`) — generates an OpenAPI 3.1 document from the registered MCP tools. Every enabled tool becomes `POST /tools/{tool-name}` with its Zod input schema converted to JSON Schema, its description as the operation description, and `x-readOnly` when the tool declares `readOnlyHint`. Harnesses point at this URL and pick up new tools automatically.
- **`GET /tools`** — same tool list as JSON, for harnesses that take a flat tool list rather than a spec.
- **`POST /tools/{tool-name}`** — calls a tool by name. Parameters go in the JSON body; the response is the tool's `structuredContent` as JSON when it sets one, otherwise its text output as `text/markdown`. The OpenAPI document declares JSON with the tool's `outputSchema` when it has one and `text/markdown` otherwise, so a tool that sets `structuredContent` must declare an `outputSchema`.

- **`POST /mio/attachments?filename=<name>`** (`src/express/routes/mio.ts`): uploads the raw request body to MIO as a file and answers `{ attachment_id, name, size }`. It is the HTTP counterpart of `upload-mio-attachment`, for clients that cannot put a file in the uploads folder: the `attachment_id` goes in the `attachment_ids` of `send-mio-message` or `reply-mio-message`. It is not a tool and is not in the OpenAPI document. `409` means MIO refused the file or Omnivox refused the request, with the reason in `error`.

Status codes carry meaning for the harness: `400` is invalid input with Zod issues, `409` means Omnivox refused to return data (an `OmnivoxMoblError`: mandatory document or survey block, maintenance window, unavailable module; or an `OmnivoxSessionExpiredError`: the session is logged out) and the body's `error` is the message to relay to the user, `500` is a server-side failure. The `409` is declared in the spec so harnesses can present it as a tool result rather than a crash.

All endpoints require the access key, sent as `Authorization: Bearer <key>` (what the OpenAPI document declares and what harnesses send), as an `x-mcp-auth` header, or as a `key` query parameter. The gateway is implemented in `src/express/routes/tools.ts`, which reads from the `mcpServer` instance's internal tool registry and calls tool handlers directly, bypassing the MCP protocol entirely. Tool descriptions and input schemas are therefore shared by both transports: a change to a tool definition shows up in MCP and in the OpenAPI document alike.

### Documentation (`docs/`)

`docs/` documents the Omnivox mobile app and its `/Mobl/` API: endpoints, payload shapes, the response envelope, the service manifest, the native bridge and the web handoff. It does not describe this server, its tools or its transports; that belongs in `CLAUDE.md` and `SKILL.md`.

Write docs in a technical, neutral and objective register. State what the app and the API do as observed, name the source when behavior was confirmed from the app's JS, mark unconfirmed semantics as such, and leave out opinions, recommendations and references to this server's implementation.

### Path Aliases (tsconfig.json)

- `@api/*` → `src/omnivox-api/requests/*`
- `@schemas/*` → `src/mcp/schemas/*`
- `@transformers/*` → `src/mcp/transformers/*`
- `@typings/*` → `src/omnivox-api/typings/*`
- `@common/*` → `src/common/*`

### Authentication

- **Access Key** (HTTP mode only): All REST routes (except token-validated download routes) and the MCP endpoint require the access key. `src/security/accessKey.js` accepts it as an `x-mcp-auth` header, as `Authorization: Bearer <key>` (the scheme the OpenAPI document declares), or as a `key` query parameter (what MCP clients use at `/mcp?key=...`). Auto-generated 32-byte hex key stored in `<data dir>/accessKey.txt`. Not used in stdio mode — the MCP client manages access.
- **Challenge-Response**: Handled automatically by Puppeteer — Omnivox's own JS (`Skytech.Commun.Utils.HttpRequestWorker.PostJSON`) manages the `x-ke` challenge internally.
- **Session Expiry**: When Omnivox logs the session out it sends `WebUI.SetDefaultPage("")`, which is written to `config.json` as is. `OmnivoxClient` checks the session in one place, `withSession()`, used by `postJson()` and `request()`: it throws `OmnivoxSessionExpiredError` when `DefaultPage` is empty or when the page lacks the mobile runtime (what the login page looks like). Tools and routes do not check anything themselves; the error surfaces as an `isError` tool result over MCP and as a `409` on the REST gateway and the `/Mobl/*` proxy. An empty `DefaultPage` is not fatal at startup: the browser launches and stays on a blank page until the student logs in again.
- **Web Tokens** (HTTP mode only): Time-limited tokens (15 min) for document/assignment file downloads without requiring the access key. Used by `get-document-link` and `get-assignment-file-link` tools. Also used by `get-assignment-submit-link`, whose `/link/assignment-submit` route (`src/express/routes/link.ts`) mints a fresh Omnivox `TokenRedirection` at click time and `302`s to the pre-authenticated Léa hand-in page. Token-exempt paths are listed in `src/security/accessKey.js`.
- **Persistent Browser Profile**: Chrome profile at `<data dir>/browser/` persists across restarts. It is wiped and seeded with the cookies of a new `session.json` when one is installed.

### Puppeteer Module (`src/omnivox-api/puppet/`)

Runs a Puppeteer browser logged into Omnivox. API requests go through this browser — there is no separate HTTP client for them. File downloads are the one exception: `download()` reads the cookies out of the browser and fetches the file from Node.

- **`index.ts`**: Exports the shared `omnivox` instance of `OmnivoxClient`, built from the `BROWSER_SLEEP` and `BROWSER_REFRESH_INTERVAL` env vars, plus the `OmnivoxClient` and `BrowserManager` classes and the module types.
- **`OmnivoxClient.ts`**: Entry point for everything that talks to Omnivox. Owns a `BrowserManager` and keeps it ready: lazy launch on first use, retry after a failed launch, idle sleep, periodic session refresh, and one relaunch when Chrome drops the page frame. Methods: `start()`, `stop()`, `health()`, `page()`, `postJson<T>(url, payload)`, `postFile<T>(url, field, filePath, fileName, fields?)`, `request(url, init)`, `download(url)`, `openFrame(url)`.
- **`BrowserManager.ts`**: Chrome lifecycle only. `launch()` cleans up a previous Chrome from the PID file and lock files, wipes the profile when a `session.json` is pending, launches Puppeteer with the persistent profile, sets the session cookies and loads the Omnivox home page; `navigateHome()` reloads it, at launch and on each session refresh, after deleting the `SessionSky_CheckUserAgent<guid>` cookies; `destroy()` closes or kills the process and removes the PID file. Omnivox sets one of those cookies per web session and never removes the old ones. Chrome restores them with the profile, so without the cleanup they pile up until the request headers are too large and the server resets every request. They are HttpOnly, which is why the app's own cleanup (`CheckCookieUserAgent`, on `document.cookie`) does not see them.
- **`OmnivoxMoblError.ts`** (`src/omnivox-api/`): Thrown by `postJson()` when `isError(payload)` matches the envelope (`NaviguerPage` set, `IsPeriodeArret`, `IsAvailable: false`). The message is written for the model to relay; the raw envelope stays on `.payload`.
- **`OmnivoxSessionExpiredError.ts`** (`src/omnivox-api/`): Thrown by `postJson()` and `request()` before any request when the session is logged out (empty `DefaultPage`, or no mobile runtime on the page). The message tells the model what the student has to do.
- **`download.ts`**: `fetchDownload()` is the Node-side file fetch, built on undici's `request()` with its decompress interceptor. Not the global `fetch()`: the Fetch spec makes it overwrite `Sec-Fetch-Mode` with `cors`. It sends the headers Chrome sends for a document navigation, in Chrome's order, with the current OVX user agent (read through `BrowserManager.userAgent` at call time, never cached), builds the `Cookie` header from the browser's cookie jar for each hop, follows redirects itself, fails with a readable message when Omnivox redirects to a web page (expired session), and returns a `DownloadResult` whose `body` is a Node stream, with the file name parsed from `Content-Disposition`. The download routes pipe the body to the response; the tools' local-save path pipes it to disk through `saveDownload()` in `src/common/downloads.ts`.
- **`interceptors.ts`**: Blocks noisy requests (SaveLogJS, Omnigarder, analytics).
- **`ovxInjection.js`**: Injects `OvxNatif` bridge so Omnivox's JS thinks it's running inside the native app.
- **User agent**: `omnivoxConfig.userAgent` builds the OVX string from the device, `shared/omnivoxApp.json` (AppVer), `IdAppareil` and `Code`. It is not static: Omnivox rotates the auth code through the `Storage.SetCodeUserAgent` bridge command, which `ovxInjection.js` saves with `omnivoxConfig.update()` and applies to the page with `setUserAgent()`. Anything that needs the user agent outside the page reads `BrowserManager.userAgent` instead of keeping a copy.

### Electron Auth App (`omnivox-connection/`)

Separate Electron app that authenticates with Omnivox and offers `session.json` (configuration, device, cookies) for download via a save dialog. Nothing is written to the data folder automatically; the user places the file there. Not part of the main server runtime. It shares `shared/omnivoxApp.json` and `shared/staticCommands.json` with the server.

### Runtime Data (`data/` at the project root — override with `OMNIVOX_DATA_DIR` env var)

- `browser/` - Persistent Chrome profile (session cookies live here after first import)
- `session.json` - Exported by the Electron auth app, one time only. On startup `src/omnivox-api/config.ts` writes its `configuration` and `device` to `config.json` and keeps its `cookies` in memory; `BrowserManager.launch()` wipes `browser/`, sets the cookies in the new profile, and deletes `session.json` once the launch succeeds. Cookies are never stored as JSON.
  - Last resort for hosts without a volume: `OMNIVOX_SESSION` (raw or base64 JSON, same content as `session.json`). It is not a `session.json`: it is only read when there is no `session.json` and `browser/` does not exist, and it then provides `config.json` and the cookies of the new profile. The volume stays the recommended setup.
- `config.json` - Omnivox config (`DefaultPage`, `Code`, `IdAppareil`, `Device`) and the `DeltaTracking` setting (see Delta Tracker). Loaded once into the `omnivoxConfig` instance (`OmnivoxConfig` class in `src/omnivox-api/config.ts`). The server rewrites the file from that instance each time Omnivox changes `Code` or `DefaultPage`, so a setting is edited by hand with the server stopped. `Device` is handled by `DeviceConfig` (`src/omnivox-api/DeviceConfig.ts`), which falls back to `shared/defaultDevice.json` when it is missing or incomplete. `DefaultPage` and `Code` become empty when Omnivox logs the session out; the server still starts, and tools fail with `OmnivoxSessionExpiredError` until a new session is installed.
- `accessKey.txt` - API access key (HTTP mode only)
- `uploads/` - Drop folder for MIO attachments, created at startup. `upload-mio-attachment` only reads files placed here.
- `deltaSnapshots.json` - Persisted delta tracker snapshots for "what changed since last call". Only read and written when delta tracking is on.

### MIO Attachments (`src/common/mioAttachments.ts`)

Attaching a file takes two steps. `upload-mio-attachment` takes the name of a file in `<data dir>/uploads/`, uploads it to MIO (`UploadAttachements`, one request per file) and returns its `attachment_id`. `send-mio-message` and `reply-mio-message` then take `attachment_ids`: `sendWithAttachments()` looks them up and runs the send. An ID that is not an uploaded file stops the send and comes back as an `isError` result. A file that cannot be uploaded (not in the folder, no extension, refused by Omnivox through `Etat`) is an `isError` result of the upload tool.

No tool takes a path: a path parameter would let an injected instruction mail out any file the server process can read. A file reaches the server through the drop folder or through `POST /mio/attachments`. Uploaded files are kept in memory by ID until a message uses them, so an `attachment_id` works for one message and does not survive a restart.

### Delta Tracker (`src/common/deltaTracker.ts`) (deprecated)

Delta tracking is deprecated and will be removed. Do not use it in a new tool. It is off by default and runs only when `config.json` has `"DeltaTracking": true`:

- A new instance has no `config.json` yet. The one created from its `session.json` gets `"DeltaTracking": false`.
- A `config.json` without the setting was written before delta tracking became optional. That instance keeps delta tracking on, and the setting appears in the file as `true` the next time the server saves it.
- When a new `session.json` replaces `config.json`, the setting is carried over.

With delta tracking on, the server logs a deprecation warning at startup and behaves as it always did: an in-memory + persisted snapshot store lets tools show what changed between calls. On subsequent calls, each item in the response gets an inline delta annotation like `[+3 total documents, +1 unread]`. First call has no delta. No changes shows `[No changes since last call]` in the header. Snapshots persist to `deltaSnapshots.json` across restarts.

With delta tracking off, `computeDelta()` stores nothing and returns `null`, and `changesBullet()` returns no line, so the tools print neither the header nor the `- Changes:` bullet. `get-overview` leaves out its per-course updates and its MIO line, which are built from deltas alone, and keeps Omnivox's own notification counts.

Tools with delta tracking:
- `get-courses-summary` — 8 metrics per course (total/unread documents, announcements, assignments, evals/grades)
- `get-grades-summary` — `new_evaluations_count`, `accumulated_weight` per course
- `get-assignments-summary` — `total_assignments`, `new_assignments_count`, `new_correction_count` per course
- `get-absences` — `total_hours_absent` per course
- `get-mio-folders` — `unread_msg_count`, `total_msg_count` per folder
- `get-overview` — `count` per service

### `readOnlyHint` Convention

`readOnlyHint` is a sensitivity flag in this repo. The MCP definition ("the tool does not modify its environment") is deliberately left aside: taken literally, no tool here is read-only, since Omnivox can log every request.

- A tool has `readOnlyHint: true` by default.
- A tool gets `readOnlyHint: false` when what it does actually matters: other people see it to a real degree (sending a message), or it gives access to the account (a link that is already logged in).
- A trace is no reason to drop the hint: a read marker, a read receipt, a consultation date, a log entry or a file written on the server all leave it in place.
- A tool that gives access to the whole account also gets `destructiveHint: true`, since any action can follow from it.

Clients use the hint to decide which calls run without asking the student, and the OpenAPI document passes it on as `x-readOnly`, so a harness can offer the hinted tools alone. For a new tool, ask whether the student would want to be asked before it runs.

### Tool Output Conventions (recommended)

Tool text output is markdown. The shape below is what most tools follow and is the preferred starting point for new or reworked tools. Deviate when the data reads better another way; the goal is output that an LLM can scan, not strict uniformity.

- **Title**: open with one `# ` heading naming the subject, usually with a count or term in it (`# Documents: <course> (<id>)`, `# Teachers (12)`). A short plain meta line can follow (`3 document(s), 1 unread`), then a blank line.
- **Items**: each list item is a `## ` heading with its title, followed by `- Label: value` bullets for its fields. Prefer bullets over space-indented lines, and `yes`/`no` over `true`/`false`.
- **Groups**: when items are grouped (calendar days, schedule days), the group is `## ` and the entries under it are `### ` or plain bullets. Sub-sections of a single item (submissions, attachments, message body) work well as `## ` with a count in parentheses.
- **Flags**: append status to the heading instead of using legends or marker characters: ` *new*` for unread, bracket tags like `[DUE IN 3d]`, `[PAST DUE]`, `[CORRECTED]`, `[EXPIRED]`, `[URGENT]`, or `(past)`. Never a tag that reads as "done" when the data can't back it: assignments show the deadline and the deposit contents, not a submitted state, because Lea's `EstRemis` flips on any upload.
- **Nested details**: when a bullet needs its own sub-points, use a two-space indented sub-bullet.
- **Body text**: long free-form content (a message body, an announcement text, a description) goes in a plain paragraph under its own heading, separate from the bullet list (`## Message` in `read-mio-message`). Bullets are for short fields, not prose.
- **Dates**: print dates and times in the server's local time, in a readable form (`Mon, Oct 6 14:30`, as `get-calendar` does with `toLocaleDateString('en-CA', ...)`). Never ISO strings, never UTC, no `Z` or offset suffix. The server runs for a single account, so one timezone for everything is fine, and a local time is something the model can use directly instead of having to reason about timezones. The ISO values from `toIso()` are for schema fields, not for text output.
- **Delta tracker** (deprecated, existing tools only): the summary header goes right under the `# ` title, and each item gets its `- Changes: ...` bullet from `changesBullet()`, which returns nothing when delta tracking is off.
- **Empty results**: keep the `# ` title and add one sentence (`No events in this range.`).
- **Multi-block output**: `get-overview` returns one text block per section, each starting with `## `, plus a final block with `annotations.audience: ['assistant']` for guidance meant only for the model.
- **Errors**: return `isError: true` with a plain text message.

Avoid `structuredContent` and `outputSchema`. Tool output is written for an LLM to read, not for programs that need a structured shape. Clients that want raw structured data should go through the `/Mobl/*` proxy instead.

The Zod schemas in `src/mcp/schemas/` and the transformers in `src/mcp/transformers/` are a legacy of the structured-content era. Do not add new ones. A new tool types the raw response in `src/omnivox-api/typings/`, calls its request function in `src/omnivox-api/requests/`, and builds the markdown text directly from the raw fields in the tool file, using the helpers in `src/common/transformHelpers.ts` for dates and HTML previews. MCP clients discover tools from the registry, so a new tool does not need to be added to the `get-overview` drill-down list.

### Logging

- **HTTP request logs**: Always on in HTTP mode (console + `server.log` file). Gated by `isHttpMode()`.
- **OVX command logs** (`[OVX COMMAND]` in `ovxInjection.js`): Only logged when `--log` flag is passed.
- All other server logs use `console.warn` (stderr), not `console.log` (stdout). This keeps stdout clean for the MCP stdio protocol.

### Key Patterns

- **ES Modules**: Project uses `"type": "module"` - all imports use ESM syntax.
- **Mixed JS/TS**: Entry point (`index.js`) and security files are JavaScript; MCP layer (tools, schemas, transformers), Express layer (server, routes), and API requests are TypeScript.
- **API requests via Puppeteer**: POST/JSON uses `omnivox.postJson()`, file uploads use `omnivox.postFile()`, page rendering uses `omnivox.openFrame()`. No axios or separate HTTP client. File downloads use `omnivox.download()`, which runs in Node through undici with the browser's cookies and streams the body.
- **Plugin Discovery**: Both MCP tools and routes are auto-loaded by scanning their directories - no manual registration needed.
- **Term ID Caching**: `src/common/omnivoxHelper.ts` caches the current term ID for 5 days to avoid redundant API calls. Most tools accept an optional `term_id` parameter, falling back to cached current term.
- **No named functions in `page.evaluate()`**: tsx/esbuild injects `__name()` wrappers on `function` declarations. Always use arrow functions inside `evaluate()`.
- **Logs on stderr**: All Node.js `console.log` calls have been replaced with `console.warn` so stdout is reserved for MCP protocol messages.

## Who Runs This

Students at several Quebec colleges run this server against their own Omnivox accounts, on personal computers (Windows, macOS, Linux) and in Docker. Every change ships to them on their next update, and the tools act on their real accounts: messages reach real teachers.

- Check a change against every way the server runs: any OS, a container (its paths are not the host's, ports may be mapped, the data folder is a volume), with and without `MCP_SERVER_URL`. Nothing may be assumed from the development machine.
- Tool descriptions, parameter texts and error messages are read by other people's agents. Write them for a reader who has none of the context of the session that wrote them.
