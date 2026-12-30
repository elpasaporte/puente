'use strict';

// Answers the WebAuthn calls of web pages with passkeys stored in gopass.
// The content script passkey-content.js opens a port per call. The origin
// sent to gopass-jsonapi is taken from the browser, never from the page.

const PASSKEY_PORT_NAME = 'gopassbridge-passkey';
const PASSKEY_ERROR_NAMES = [
    'NotAllowedError',
    'InvalidStateError',
    'SecurityError',
    'NotSupportedError',
    'UnknownError',
    'TypeError',
];
const PASSKEY_FALLBACK = Object.freeze({ outcome: 'fallback' });
const PASSKEY_NOT_ALLOWED = Object.freeze({ outcome: 'error', name: 'NotAllowedError' });
// gopass-jsonapi bounds a ceremony to the timeout of the options, but to
// no less than 5 and no more than 10 minutes.
const PASSKEY_MIN_TIMEOUT = 5 * 60 * 1000;
const PASSKEY_MAX_TIMEOUT = 10 * 60 * 1000;

// The secure contexts the extension can match. Scripts only run in the top
// frame, so the page and the origin it reports are the same document.
const PASSKEY_SCRIPTS = [
    { id: 'gopassbridge-passkey-page', js: ['passkey-page.js'], world: 'MAIN' },
    {
        id: 'gopassbridge-passkey-content',
        js: ['vendor/browser-polyfill.js', 'passkey-content.js'],
        world: 'ISOLATED',
    },
].map((script) => ({
    ...script,
    matches: ['https://*/*', 'http://localhost/*', 'http://127.0.0.1/*'],
    runAt: 'document_start',
    allFrames: false,
    // Chrome starts the service worker only for an event, so the scripts have
    // to outlive the browser session on their own.
    persistAcrossSessions: true,
}));

// The ceremony in progress. There is only one at a time, so that a page can
// not queue consent dialogs.
let pendingPasskey = null;

// Sends one request to gopass-jsonapi over its own port, so that it can be
// cancelled: the host takes its consent dialog down when the port closes.
function sendNativePasskeyMessage(message) {
    console.log('Sending passkey request', message.type, message.origin);
    const port = browser.runtime.connectNative(NATIVE_APP);
    const promise = new Promise((resolve) => {
        port.onMessage.addListener((response) => {
            port.disconnect();
            resolve(response);
        });
        port.onDisconnect.addListener(() => {
            resolve({ error: 'gopass-jsonapi closed the connection without an answer' });
        });
    });
    port.postMessage(message);
    return { promise, cancel: () => port.disconnect() };
}

function _isLoopbackHost(hostname) {
    return (
        hostname === 'localhost' || hostname.endsWith('.localhost') || hostname === '127.0.0.1' || hostname === '[::1]'
    );
}

// Returns the origin of the document that made the call, or null if the
// call must not be answered with a passkey from gopass.
function passkeyOriginFromSender(sender) {
    if (!sender || sender.id !== browser.runtime.id || !sender.tab || sender.frameId !== 0) {
        return null;
    }
    let url;
    try {
        url = new URL(sender.origin ?? new URL(sender.url).origin);
    } catch (_) {
        return null;
    }
    if (url.protocol === 'https:' || (url.protocol === 'http:' && _isLoopbackHost(url.hostname))) {
        return url.origin;
    }
    return null;
}

// Maps a response of gopass-jsonapi to the outcome for the page. The error
// text never reaches the page: it can tell which accounts exist.
function passkeyOutcome(response) {
    if (response.credential) {
        if (response.warning) {
            showNotificationOnSetting(`${browser.i18n.getMessage('passkeyWarningMessage')} ${response.warning}`);
        }
        return { outcome: 'credential', credential: response.credential };
    }

    console.log('Passkey request failed', response.error);
    if (response.fallback === true || !response.error_name) {
        return PASSKEY_FALLBACK;
    }
    const name = PASSKEY_ERROR_NAMES.includes(response.error_name) ? response.error_name : 'NotAllowedError';
    if (name === 'UnknownError' || name === 'SecurityError') {
        showNotificationOnSetting(`${browser.i18n.getMessage('passkeyErrorMessage')} ${response.error}`);
    }
    return { outcome: 'error', name };
}

function _sendCeremonyMessage(ceremony, message) {
    const { promise, cancel } = sendNativePasskeyMessage(message);
    ceremony.cancel = cancel;
    return promise;
}

function handleCreate(ceremony, origin, options) {
    return _sendCeremonyMessage(ceremony, { type: 'passkeyCreate', origin, options }).then(passkeyOutcome);
}

// Returns how long a ceremony may take, in milliseconds, as gopass-jsonapi
// counts it.
function passkeyTimeout(options) {
    const timeout = Number.isInteger(options.timeout) ? options.timeout : 0;
    return Math.min(Math.max(timeout, PASSKEY_MIN_TIMEOUT), PASSKEY_MAX_TIMEOUT);
}

// Lets the user pick one of several passkeys in a popup window. Resolves
// with { credentialId } or with the outcome for the page. The window is
// closed and the call declined when the timeout of the ceremony passes.
function choosePasskey(ceremony, origin, credentials, timeout) {
    const url = `${browser.runtime.getURL('passkey.html')}?request=${ceremony.request}`;
    return new Promise((resolve) => {
        let windowId;
        let cancelled = false;
        const closeWindow = () => browser.windows.remove(windowId).catch(logError);
        const onRemoved = (removedId) => {
            if (removedId === windowId) {
                settle(PASSKEY_NOT_ALLOWED);
            }
        };
        const timer = setTimeout(() => {
            settle(PASSKEY_NOT_ALLOWED);
            ceremony.cancel();
        }, timeout);
        const settle = (result) => {
            clearTimeout(timer);
            browser.windows.onRemoved.removeListener(onRemoved);
            ceremony.picker = null;
            resolve(result);
        };

        ceremony.picker = {
            url,
            origin,
            candidates: credentials.map(({ id, entry, user_name, user_display_name }) => ({
                id,
                entry,
                user_name,
                user_display_name,
            })),
            choose: (result) => {
                settle(result);
                closeWindow();
            },
        };
        ceremony.cancel = () => {
            cancelled = true;
            if (windowId !== undefined) {
                closeWindow();
            }
        };
        browser.windows.onRemoved.addListener(onRemoved);
        browser.windows
            .create({ url, type: 'popup', width: 450, height: 280 })
            .then((popupWindow) => {
                windowId = popupWindow.id;
                if (cancelled) {
                    closeWindow();
                }
            })
            .catch((error) => {
                logError(error);
                settle(PASSKEY_FALLBACK);
            });
    });
}

function handleGet(ceremony, origin, options) {
    return _sendCeremonyMessage(ceremony, { type: 'passkeyQuery', origin, options })
        .then((query) => {
            if (!Array.isArray(query.credentials)) {
                return passkeyOutcome(query);
            }
            if (query.credentials.length === 0) {
                return PASSKEY_FALLBACK;
            }
            if (query.credentials.length === 1) {
                return { credentialId: query.credentials[0].id };
            }
            return choosePasskey(ceremony, origin, query.credentials, passkeyTimeout(options));
        })
        .then((choice) => {
            if (!choice.credentialId) {
                return choice;
            }
            const message = { type: 'passkeyGet', origin, options, credential_id: choice.credentialId };
            return _sendCeremonyMessage(ceremony, message).then(passkeyOutcome);
        });
}

// Answers the messages of the popup window of choosePasskey. Only the
// window opened for the pending request is answered.
function processPasskeyPickerMessage(message, senderUrl) {
    const picker = pendingPasskey?.picker;
    if (!picker || message.request !== pendingPasskey.request || senderUrl !== picker.url) {
        throw new Error('No passkey request is waiting for this window.');
    }

    switch (message.type) {
        case 'PASSKEY_CANDIDATES':
            return Promise.resolve({ origin: picker.origin, candidates: picker.candidates });
        case 'PASSKEY_SELECT': {
            const candidate = picker.candidates.find((c) => c.id === message.credentialId);
            if (!candidate) {
                throw new Error('The passkey is not one of the candidates.');
            }
            picker.choose({ credentialId: candidate.id });
            return Promise.resolve();
        }
        default: // PASSKEY_FALLBACK
            picker.choose(PASSKEY_FALLBACK);
            return Promise.resolve();
    }
}

function _cancelCeremony(ceremony) {
    console.log('Passkey request cancelled by the page');
    ceremony.cancel();
    pendingPasskey = null;
}

function _handlePasskeyRequest(port, message) {
    const origin = passkeyOriginFromSender(port.sender);
    const { kind, options } = message ?? {};
    const handler = kind === 'create' ? handleCreate : kind === 'get' ? handleGet : null;
    if (!origin || !handler || typeof options !== 'object' || options === null) {
        return Promise.resolve(PASSKEY_FALLBACK);
    }

    // The page can cancel the call before the settings are read. No
    // ceremony is started then.
    let disconnected = false;
    let ceremony = null;
    const onDisconnect = () => {
        disconnected = true;
        if (ceremony) {
            _cancelCeremony(ceremony);
        }
    };
    port.onDisconnect.addListener(onDisconnect);

    return getSettings()
        .then((settings) => {
            if (disconnected || !settings.passkeys || pendingPasskey) {
                return PASSKEY_FALLBACK;
            }
            // The handler sets ceremony.cancel before the port can disconnect.
            ceremony = { request: crypto.randomUUID() };
            pendingPasskey = ceremony;
            return handler(ceremony, origin, options);
        })
        .finally(() => {
            port.onDisconnect.removeListener(onDisconnect);
            if (ceremony && pendingPasskey === ceremony) {
                pendingPasskey = null;
            }
        });
}

function onPasskeyConnect(port) {
    if (port.name !== PASSKEY_PORT_NAME) {
        return;
    }
    const onMessage = (message) => {
        port.onMessage.removeListener(onMessage);
        _handlePasskeyRequest(port, message)
            .catch((error) => {
                console.log('Passkey request failed', error);
                return PASSKEY_FALLBACK;
            })
            .then((outcome) => {
                try {
                    port.postMessage(outcome);
                } catch (_) {
                    // The page went away.
                }
            });
    };
    port.onMessage.addListener(onMessage);
}

function _syncPasskeyScripts(replace) {
    const ids = PASSKEY_SCRIPTS.map((script) => script.id);
    return Promise.all([getSettings(), browser.scripting.getRegisteredContentScripts({ ids })]).then(
        ([settings, registered]) => {
            const enabled = !!settings.passkeys;
            if (!replace && registered.length === (enabled ? ids.length : 0)) {
                return;
            }
            const unregistered = registered.length
                ? browser.scripting.unregisterContentScripts({ ids: registered.map((script) => script.id) })
                : Promise.resolve();
            return unregistered.then(() => {
                if (enabled) {
                    return browser.scripting.registerContentScripts(PASSKEY_SCRIPTS);
                }
            });
        }
    );
}

let passkeyScriptsSynced = Promise.resolve();

// Registers the content scripts that catch the WebAuthn calls of pages if
// passkeys are enabled, and removes them otherwise. Nothing runs in a page
// while the setting is off. With replace, scripts that are registered already
// are registered again, in case their definition changed.
function syncPasskeyScripts({ replace = false } = {}) {
    passkeyScriptsSynced = passkeyScriptsSynced.then(() => _syncPasskeyScripts(replace)).catch(logError);
    return passkeyScriptsSynced;
}

function _onSettingsChanged(changes, areaName) {
    if (areaName === 'sync' && 'passkeys' in changes) {
        syncPasskeyScripts();
    }
}

// An update of the extension can change the definition of the scripts.
function _onInstalled() {
    syncPasskeyScripts({ replace: true });
}

function _onStartup() {
    syncPasskeyScripts();
}

function initPasskeys() {
    browser.runtime.onConnect.addListener(onPasskeyConnect);
    browser.storage.onChanged.addListener(_onSettingsChanged);
    browser.runtime.onInstalled.addListener(_onInstalled);
    browser.runtime.onStartup.addListener(_onStartup);
    syncPasskeyScripts();
}

try {
    module.exports = {
        sendNativePasskeyMessage,
        passkeyOriginFromSender,
        passkeyOutcome,
        passkeyTimeout,
        onPasskeyConnect,
        processPasskeyPickerMessage,
        syncPasskeyScripts,
        initPasskeys,
    };
} catch (_) {}
