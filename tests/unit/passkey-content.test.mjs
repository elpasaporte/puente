import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { makePort } from '../port-mock.mjs';

let content;
let ports;

const options = { challenge: 'AQID', rpId: 'example.com' };

function post(data, source = window) {
    window.dispatchEvent(new MessageEvent('message', { source, data }));
}

function request(extra) {
    post({ gopassbridge: 'passkey-request', id: 'one', kind: 'get', options: JSON.stringify(options), ...extra });
}

function replies() {
    return window.postMessage.mock.calls
        .map(([message, targetOrigin]) => {
            expect(targetOrigin).toBe('http://localhost');
            return message;
        })
        .filter((message) => message.gopassbridge === 'passkey-response');
}

function setVisibility(value) {
    Object.defineProperty(document, 'visibilityState', { value, configurable: true });
}

function setFeaturePolicy(value) {
    Object.defineProperty(document, 'featurePolicy', { value, configurable: true });
}

beforeEach(async () => {
    ports = [];
    browser.runtime.connect.mockImplementation(({ name }) => {
        const port = makePort(name);
        ports.push(port);
        return port;
    });
    vi.spyOn(window, 'postMessage').mockImplementation(() => {});
    setFeaturePolicy(undefined);
    setVisibility('visible');
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    content = await import('gopassbridge/web-extension/passkey-content.js');
});

afterEach(() => {
    // Every import of the script adds a listener.
    window.removeEventListener('message', content.onWindowMessage);
});

describe('permissionsPolicyAllows', () => {
    test('allows without document.featurePolicy', () => {
        expect(content.permissionsPolicyAllows('get')).toBe(true);
    });

    test('allows a feature the browser does not know', () => {
        setFeaturePolicy({ features: () => ['publickey-credentials-get'], allowsFeature: () => false });
        expect(content.permissionsPolicyAllows('create')).toBe(true);
    });

    test('asks the policy about a feature the browser knows', () => {
        const allowsFeature = vi.fn(() => false);
        setFeaturePolicy({ features: () => ['publickey-credentials-get'], allowsFeature });

        expect(content.permissionsPolicyAllows('get')).toBe(false);
        expect(allowsFeature).toHaveBeenCalledWith('publickey-credentials-get');
    });
});

describe('documentHasFocus', () => {
    test('is true for a visible document with the focus', () => {
        expect(content.documentHasFocus()).toBe(true);
    });

    test('is false without the focus', () => {
        document.hasFocus.mockReturnValue(false);
        expect(content.documentHasFocus()).toBe(false);
    });

    test('is false for a hidden document', () => {
        setVisibility('hidden');
        expect(content.documentHasFocus()).toBe(false);
    });
});

describe('documentHasOwnOrigin', () => {
    test('is true if the document has the origin of its URL', () => {
        expect(content.documentHasOwnOrigin()).toBe(true);
    });

    test('is false for an opaque origin', () => {
        vi.stubGlobal('origin', 'null');
        expect(content.documentHasOwnOrigin()).toBe(false);
    });
});

describe('onWindowMessage', () => {
    test('forwards a request over a new port', () => {
        request();

        expect(browser.runtime.connect).toHaveBeenCalledWith({ name: 'gopassbridge-passkey' });
        expect(ports[0].postMessage).toHaveBeenCalledWith({ kind: 'get', options });
    });

    test('relays the answer with the id of the request', () => {
        const credential = { id: 'AQID' };
        request();
        ports[0].onMessage.emit({ outcome: 'credential', credential });

        expect(ports[0].disconnect).toHaveBeenCalled();
        expect(replies()).toEqual([
            {
                gopassbridge: 'passkey-response',
                id: 'one',
                outcome: 'credential',
                name: undefined,
                credential: JSON.stringify(credential),
            },
        ]);
    });

    test('relays an error name', () => {
        request({ kind: 'create' });
        ports[0].onMessage.emit({ outcome: 'error', name: 'NotAllowedError' });

        expect(replies()).toEqual([
            { gopassbridge: 'passkey-response', id: 'one', outcome: 'error', name: 'NotAllowedError' },
        ]);
    });

    test('opens one port per request', () => {
        request();
        request({ id: 'two' });

        expect(ports).toHaveLength(2);
    });

    test('ignores a repeated id', () => {
        request();
        request();

        expect(ports).toHaveLength(1);
    });

    test('falls back if the background goes away', () => {
        request();
        ports[0].onDisconnect.emit(ports[0]);

        expect(replies()).toEqual([{ gopassbridge: 'passkey-response', id: 'one', outcome: 'fallback' }]);
    });

    test('disconnects the port on cancel', () => {
        request();
        post({ gopassbridge: 'passkey-cancel', id: 'one' });

        expect(ports[0].disconnect).toHaveBeenCalled();
        ports[0].onDisconnect.emit(ports[0]);
        expect(replies()).toEqual([]);
    });

    test('ignores a cancel of an unknown request', () => {
        post({ gopassbridge: 'passkey-cancel', id: 'unknown' });

        expect(ports).toHaveLength(0);
    });

    test('falls back for options that are not JSON', () => {
        request({ options: '{' });

        expect(ports).toHaveLength(0);
        expect(replies()).toEqual([{ gopassbridge: 'passkey-response', id: 'one', outcome: 'fallback' }]);
    });

    test('falls back if the Permissions Policy forbids the call', () => {
        setFeaturePolicy({ features: () => ['publickey-credentials-get'], allowsFeature: () => false });
        request();

        expect(ports).toHaveLength(0);
        expect(replies()).toEqual([{ gopassbridge: 'passkey-response', id: 'one', outcome: 'fallback' }]);
    });

    test('falls back if the document does not have the focus', () => {
        document.hasFocus.mockReturnValue(false);
        request();

        expect(ports).toHaveLength(0);
        expect(replies()).toEqual([{ gopassbridge: 'passkey-response', id: 'one', outcome: 'fallback' }]);
    });

    test('falls back for a document with an opaque origin', () => {
        vi.stubGlobal('origin', 'null');
        request();

        expect(ports).toHaveLength(0);
        expect(replies()).toEqual([{ gopassbridge: 'passkey-response', id: 'one', outcome: 'fallback' }]);
    });

    test('falls back for a hidden document', () => {
        setVisibility('hidden');
        request();

        expect(ports).toHaveLength(0);
        expect(replies()).toEqual([{ gopassbridge: 'passkey-response', id: 'one', outcome: 'fallback' }]);
    });

    test.each([
        ['another window', () => post({ gopassbridge: 'passkey-request', id: 'one', kind: 'get' }, null)],
        ['null data', () => post(null)],
        ['text', () => post('passkey-request')],
        ['a missing id', () => request({ id: 1 })],
        ['another tag', () => request({ gopassbridge: 'passkey-response' })],
        ['an unknown kind', () => request({ kind: 'store' })],
    ])('ignores %s', (_, send) => {
        send();

        expect(ports).toHaveLength(0);
        expect(replies()).toEqual([]);
    });
});
