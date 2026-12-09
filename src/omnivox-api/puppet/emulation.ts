import type { CDPSession, Page, Protocol, WebWorker } from 'puppeteer';
import * as fs from 'fs';
import * as path from 'path';
import type { OmnivoxConfig } from '../config';
import type { DeviceData } from '../DeviceConfig';

/*
 * Makes headless Chrome read as the WebView of the Android tablet in the device profile.
 *
 * Done the native way wherever Chrome allows it: launch switches, a profile preference and
 * DevTools overrides. The values then come from Chrome itself, in the page, in workers and
 * in request headers alike, and no JS getter is left behind for a page to inspect. Two
 * exceptions, where no switch or override reaches: the desktop-only APIs deleted from the
 * page, which leaves the same shape as a build that never had them, and navigator.platform
 * in dedicated workers (see WORKER_PLATFORM_PATCH).
 *
 * Left as is, because Chrome has no switch for them: the WebGL renderer (SwiftShader under
 * --disable-gpu), installed fonts and therefore canvas text, AudioContext.sampleRate,
 * navigator.deviceMemory and window.chrome. Service workers get none of this: Puppeteer
 * detaches from them, so they report Chrome's own user agent, client hints and platform.
 */

/** Language and time zone of the tablet */
const LOCALE = 'en-CA';
const TIME_ZONE = 'America/Toronto';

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
 * navigator.platform for a dedicated worker, as a function of the platform string. In a worker
 * Chrome reads it from the renderer's uname(), and no DevTools override reaches it: the user
 * agent override sets it for pages only. So the getter on WorkerNavigator.prototype is swapped
 * for one with the native shape: same descriptor, name "get platform", no prototype, a native
 * toString, and a wrong receiver still throws Illegal invocation with no extra stack frame.
 * A string, not a function, so esbuild cannot add __name() wrappers to it.
 */
const WORKER_PLATFORM_PATCH = `(platform) => {
    const proto = WorkerNavigator.prototype;
    const native = Object.getOwnPropertyDescriptor(proto, 'platform');
    const getter = Object.getOwnPropertyDescriptor({
        get platform() {
            try {
                native.get.call(this);
            } catch (error) {
                Error.captureStackTrace(error, getter);
                throw error;
            }
            return platform;
        },
    }, 'platform').get;
    Object.defineProperty(proto, 'platform', { ...native, get: getter });

    const nativeToString = Function.prototype.toString;
    const toString = {
        toString() {
            if (this === getter) return 'function get platform() { [native code] }';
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
    const client = worker.client;
    const expression = `(${WORKER_PLATFORM_PATCH})(${JSON.stringify(device.platform)})`;

    // A short-lived worker can be gone before these arrive
    client.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: CPU_CORES }).catch(() => { });
    client.send('Runtime.evaluate', { expression })
        .then(({ exceptionDetails }) => {
            if (exceptionDetails) console.warn('[Emulation] Worker platform patch failed:', exceptionDetails.exception?.description ?? exceptionDetails.text);
        })
        .catch(() => { });
}

/**
 * Sets the current OVX user agent with the device's client hints and navigator.platform.
 * Every user agent change goes through here: page.setUserAgent() with a bare string clears
 * both, and the page goes back to reporting Linux x86_64 with empty client hints.
 */
export async function applyUserAgent(page: Page, config: OmnivoxConfig): Promise<void> {
    const device = config.Device.data.device;

    // "HeadlessChrome/131.0.6778.85"
    const chromeVersion = (await page.browser().version()).split('/').pop()!;

    await page.setUserAgent({
        userAgent: config.userAgent,
        platform: device.platform,
        userAgentMetadata: userAgentMetadata(device, chromeVersion),
    });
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
