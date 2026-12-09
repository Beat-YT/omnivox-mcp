import type { Browser, CDPSession, Page, Protocol, WebWorker } from 'puppeteer';
import * as fs from 'fs';
import * as path from 'path';
import type { OmnivoxConfig } from '../config';
import type { DeviceData } from '../DeviceConfig';

/*
 * Makes headless Chrome read as the WebView of the Android tablet in the device profile.
 *
 * Done the native way wherever Chrome allows it: launch switches, a profile preference and
 * DevTools overrides. The values then come from Chrome itself, in the page, in every kind of
 * worker and in request headers alike, and no JS getter is left behind for a page to inspect.
 * Two exceptions, where no switch or override reaches: the desktop-only APIs deleted from the
 * page, which leaves the same shape as a build that never had them, and a few properties of
 * worker navigators (see WORKER_NAVIGATOR_PATCH).
 *
 * Left as is, because Chrome has no switch for them: the WebGL renderer (SwiftShader under
 * --disable-gpu), installed fonts and therefore canvas text, AudioContext.sampleRate,
 * navigator.deviceMemory and window.chrome.
 */

/** Language and time zone of the tablet */
const LOCALE = 'en-CA';
const TIME_ZONE = 'America/Toronto';

/**
 * Environment for the Chrome process. TZ sets the time zone of every context natively,
 * service workers included, which the page's DevTools override does not reach.
 */
export const EMULATION_ENV = { TZ: TIME_ZONE };

/** navigator.languages: the locale followed by its base language, as Chrome expands it */
const LANGUAGES = [...new Set([LOCALE, LOCALE.split('-')[0]])];

/** The Accept-Language header Chrome builds from LANGUAGES, for requests made outside the browser */
export const ACCEPT_LANGUAGE = LANGUAGES
    .map((lang, i) => i === 0 ? lang : `${lang};q=${(1 - i / 10).toFixed(1)}`)
    .join(',');

/** Blink features that only exist on desktop, removed at the source */
const DISABLED_BLINK_FEATURES = [
    'AutomationControlled',        // navigator.webdriver false, as in any browser nobody drives
    'FileSystemAccessLocal',       // showOpenFilePicker, showSaveFilePicker, showDirectoryPicker
    'FontAccess',                  // queryLocalFonts
    'EyeDropperAPI',               // EyeDropper
    'DocumentPictureInPictureAPI', // documentPictureInPicture
    'Serial',                      // navigator.serial
    'WebHID',                      // navigator.hid
];

/** Android-only Blink features */
const ENABLED_BLINK_FEATURES = [
    'NetInfoDownlinkMax', // navigator.connection.type and downlinkMax
];

/** Desktop-only APIs no Blink switch turns off: deleted before any page script runs */
const DESKTOP_WINDOW_KEYS = [
    'getScreenDetails', 'ScreenDetails', 'ScreenDetailed',
    'Keyboard', 'KeyboardLayoutMap',
    'WindowControlsOverlay', 'WindowControlsOverlayGeometryChangeEvent',
    'launchQueue', 'LaunchQueue', 'LaunchParams',
];
const DESKTOP_NAVIGATOR_KEYS = ['keyboard', 'windowControlsOverlay'];

/**
 * Replaces getters of WorkerNavigator.prototype, as a function of { property: value }. Workers
 * have no DevTools override for some navigator properties: in a worker Chrome builds
 * navigator.platform into the binary, and a service or shared worker gets navigator.userAgent
 * when it starts, before any session can override it. Each getter keeps the native shape:
 * same descriptor, name "get <property>", no prototype, a native toString, and a wrong
 * receiver still throws Illegal invocation with no extra stack frame. A string, not a
 * function, so esbuild cannot add __name() wrappers to it.
 */
const WORKER_NAVIGATOR_PATCH = `(overrides) => {
    const proto = WorkerNavigator.prototype;
    const sources = new Map();

    for (const [key, value] of Object.entries(overrides)) {
        const native = Object.getOwnPropertyDescriptor(proto, key);
        if (!native) continue;

        const getter = Object.getOwnPropertyDescriptor({
            get [key]() {
                try {
                    native.get.call(this);
                } catch (error) {
                    Error.captureStackTrace(error, getter);
                    throw error;
                }
                return value;
            },
        }, key).get;

        sources.set(getter, 'function get ' + key + '() { [native code] }');
        Object.defineProperty(proto, key, { ...native, get: getter });
    }

    const nativeToString = Function.prototype.toString;
    const toString = {
        toString() {
            if (sources.has(this)) return sources.get(this);
            if (this === toString) return 'function toString() { [native code] }';
            try {
                return nativeToString.call(this);
            } catch (error) {
                Error.captureStackTrace(error, toString);
                throw error;
            }
        },
    }.toString;
    Object.defineProperty(Function.prototype, 'toString', { ...Object.getOwnPropertyDescriptor(Function.prototype, 'toString'), value: toString });
}`;

/**
 * Runs WORKER_NAVIGATOR_PATCH in a worker that is waiting for the debugger, before its first
 * line. Call before the worker is resumed. A plain Runtime.evaluate is not enough: on a
 * service worker started from an existing registration it succeeds, but in a context the
 * script does not run in. Pausing on the first statement and evaluating there works for every
 * kind of worker, and the debugger is turned off again right after.
 */
function patchWorkerNavigator(client: CDPSession, overrides: Record<string, string>): void {
    const expression = `(${WORKER_NAVIGATOR_PATCH})(${JSON.stringify(overrides)})`;
    // A short-lived worker can be gone before any of this arrives
    const ignore = () => { };

    client.once('Debugger.paused', () => {
        client.send('Runtime.evaluate', { expression })
            .then(({ exceptionDetails }) => {
                if (exceptionDetails) console.warn('[Emulation] Worker navigator patch failed:', exceptionDetails.exception?.description ?? exceptionDetails.text);
            })
            .catch(ignore);
        client.send('Debugger.resume').catch(ignore);
        client.send('Debugger.disable').catch(ignore);
    });
    client.send('Debugger.enable').catch(ignore);
    client.send('Debugger.pause').catch(ignore);
}

/**
 * Chrome keeps only the last copy of a switch, so a --disable-blink-features or
 * --enable-blink-features in BROWSER_LAUNCH_ARGS replaces these lists.
 */
export const EMULATION_LAUNCH_ARGS = [
    `--disable-blink-features=${DISABLED_BLINK_FEATURES.join(',')}`,
    `--enable-blink-features=${ENABLED_BLINK_FEATURES.join(',')}`,
    // navigator.languages and Accept-Language. --lang does nothing in headless.
    `--accept-lang=${LANGUAGES.join(',')}`,
    // enumerateDevices() lists a microphone, a camera and an output, unlabelled until a permission nobody grants
    '--use-fake-device-for-media-stream',
];

/** Chromium on Android hard-codes 5, whatever the panel supports */
const MAX_TOUCH_POINTS = 5;

/** Every tablet in the device list has an 8-core SoC */
const CPU_CORES = 8;

/** Android 14 status bar and 3-button navigation bar, in dp: the WebView gets the screen minus these */
const STATUS_BAR_HEIGHT = 24;
const NAVIGATION_BAR_HEIGHT = 48;

/**
 * navigator.connection of a tablet on good Wi-Fi: rtt 50, downlink 10 (Chrome caps it at 10),
 * downlinkMax 600 (802.11n in the Network Information spec). Only what the page reads changes,
 * no request is throttled. Throughputs are bytes per second, Chrome divides by 131072 for Mbps.
 */
const NETWORK_STATE: Protocol.Network.OverrideNetworkStateRequest = {
    offline: false,
    connectionType: 'wifi',
    latency: 50,
    downloadThroughput: 600 * 131072,
    uploadThroughput: 600 * 131072,
};

interface Hardware {
    /** The whole display in CSS pixels, landscape: what screen.width and screen.height report */
    screen: { width: number; height: number };
    /** Android density / 160 */
    deviceScaleFactor: number;
}

/**
 * Display of each model in the auth app's device list, by userAgentMetadata.model. Width and
 * height times the scale factor give the physical panel. The profiles have the S8 and S9 at
 * scale 2, but 1205x753 is their 2560x1600 panel at 2.125, and the Pixel Tablet at 1280x712,
 * which is not its screen.
 */
const HARDWARE: Record<string, Hardware> = {
    'SM-X700': { screen: { width: 1205, height: 753 }, deviceScaleFactor: 2.125 },       // Galaxy Tab S8, 2560x1600
    'SM-X710': { screen: { width: 1205, height: 753 }, deviceScaleFactor: 2.125 },       // Galaxy Tab S9, 2560x1600
    'SM-X846B': { screen: { width: 1400, height: 876 }, deviceScaleFactor: 2 },          // 2800x1752
    'SM-X135F': { screen: { width: 1007, height: 601 }, deviceScaleFactor: 1.33125 },    // Galaxy Tab A11, 1340x800
    'Pixel Tablet': { screen: { width: 1280, height: 800 }, deviceScaleFactor: 2 },      // 2560x1600
};

type Device = DeviceData['device'];

/** A model missing from HARDWARE keeps the profile's viewport as its screen */
function hardwareOf(device: Device): Hardware {
    const known = HARDWARE[device.userAgentMetadata.model];
    if (known) return known;

    const { width, height, deviceScaleFactor } = device.viewport;
    return {
        screen: { width: Math.max(width, height), height: Math.min(width, height) },
        deviceScaleFactor,
    };
}

/**
 * Turns off the built-in PDF viewer, which is what empties navigator.plugins and mimeTypes
 * and sets pdfViewerEnabled to false, as on Android. Run before every launch: installing a
 * session wipes the profile.
 */
export function prepareProfile(userDataDir: string): void {
    const file = path.join(userDataDir, 'Default', 'Preferences');

    // Chrome resets an unreadable file to defaults anyway
    let prefs: Record<string, any> = {};
    try {
        prefs = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch { }

    prefs.plugins = { ...prefs.plugins, always_open_pdf_externally: true };

    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(prefs));
}

/** Applies the device to a new page, before its first navigation. Launch Chrome with EMULATION_LAUNCH_ARGS. */
export async function applyEmulation(page: Page, config: OmnivoxConfig): Promise<void> {
    const device = config.Device.data.device;
    const { screen, deviceScaleFactor } = hardwareOf(device);
    const landscape = device.viewport.isLandscape;
    const client = primaryClient(page);

    const screenWidth = landscape ? screen.width : screen.height;
    const screenHeight = landscape ? screen.height : screen.width;

    await client.send('Emulation.setDeviceMetricsOverride', {
        width: screenWidth,
        height: screenHeight - STATUS_BAR_HEIGHT - NAVIGATION_BAR_HEIGHT,
        deviceScaleFactor,
        mobile: true,
        screenWidth,
        screenHeight,
        screenOrientation: landscape
            ? { type: 'landscapePrimary', angle: 90 }
            : { type: 'portraitPrimary', angle: 0 },
    });
    await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: MAX_TOUCH_POINTS });
    await client.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: CPU_CORES });
    await client.send('Emulation.setTimezoneOverride', { timezoneId: TIME_ZONE });
    await client.send('Emulation.setLocaleOverride', { locale: LOCALE });
    await client.send('Network.overrideNetworkState', NETWORK_STATE);

    await applyUserAgent(page, config);

    await page.evaluateOnNewDocument((windowKeys: string[], navigatorKeys: string[]) => {
        for (const key of windowKeys) delete (window as any)[key];
        for (const key of navigatorKeys) delete (Navigator.prototype as any)[key];
    }, DESKTOP_WINDOW_KEYS, DESKTOP_NAVIGATOR_KEYS);

    page.on('workercreated', (worker: WebWorker) => emulateWorker(worker, device));
}

/**
 * Dedicated workers, nested ones included, are targets of their own: Puppeteer already gives
 * them the user agent and client hints, but the page's CPU core and platform overrides do not
 * reach them. Puppeteer emits workercreated before it resumes the worker, so commands sent
 * synchronously here run before the worker's first line. Do not await anything before them.
 */
function emulateWorker(worker: WebWorker, device: Device): void {
    // A short-lived worker can be gone before this arrives
    worker.client.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: CPU_CORES }).catch(() => { });
    patchWorkerNavigator(worker.client, { platform: device.platform });
}

/** Sessions on the service and shared workers of each browser, updated when the user agent rotates */
const workerSessions = new WeakMap<Browser, Map<string, CDPSession>>();

/**
 * Service and shared workers belong to the browser, not to a page, and Puppeteer detaches
 * from service workers, so none of the page's overrides reach them. A browser-level session
 * attaches to each one paused, applies the user agent with client hints, the CPU cores and
 * the navigator patch, then lets it run. The session stays attached so the user agent can
 * follow rotations, which also keeps an attached service worker from being stopped.
 * Call once per browser, before the first navigation. The time zone comes from EMULATION_ENV
 * and the locale from the page's override, which is process-wide.
 */
export async function applyBrowserEmulation(browser: Browser, config: OmnivoxConfig): Promise<void> {
    const chromeVersion = await chromeVersionOf(browser);
    const root = await browser.target().createCDPSession();
    const sessions = new Map<string, CDPSession>();
    workerSessions.set(browser, sessions);

    root.on('Target.attachedToTarget', ({ sessionId }: Protocol.Target.AttachedToTargetEvent) => {
        const session = root.connection()?.session(sessionId);
        if (!session) return;
        sessions.set(sessionId, session);

        // Sent synchronously and in order before the resume, so all of it applies before the
        // worker's first line. Puppeteer resumes the service workers it detaches from: nothing
        // here may wait.
        const override = userAgentOverride(config, chromeVersion);
        session.send('Network.setUserAgentOverride', override).catch(() => { });
        session.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: CPU_CORES }).catch(() => { });
        patchWorkerNavigator(session, {
            platform: override.platform!,
            userAgent: override.userAgent,
            appVersion: appVersionOf(override.userAgent),
        });
        session.send('Runtime.runIfWaitingForDebugger').catch(() => { });
    });
    root.on('Target.detachedFromTarget', ({ sessionId }: Protocol.Target.DetachedFromTargetEvent) => {
        sessions.delete(sessionId);
    });

    await root.send('Target.setAutoAttach', {
        autoAttach: true,
        waitForDebuggerOnStart: true,
        flatten: true,
        filter: [
            { type: 'service_worker', exclude: false },
            { type: 'shared_worker', exclude: false },
            { exclude: true },
        ],
    });
}

/**
 * Sets the current OVX user agent with the device's client hints and navigator.platform.
 * Every user agent change goes through here: page.setUserAgent() with a bare string clears
 * both, and the page goes back to reporting Linux x86_64 with empty client hints.
 */
export async function applyUserAgent(page: Page, config: OmnivoxConfig): Promise<void> {
    const override = userAgentOverride(config, await chromeVersionOf(page.browser()));
    await page.setUserAgent(override);

    // Requests from service and shared workers follow. Their navigator.userAgent keeps the value
    // they started with, as in any Chrome.
    for (const session of workerSessions.get(page.browser())?.values() ?? []) {
        session.send('Network.setUserAgentOverride', override).catch(() => { });
    }
}

/** "HeadlessChrome/131.0.6778.85" gives "131.0.6778.85" */
async function chromeVersionOf(browser: Browser): Promise<string> {
    return (await browser.version()).split('/').pop()!;
}

/** The current OVX user agent with the device's platform and client hints */
function userAgentOverride(config: OmnivoxConfig, chromeVersion: string): Protocol.Emulation.SetUserAgentOverrideRequest {
    const device = config.Device.data.device;

    return {
        userAgent: config.userAgent,
        platform: device.platform,
        userAgentMetadata: userAgentMetadata(device, chromeVersion),
    };
}

/** navigator.appVersion as Chrome derives it: everything after the first slash of the user agent */
function appVersionOf(userAgent: string): string {
    return userAgent.slice(userAgent.indexOf('/') + 1);
}

/**
 * Client hints of Android WebView on a tablet. The profile only carries platform, version and
 * model; Chrome fills any field left out with its own desktop values, so all of them are set.
 */
function userAgentMetadata(device: Device, chromeVersion: string): Protocol.Emulation.UserAgentMetadata {
    const major = parseInt(chromeVersion, 10);
    const { platform, platformVersion, model } = device.userAgentMetadata;

    return {
        brands: brandList(major, String(major), ''),
        fullVersionList: brandList(major, chromeVersion, '.0.0.0'),
        fullVersion: chromeVersion,
        platform,
        // Chrome reports major.minor.patch: "14.0.0"
        platformVersion: [...platformVersion.split('.'), '0', '0'].slice(0, 3).join('.'),
        // Empty on Android
        architecture: '',
        bitness: '',
        model,
        // An Android tablet drops "Mobile" from its user agent: mobile false, Tablet form factor
        mobile: false,
        formFactors: ['Tablet'],
        wow64: false,
    };
}

const GREASE_CHARS = [' ', '(', ':', '-', '.', '/', ')', ';', '=', '?', '_'];
const GREASE_VERSIONS = ['8', '99', '24'];
const BRAND_ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

/**
 * The brand list Chrome generates for a major version (GenerateBrandVersionList in
 * components/embedder_support/user_agent_utils.cc) with WebView's brand. The GREASE brand,
 * its version and the order all derive from the major version, so the list matches a real
 * WebView of the version Puppeteer ships. Chrome 120 gives "Not_A Brand" 8, Chromium,
 * then the brand; Chrome 131 gives the brand, Chromium, then "Not_A Brand" 24.
 */
function brandList(major: number, version: string, greaseSuffix: string): Protocol.Emulation.UserAgentBrandVersion[] {
    const order = BRAND_ORDERS[major % BRAND_ORDERS.length];
    const grease = `Not${GREASE_CHARS[major % GREASE_CHARS.length]}A${GREASE_CHARS[(major + 1) % GREASE_CHARS.length]}Brand`;

    const list: Protocol.Emulation.UserAgentBrandVersion[] = [];
    list[order[0]] = { brand: grease, version: GREASE_VERSIONS[major % GREASE_VERSIONS.length] + greaseSuffix };
    list[order[1]] = { brand: 'Chromium', version };
    list[order[2]] = { brand: 'Android WebView', version };
    return list;
}

/**
 * Puppeteer's own session for the page. Every override goes through it: while any other
 * session is attached to the page, even an idle one, Chrome drops the navigator.platform
 * override. Do not open another CDP session on the main page.
 */
function primaryClient(page: Page): CDPSession {
    const client = (page as unknown as { _client?: () => CDPSession })._client?.();
    if (!client) throw new Error('[Emulation] Puppeteer no longer exposes the page session (Page._client)');
    return client;
}
