'use strict';

// Runs in the isolated world of the top frame when passkeys are enabled. It
// relays the WebAuthn calls passkey-page.js catches in the page to the
// background, one port per call, and the answers back to the page.

const passkeyPorts = new Map();

// The browser refuses a call that the Permissions Policy of the document
// does not allow. Firefox has no document.featurePolicy and does not
// enforce the policy for passkeys, and a browser that does not know a
// feature does not enforce it either.
function permissionsPolicyAllows(kind) {
    const policy = document.featurePolicy;
    const feature = `publickey-credentials-${kind}`;
    if (!policy?.features().includes(feature)) {
        return true;
    }
    return policy.allowsFeature(feature);
}

// The browser refuses a call from a document that does not have the focus,
// so a background tab can not make gopass ask the user for consent.
function documentHasFocus() {
    return document.visibilityState === 'visible' && document.hasFocus();
}

// A sandboxed document has an opaque origin, which is not the origin of its
// URL that the background sees.
function documentHasOwnOrigin() {
    return window.origin === window.location.origin;
}

function _replyToPage(id, message) {
    window.postMessage(
        {
            gopassbridge: 'passkey-response',
            id,
            outcome: message.outcome,
            name: message.name,
            credential: JSON.stringify(message.credential),
        },
        window.location.origin
    );
}

function _forwardToBackground(id, kind, options) {
    const port = browser.runtime.connect({ name: 'gopassbridge-passkey' });
    passkeyPorts.set(id, port);
    port.onMessage.addListener((message) => {
        passkeyPorts.delete(id);
        port.disconnect();
        _replyToPage(id, message);
    });
    port.onDisconnect.addListener(() => {
        if (passkeyPorts.delete(id)) {
            _replyToPage(id, { outcome: 'fallback' });
        }
    });
    port.postMessage({ kind, options });
}

function _cancelRequest(id) {
    const port = passkeyPorts.get(id);
    if (port) {
        passkeyPorts.delete(id);
        port.disconnect();
    }
}

function onWindowMessage(event) {
    const data = event.data;
    if (event.source !== window || data === null || typeof data !== 'object' || typeof data.id !== 'string') {
        return;
    }
    if (data.gopassbridge === 'passkey-cancel') {
        _cancelRequest(data.id);
        return;
    }
    if (data.gopassbridge !== 'passkey-request' || (data.kind !== 'create' && data.kind !== 'get')) {
        return;
    }
    if (passkeyPorts.has(data.id)) {
        return;
    }

    let options;
    try {
        options = JSON.parse(data.options);
    } catch (_) {
        _replyToPage(data.id, { outcome: 'fallback' });
        return;
    }
    if (!documentHasOwnOrigin() || !documentHasFocus() || !permissionsPolicyAllows(data.kind)) {
        _replyToPage(data.id, { outcome: 'fallback' });
        return;
    }
    _forwardToBackground(data.id, data.kind, options);
}

window.addEventListener('message', onWindowMessage);

try {
    module.exports = {
        onWindowMessage,
        documentHasFocus,
        documentHasOwnOrigin,
        permissionsPolicyAllows,
    };
} catch (_) {}
