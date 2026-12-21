const omnivoxApp = require('../../shared/omnivoxApp.json');
const { ipcMain, dialog, BrowserWindow } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const { sendSession } = require('./sendSession');

// "unspecified" has no Chrome name and is left out
const SAME_SITE = { strict: 'Strict', lax: 'Lax', no_restriction: 'None' };

class AppSession {
    constructor(device) {
        this.device = device;
        this.cookies = [];
        this.configuration = {
            DefaultPage: '',
            Code: '',
            IdAppareil: crypto.randomBytes(20).toString('hex'),
        };

        ipcMain.addListener('save-session', (event) => {
            const win = BrowserWindow.fromWebContents(event.sender);

            this.saveSessionFile(win).then((success) => {
                event.sender.send('save-session-result', success);
            });
        });

        ipcMain.handle('send-session', (event, server, key) => sendSession(this.sessionData(), server, key));

        ipcMain.addListener('open-test-mode', (event) => {
            const win = BrowserWindow.fromWebContents(event.sender);
            if (this.configuration.DefaultPage) {
                win.loadURL(this.configuration.DefaultPage);
            }
        });
    }

    async saveSessionFile(win) {
        const { canceled, filePath } = await dialog.showSaveDialog(win, {
            defaultPath: 'session.json',
            filters: [{ name: 'JSON', extensions: ['json'] }],
        });

        if (canceled || !filePath) {
            return false;
        }

        const content = JSON.stringify(this.sessionData(), null, 2);
        fs.writeFileSync(filePath, content, 'utf8');

        return true;
    }

    /** What session.json holds, and what is sent to the server */
    sessionData() {
        return {
            configuration: this.configuration,
            device: this.device,
            cookies: this.cookies,
        };
    }

    // Electron names a cookie's expiry and sameSite differently from Chrome, which is what the server
    // hands them to. Left as is, Chrome ignores both: every cookie becomes a session cookie without sameSite.
    setCookies(cookies) {
        this.cookies = cookies.map((cookie) => ({
            ...cookie,
            expires: cookie.expirationDate,
            sameSite: SAME_SITE[cookie.sameSite],
        }));
    }

    setUserCode(code) {
        this.configuration.Code = code;
    }

    setDefaultPage(url) {
        this.configuration.DefaultPage = url;
    }

    getUserAgent() {
        const { IdAppareil, Code } = this.configuration;
        return `OVX InfoDevice=${this.device.deviceInfo} AppVer=${omnivoxApp.version} IdAppareil=${IdAppareil} Code=${Code}`;
    }

    reset() {
        this.cookies = [];
        this.configuration.DefaultPage = '';
        this.configuration.Code = '';
        this.configuration.IdAppareil = crypto.randomBytes(20).toString('hex');
    }
}

module.exports = { AppSession };