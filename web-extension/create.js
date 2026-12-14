'use strict';

// The create dialog. puente generates the password itself (generator.js) and
// keeps it as the site's pending password (pending.js) until gopass stores it,
// so gopass is always sent the password, never asked to generate one; plain
// gopass-jsonapi and pilar both take that message.

let generatorDefaults = { length: 24, words: 6 };

function initCreate() {
    document.getElementById('create_docreate').addEventListener('click', onDoCreate);
    document.getElementById('create_doabort').addEventListener('click', onDoAbort);
    document.getElementById('create_generate').addEventListener('click', onGenerate);
    document.getElementById('create_copy').addEventListener('click', onCopy);
    document.getElementById('create_fill').addEventListener('click', onFill);
    document.getElementById('create_discard').addEventListener('click', onDiscard);
    document.getElementById('create_passphrase').addEventListener('change', onPassphraseChange);
}

function _host() {
    return urlDomain(currentPageUrl);
}

function _element(id) {
    return document.getElementById(id);
}

function _setStatus(text) {
    _element('create_status').textContent = text;
}

function _showPassword(password, strength) {
    _element('create_password').value = password;
    _element('create_strength').textContent = strength;
    _element('create_discard').style.display = password ? 'block' : 'none';
}

function _showGeneratorMode(passphrase) {
    _element('create_generate_length').value = passphrase ? generatorDefaults.words : generatorDefaults.length;
    _element('create_generate_length_label').textContent = i18n.getMessage(
        passphrase ? 'createPassphraseWordsLabel' : 'createGenerateLengthLabel'
    );
    _element('create_use_symbols').disabled = passphrase;
}

// Called each time the dialog opens: the settings' defaults, then the site's
// pending password, if one was generated and not saved.
function resetGenerator(settings) {
    generatorDefaults = {
        length: Number(settings.defaultpasswordlength),
        words: Number(settings.defaultpassphrasewords),
    };
    _element('create_passphrase').checked = Boolean(settings.generatepassphrase);
    _showGeneratorMode(Boolean(settings.generatepassphrase));
    _showPassword('', '');
    _setStatus('');
    return getPendingPassword(_host()).then((pending) => {
        if (pending) {
            _showPassword(pending.password, '');
            _setStatus(i18n.getMessage('createPendingRestoredMessage'));
        }
    });
}

function onPassphraseChange(event) {
    _showGeneratorMode(event.target.checked);
}

function _generate() {
    const count = Number(_element('create_generate_length').value);
    const passphrase = _element('create_passphrase').checked;
    const useSymbols = _element('create_use_symbols').checked;
    const made = passphrase
        ? generatePassphrase(count)
        : new Promise((resolve) => resolve(generateCharacters(count, useSymbols)));
    return made.then((password) => {
        const bits = passphrase ? passphraseBits(count) : characterBits(count, useSymbols);
        _showPassword(password, i18n.getMessage('createStrengthText', [String(Math.round(bits))]));
        _setStatus('');
        return setPendingPassword(_host(), password).then(() => password);
    });
}

function onGenerate() {
    return _generate().catch((error) => _setStatus(error.message));
}

function onCopy() {
    const password = _element('create_password').value;
    if (password) {
        copyToClipboard(password);
        _setStatus(i18n.getMessage('createCopiedMessage'));
    }
}

// Fills the page's new-password fields (sign-up, password change), which a
// login fill never touches.
function onFill() {
    const password = _element('create_password').value;
    if (!password) {
        return Promise.resolve();
    }
    return browser.tabs.sendMessage(currentTabId, { type: 'FILL_NEW_PASSWORD', password }).then(
        (response) =>
            _setStatus(i18n.getMessage(response?.filled ? 'createFilledMessage' : 'createNoPasswordFieldMessage')),
        (error) => _setStatus(error.message)
    );
}

function onDiscard() {
    _showPassword('', '');
    _setStatus('');
    return clearPendingPassword(_host());
}

function onDoCreate(event) {
    event.preventDefault();
    return getSettings().then((settings) => {
        let name = _element('create_name').value;
        if (settings.appendlogintoname) {
            name = `${name}/${_element('create_login').value}`;
        }
        const typed = _element('create_password').value;
        return (typed ? Promise.resolve(typed) : _generate()).then((password) => {
            const message = {
                type: 'create',
                entry_name: name,
                login: _element('create_login').value,
                password,
                length: password.length,
                generate: false,
                use_symbols: _element('create_use_symbols').checked,
            };
            armSpinnerTimeout();
            _element('create_docreate').style.display = 'none';
            _element('create_doabort').style.display = 'none';
            _element('creating').style.display = 'block';
            return sendNativeAppMessage(message).then(onCreateResult, logAndDisplayError);
        }, logAndDisplayError);
    });
}

function onDoAbort() {
    switchToSearch();
}

function onCreateResult(response) {
    switchToSearch();
    if (response.error) {
        setStatusText(response.error);
        return Promise.resolve();
    }
    console.log('created');
    searchTerm = urlDomain(currentPageUrl);
    return clearPendingPassword(searchTerm).then(() => searchHost(searchTerm));
}

initCreate();

try {
    module.exports = {
        onDoCreate,
        onDoAbort,
        onGenerate,
        onCopy,
        onFill,
        onDiscard,
        onPassphraseChange,
        onCreateResult,
        resetGenerator,
        initCreate,
    };
} catch (_) {}
