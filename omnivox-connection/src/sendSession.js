// Sends the captured session to a running omnivox-mcp server (POST /session), which switches to it
// without a restart. No Electron in here, so it runs and can be tested under plain Node.

// The launch includes loading the Omnivox home page, which the server waits up to 60 s for
const SEND_TIMEOUT_MS = 120000;

/**
 * Reads what the user typed: the server's base URL, or the MCP URL their client already uses
 * (http://host:3000/mcp?key=...), which carries the access key with it.
 */
function parseServer(serverInput, keyInput) {
    let url;
    try {
        url = new URL(String(serverInput || '').trim());
    } catch {
        return { error: 'Enter the server URL, like http://localhost:3000' };
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return { error: 'The server URL must start with http:// or https://' };
    }

    const accessKey = String(keyInput || '').trim() || url.searchParams.get('key') || '';
    if (!accessKey) {
        return { error: 'Enter the access key, from accessKey.txt in the server\'s data folder' };
    }

    // Keeps a path prefix for servers behind a reverse proxy, drops the /mcp endpoint
    const base = url.pathname.replace(/\/mcp\/?$/, '').replace(/\/+$/, '');
    return { endpoint: `${url.origin}${base}/session`, accessKey };
}

/** Resolves to { ok: true } or { ok: false, error } with a message to show as is. Never rejects. */
async function sendSession(sessionData, serverInput, keyInput) {
    const target = parseServer(serverInput, keyInput);
    if (target.error) return { ok: false, error: target.error };

    let res;
    try {
        res = await fetch(target.endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${target.accessKey}`,
            },
            body: JSON.stringify(sessionData),
            signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        });
    } catch (err) {
        const reason = err.name === 'TimeoutError' ? 'no answer after 2 minutes' : (err.cause?.message || err.message);
        return { ok: false, error: `Could not reach the server: ${reason}` };
    }

    if (res.ok) return { ok: true };

    if (res.status === 401 || res.status === 403) {
        return { ok: false, error: 'The server refused the access key' };
    }

    if (res.status === 404) {
        return { ok: false, error: 'This server cannot receive sessions yet. Update it, or download session.json and place it in its data folder' };
    }

    const body = await res.json().catch(() => null);
    return { ok: false, error: body?.error || `The server answered ${res.status}` };
}

module.exports = { parseServer, sendSession };
