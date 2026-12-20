let httpMode = false;
let logMode = false;

export function setHttpMode(enabled: boolean) {
    httpMode = enabled;
}

export function isHttpMode() {
    return httpMode;
}

export function isLinksEnabled() {
    return httpMode && !!process.env.MCP_SERVER_URL;
}

export function getServerUrl() {
    return process.env.MCP_SERVER_URL || `http://localhost:${process.env.PORT || 3000}`;
}

export function setLogMode(enabled: boolean) {
    logMode = enabled;
}

export function isLogMode() {
    return logMode;
}
