import { beforeEach, describe, expect, test, vi } from 'vitest';
import { makePort } from '../port-mock.mjs';

const NO_ANSWER = Symbol('no answer');

const options = { challenge: 'AQID', rpId: 'example.com' };
const credential = { id: 'AQID', type: 'public-key' };
const sender = {
    id: 'mock-id',
    tab: { id: 42 },
    frameId: 0,
    origin: 'https://login.example.com',
    url: 'https://login.example.com/path',
};

let passkey;
let settings;
let nativePorts;

function flush() {
    return vi.advanceTimersByTimeAsync(0);
}

// Every port gopass-jsonapi is connected through answers the next response.
function answerNative(...responses) {
    browser.runtime.connectNative.mockImplementation(() => {
        const port = makePort();
        const response = responses.shift();
        port.postMessage.mockImplementation(() => {
            if (response !== NO_ANSWER) {
                port.onMessage.emit(response);
            }
        });
        nativePorts.push(port);
        return port;
    });
}

function nativeRequests() {
    return nativePorts.map((port) => port.postMessage.mock.calls[0][0]);
}

async function request(message, portSender = sender) {
    const port = makePort('gopassbridge-passkey', portSender);
    passkey.onPasskeyConnect(port);
    port.onMessage.emit(message);
    await flush();
    return port;
}

async function outcome(message, portSender) {
    const port = await request(message, portSender);
    expect(port.postMessage).toHaveBeenCalledTimes(1);
    return port.postMessage.mock.calls[0][0];
}

beforeEach(async () => {
    settings = { passkeys: true };
    nativePorts = [];
    vi.stubGlobal(
        'getSettings',
        vi.fn(() => Promise.resolve(settings))
    );
    vi.stubGlobal('showNotificationOnSetting', vi.fn());
    vi.stubGlobal('logError', vi.fn());
    passkey = await import('gopassbridge/web-extension/passkey-background.js');
});

describe('initPasskeys', () => {
    test('listens for passkey ports', () => {
        passkey.initPasskeys();
        expect(browser.runtime.onConnect.addListener).toHaveBeenCalledWith(passkey.onPasskeyConnect);
    });

    test('registers the content scripts', async () => {
        passkey.initPasskeys();
        await flush();

        expect(browser.scripting.registerContentScripts).toHaveBeenCalled();
    });

    test('syncs the content scripts when the setting changes', async () => {
        passkey.initPasskeys();
        await flush();
        const onChanged = browser.storage.onChanged.addListener.mock.calls[0][0];
        browser.scripting.getRegisteredContentScripts.mockClear();

        onChanged({ markfields: { newValue: true } }, 'sync');
        onChanged({ passkeys: { newValue: true } }, 'local');
        await flush();
        expect(browser.scripting.getRegisteredContentScripts).not.toHaveBeenCalled();

        onChanged({ passkeys: { newValue: true } }, 'sync');
        await flush();
        expect(browser.scripting.getRegisteredContentScripts).toHaveBeenCalledTimes(1);
    });
});

describe('syncPasskeyScripts', () => {
    const ids = ['gopassbridge-passkey-page', 'gopassbridge-passkey-content'];

    function registered(...scriptIds) {
        browser.scripting.getRegisteredContentScripts.mockResolvedValue(scriptIds.map((id) => ({ id })));
    }

    test('registers both scripts at document_start in the top frame', async () => {
        await passkey.syncPasskeyScripts();

        expect(browser.scripting.getRegisteredContentScripts).toHaveBeenCalledWith({ ids });
        expect(browser.scripting.unregisterContentScripts).not.toHaveBeenCalled();
        const common = {
            matches: ['https://*/*', 'http://localhost/*', 'http://127.0.0.1/*'],
            runAt: 'document_start',
            allFrames: false,
            persistAcrossSessions: false,
        };
        expect(browser.scripting.registerContentScripts).toHaveBeenCalledWith([
            { id: ids[0], js: ['passkey-page.js'], world: 'MAIN', ...common },
            {
                id: ids[1],
                js: ['vendor/browser-polyfill.js', 'passkey-content.js'],
                world: 'ISOLATED',
                ...common,
            },
        ]);
    });

    test('keeps registered scripts', async () => {
        registered(...ids);
        await passkey.syncPasskeyScripts();

        expect(browser.scripting.registerContentScripts).not.toHaveBeenCalled();
        expect(browser.scripting.unregisterContentScripts).not.toHaveBeenCalled();
    });

    test('replaces a partial registration', async () => {
        registered(ids[0]);
        await passkey.syncPasskeyScripts();

        expect(browser.scripting.unregisterContentScripts).toHaveBeenCalledWith({ ids: [ids[0]] });
        expect(browser.scripting.registerContentScripts).toHaveBeenCalled();
    });

    test('unregisters the scripts when the setting is off', async () => {
        settings = { passkeys: false };
        registered(...ids);
        await passkey.syncPasskeyScripts();

        expect(browser.scripting.unregisterContentScripts).toHaveBeenCalledWith({ ids });
        expect(browser.scripting.registerContentScripts).not.toHaveBeenCalled();
    });

    test('does nothing when the setting is off and nothing is registered', async () => {
        settings = { passkeys: false };
        await passkey.syncPasskeyScripts();

        expect(browser.scripting.unregisterContentScripts).not.toHaveBeenCalled();
        expect(browser.scripting.registerContentScripts).not.toHaveBeenCalled();
    });

    test('logs a failure and keeps working', async () => {
        browser.scripting.registerContentScripts.mockRejectedValueOnce(new Error('Duplicate script ID'));
        await passkey.syncPasskeyScripts();
        expect(logError).toHaveBeenCalledWith(new Error('Duplicate script ID'));

        await passkey.syncPasskeyScripts();
        expect(browser.scripting.registerContentScripts).toHaveBeenCalledTimes(2);
    });

    test('runs one sync after the other', async () => {
        passkey.syncPasskeyScripts();
        await passkey.syncPasskeyScripts();

        const [, secondQuery] = browser.scripting.getRegisteredContentScripts.mock.invocationCallOrder;
        const [firstRegistration] = browser.scripting.registerContentScripts.mock.invocationCallOrder;
        expect(secondQuery).toBeGreaterThan(firstRegistration);
    });
});

describe('sendNativePasskeyMessage', () => {
    test('resolves with the answer and closes the port', async () => {
        answerNative({ credentials: [] });
        const { promise } = passkey.sendNativePasskeyMessage({ type: 'passkeyQuery' });

        await expect(promise).resolves.toEqual({ credentials: [] });
        expect(browser.runtime.connectNative).toHaveBeenCalledWith('com.justwatch.gopass');
        expect(nativeRequests()).toEqual([{ type: 'passkeyQuery' }]);
        expect(nativePorts[0].disconnect).toHaveBeenCalled();
    });

    test('resolves with an error if the host goes away', async () => {
        answerNative(NO_ANSWER);
        const { promise } = passkey.sendNativePasskeyMessage({ type: 'passkeyQuery' });
        nativePorts[0].onDisconnect.emit(nativePorts[0]);

        await expect(promise).resolves.toEqual({ error: expect.any(String) });
    });

    test('cancel closes the port', () => {
        answerNative(NO_ANSWER);
        const { cancel } = passkey.sendNativePasskeyMessage({ type: 'passkeyCreate' });
        cancel();

        expect(nativePorts[0].disconnect).toHaveBeenCalled();
    });
});

describe('passkeyOriginFromSender', () => {
    test('takes the origin the browser reports', () => {
        expect(passkey.passkeyOriginFromSender(sender)).toBe('https://login.example.com');
    });

    test('takes the origin of the URL if the browser reports none', () => {
        expect(
            passkey.passkeyOriginFromSender({ ...sender, origin: undefined, url: 'https://a.example.com:8443/x?y' })
        ).toBe('https://a.example.com:8443');
    });

    test.each([
        ['no sender', undefined],
        ['another extension', { ...sender, id: 'other-id' }],
        ['no tab', { ...sender, tab: undefined }],
        ['a frame', { ...sender, frameId: 3 }],
        ['an opaque origin', { ...sender, origin: 'null' }],
        ['an unreadable URL', { ...sender, origin: undefined, url: 'not a url' }],
        ['plain http', { ...sender, origin: 'http://example.com' }],
        ['another scheme', { ...sender, origin: 'file:///etc/passwd' }],
    ])('refuses %s', (_, refused) => {
        expect(passkey.passkeyOriginFromSender(refused)).toBeNull();
    });

    test.each([
        'http://localhost:8080',
        'http://app.localhost',
        'http://127.0.0.1:3000',
        'http://[::1]:3000',
    ])('accepts the loopback origin %s', (origin) => {
        expect(passkey.passkeyOriginFromSender({ ...sender, origin })).toBe(origin);
    });
});

describe('passkeyOutcome', () => {
    test('passes a credential on', () => {
        expect(passkey.passkeyOutcome({ entry: 'passkeys/example.com/alice', credential })).toEqual({
            outcome: 'credential',
            credential,
        });
        expect(showNotificationOnSetting).not.toHaveBeenCalled();
    });

    test('tells the user about a warning', () => {
        expect(passkey.passkeyOutcome({ credential, warning: 'push failed' }).outcome).toBe('credential');
        expect(showNotificationOnSetting).toHaveBeenCalledWith('__translated_passkeyWarningMessage__ push failed');
    });

    test('falls back if gopass asks for it', () => {
        expect(passkey.passkeyOutcome({ error: 'no passkey', error_name: 'NotAllowedError', fallback: true })).toEqual({
            outcome: 'fallback',
        });
    });

    test('falls back for an error without a name, as an old host answers', () => {
        expect(passkey.passkeyOutcome({ error: 'unknown message of type passkeyGet' })).toEqual({
            outcome: 'fallback',
        });
    });

    test.each([
        'NotAllowedError',
        'InvalidStateError',
        'NotSupportedError',
        'TypeError',
    ])('passes only the name %s on', (name) => {
        expect(passkey.passkeyOutcome({ error: 'secret details', error_name: name, fallback: false })).toEqual({
            outcome: 'error',
            name,
        });
        expect(showNotificationOnSetting).not.toHaveBeenCalled();
    });

    test.each(['UnknownError', 'SecurityError'])('tells the user about %s', (name) => {
        expect(passkey.passkeyOutcome({ error: 'details', error_name: name })).toEqual({ outcome: 'error', name });
        expect(showNotificationOnSetting).toHaveBeenCalledWith('__translated_passkeyErrorMessage__ details');
    });

    test('maps an unknown name to NotAllowedError', () => {
        expect(passkey.passkeyOutcome({ error: 'x', error_name: 'DataError' })).toEqual({
            outcome: 'error',
            name: 'NotAllowedError',
        });
    });
});

describe('onPasskeyConnect', () => {
    test('ignores other ports', () => {
        const port = makePort('other');
        passkey.onPasskeyConnect(port);
        expect(port.onMessage.addListener).not.toHaveBeenCalled();
    });

    test('creates a passkey', async () => {
        answerNative({ entry: 'passkeys/example.com/alice', credential });

        expect(await outcome({ kind: 'create', options })).toEqual({ outcome: 'credential', credential });
        expect(nativeRequests()).toEqual([{ type: 'passkeyCreate', origin: 'https://login.example.com', options }]);
    });

    test('answers only the first message of a port', async () => {
        answerNative({ credential }, { credential });
        const port = await request({ kind: 'create', options });
        port.onMessage.emit({ kind: 'create', options });
        await flush();

        expect(nativePorts).toHaveLength(1);
        expect(port.postMessage).toHaveBeenCalledTimes(1);
    });

    test('signs in with the only matching passkey', async () => {
        answerNative({ credentials: [{ id: 'AQID', entry: 'passkeys/example.com/alice' }] }, { credential });

        expect(await outcome({ kind: 'get', options })).toEqual({ outcome: 'credential', credential });
        expect(nativeRequests()).toEqual([
            { type: 'passkeyQuery', origin: 'https://login.example.com', options },
            { type: 'passkeyGet', origin: 'https://login.example.com', options, credential_id: 'AQID' },
        ]);
    });

    test('maps a failed query', async () => {
        answerNative({ error: 'no passkey', error_name: 'NotAllowedError', fallback: true });

        expect(await outcome({ kind: 'get', options })).toEqual({ outcome: 'fallback' });
        expect(nativePorts).toHaveLength(1);
    });

    test('falls back if no passkey matches', async () => {
        answerNative({ credentials: [] });

        expect(await outcome({ kind: 'get', options })).toEqual({ outcome: 'fallback' });
        expect(nativePorts).toHaveLength(1);
    });

    test('falls back if the native host is missing', async () => {
        browser.runtime.connectNative.mockImplementation(() => {
            throw new Error('Specified native messaging host not found.');
        });

        expect(await outcome({ kind: 'create', options })).toEqual({ outcome: 'fallback' });
    });

    test('falls back if the native host goes away', async () => {
        answerNative(NO_ANSWER);
        const port = await request({ kind: 'create', options });
        nativePorts[0].onDisconnect.emit();
        await flush();

        expect(port.postMessage).toHaveBeenCalledWith({ outcome: 'fallback' });
    });

    test('falls back if the setting is off', async () => {
        settings = { passkeys: false };

        expect(await outcome({ kind: 'create', options })).toEqual({ outcome: 'fallback' });
        expect(browser.runtime.connectNative).not.toHaveBeenCalled();
    });

    test('falls back for an untrusted sender', async () => {
        expect(await outcome({ kind: 'create', options }, { ...sender, frameId: 1 })).toEqual({
            outcome: 'fallback',
        });
        expect(browser.runtime.connectNative).not.toHaveBeenCalled();
    });

    test.each([
        ['no message', undefined],
        ['an unknown kind', { kind: 'toString', options }],
        ['no options', { kind: 'get' }],
        ['null options', { kind: 'get', options: null }],
    ])('falls back for %s', async (_, message) => {
        expect(await outcome(message)).toEqual({ outcome: 'fallback' });
        expect(browser.runtime.connectNative).not.toHaveBeenCalled();
    });

    test('falls back while another request is pending', async () => {
        answerNative(NO_ANSWER, { credential });
        const first = await request({ kind: 'create', options });

        expect(await outcome({ kind: 'create', options })).toEqual({ outcome: 'fallback' });
        expect(first.postMessage).not.toHaveBeenCalled();
        expect(nativePorts).toHaveLength(1);
    });

    test('takes the next request once one is answered', async () => {
        answerNative({ credential }, { credential });
        await request({ kind: 'create', options });

        expect(await outcome({ kind: 'create', options })).toEqual({ outcome: 'credential', credential });
    });

    test('cancels the native request if the page goes away', async () => {
        answerNative(NO_ANSWER, { credential });
        const port = await request({ kind: 'create', options });
        port.onDisconnect.emit(port);
        await flush();

        expect(nativePorts[0].disconnect).toHaveBeenCalled();
        expect(await outcome({ kind: 'create', options })).toEqual({ outcome: 'credential', credential });
    });

    test('keeps the newer request when a cancelled one ends', async () => {
        answerNative(NO_ANSWER, NO_ANSWER, { credential });
        const first = await request({ kind: 'create', options });
        first.onDisconnect.emit(first);
        await request({ kind: 'create', options });
        // The cancelled request ends late.
        nativePorts[0].onDisconnect.emit();
        await flush();

        expect(await outcome({ kind: 'create', options })).toEqual({ outcome: 'fallback' });
    });

    test('ignores a page that went away before the answer', async () => {
        answerNative({ credential });
        const port = makePort('gopassbridge-passkey', sender);
        port.postMessage.mockImplementation(() => {
            throw new Error('Attempting to use a disconnected port object');
        });
        passkey.onPasskeyConnect(port);
        port.onMessage.emit({ kind: 'create', options });
        await flush();

        expect(port.postMessage).toHaveBeenCalled();
    });
});
