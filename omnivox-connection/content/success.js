const sendForm = document.getElementById('send-form');
const server = document.getElementById('server');
const key = document.getElementById('key');
const send = document.getElementById('send');
const status = document.getElementById('status');

sendForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (send.disabled) return;

    send.disabled = true;
    send.classList.remove('saved');
    send.textContent = 'Sending…';
    setStatus('The server is starting on the new session, this can take up to a minute.', '');

    const result = await AuthData.sendSession(server.value, key.value);

    send.disabled = false;
    if (result.ok) {
        send.textContent = 'Session sent';
        send.classList.add('saved');
        setStatus('The server is now using this session. You can close this window.', 'ok');
    } else {
        send.textContent = 'Send to server';
        setStatus(result.error, 'error');
    }
});

function setStatus(text, kind) {
    status.textContent = text;
    status.className = kind ? `status ${kind}` : 'status';
}

const download = document.getElementById('download');

download.addEventListener('click', async () => {
    const saved = await AuthData.downloadSession();
    if (!saved) return;

    download.textContent = 'session.json saved';
});

const testMode = document.getElementById('test-mode');

testMode.addEventListener('click', () => {
    AuthData.openSuperSecretTestMode();
});