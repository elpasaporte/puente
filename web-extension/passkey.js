'use strict';

// The popup window in which the user picks one of several passkeys that
// gopass has for a site.

function _passkeyRequest() {
    return new URLSearchParams(window.location.search).get('request');
}

function _sendPasskeyMessage(message) {
    return browser.runtime.sendMessage({ ...message, request: _passkeyRequest() }).catch(logError);
}

function _accountLabel(candidate) {
    const name = candidate.user_name || candidate.entry;
    const displayName = candidate.user_display_name;
    return displayName && displayName !== name ? `${displayName} (${name})` : name;
}

function renderPasskeyPicker(answer) {
    document.getElementById('passkey_origin').textContent = answer.origin;
    const accounts = document.getElementById('passkey_accounts');
    answer.candidates.forEach((candidate) => {
        accounts.appendChild(
            createButtonWithCallback(
                { className: 'login', textContent: _accountLabel(candidate), title: candidate.entry },
                () => _sendPasskeyMessage({ type: 'PASSKEY_SELECT', credentialId: candidate.id })
            )
        );
    });
}

function initPasskeyPicker() {
    document
        .getElementById('passkey_fallback')
        .addEventListener('click', () => _sendPasskeyMessage({ type: 'PASSKEY_FALLBACK' }));
    return _sendPasskeyMessage({ type: 'PASSKEY_CANDIDATES' }).then((answer) => {
        if (answer) {
            renderPasskeyPicker(answer);
        }
    });
}

window.addEventListener('load', initPasskeyPicker);

try {
    module.exports = {
        initPasskeyPicker,
    };
} catch (_) {}
