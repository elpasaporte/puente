import { beforeEach, describe, expect, test, vi } from 'vitest';

let page;

class PublicKeyCredentialStub {
    get id() {
        throw new Error('getter of the prototype must be shadowed');
    }
}
class AuthenticatorAttestationResponseStub {}
class AuthenticatorAssertionResponseStub {}

function bytes(...values) {
    return new Uint8Array(values);
}

function decode(buffer) {
    return [...new Uint8Array(buffer)];
}

const registration = {
    id: 'AQID',
    rawId: 'AQID',
    type: 'public-key',
    authenticatorAttachment: 'platform',
    response: {
        clientDataJSON: 'e30',
        authenticatorData: 'BAU',
        transports: ['internal'],
        publicKey: 'Bgc',
        publicKeyAlgorithm: -7,
        attestationObject: 'CAk',
    },
    clientExtensionResults: { credProps: { rk: true } },
};

const authentication = {
    id: 'AQID',
    rawId: 'AQID',
    type: 'public-key',
    authenticatorAttachment: 'platform',
    response: {
        clientDataJSON: 'e30',
        authenticatorData: 'BAU',
        signature: 'Bgc',
        userHandle: 'CAk',
    },
    clientExtensionResults: {},
};

let nativeCreate;
let nativeGet;

function setCredentials(value) {
    Object.defineProperty(navigator, 'credentials', { value, configurable: true });
}

function stubBrowser() {
    nativeCreate = vi.fn(() => Promise.resolve('native create'));
    nativeGet = vi.fn(() => Promise.resolve('native get'));
    class CredentialsContainerStub {}
    CredentialsContainerStub.prototype.create = nativeCreate;
    CredentialsContainerStub.prototype.get = nativeGet;
    vi.stubGlobal('CredentialsContainer', CredentialsContainerStub);
    setCredentials(new CredentialsContainerStub());
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('PublicKeyCredential', PublicKeyCredentialStub);
    vi.stubGlobal('AuthenticatorAttestationResponse', AuthenticatorAttestationResponseStub);
    vi.stubGlobal('AuthenticatorAssertionResponse', AuthenticatorAssertionResponseStub);
}

beforeEach(async () => {
    stubBrowser();
    vi.spyOn(window, 'postMessage').mockImplementation(() => {});
    page = await import('gopassbridge/web-extension/passkey-page.js');
});

describe('base64url', () => {
    test('encodes an ArrayBuffer without padding', () => {
        expect(page.toBase64url(bytes(251, 255).buffer)).toBe('-_8');
    });

    test('encodes only the bytes a view covers', () => {
        const buffer = bytes(0, 1, 2, 3, 4).buffer;
        expect(page.toBase64url(new Uint8Array(buffer, 1, 3))).toBe('AQID');
        expect(page.toBase64url(new DataView(buffer, 1, 3))).toBe('AQID');
    });

    test('round trips', () => {
        const data = bytes(0, 250, 251, 252, 253, 254, 255);
        expect(decode(page.fromBase64url(page.toBase64url(data)))).toEqual([...data]);
    });
});

describe('toJSONValue', () => {
    test('encodes nested buffers and drops undefined values and functions', () => {
        expect(
            page.toJSONValue({
                challenge: bytes(1, 2, 3),
                extensions: { prf: { eval: { first: bytes(1, 2, 3).buffer } }, credProps: true },
                list: [bytes(1, 2, 3), 'text', 1, null],
                skipped: undefined,
                callback: () => {},
            })
        ).toEqual({
            challenge: 'AQID',
            extensions: { prf: { eval: { first: 'AQID' } }, credProps: true },
            list: ['AQID', 'text', 1, null],
        });
    });
});

describe('creationOptionsToJSON', () => {
    function creationOptions(extra) {
        return {
            rp: { id: 'example.com', name: 'Example' },
            user: { id: bytes(1, 2, 3), name: 'alice', displayName: 'Alice' },
            challenge: bytes(4, 5).buffer,
            pubKeyCredParams: [{ type: 'public-key', alg: '-7.5' }],
            excludeCredentials: [{ type: 'public-key', id: bytes(1, 2, 3) }],
            ...extra,
        };
    }

    test('converts binary values and normalizes alg', () => {
        expect(page.creationOptionsToJSON(creationOptions())).toEqual({
            rp: { id: 'example.com', name: 'Example' },
            user: { id: 'AQID', name: 'alice', displayName: 'Alice' },
            challenge: 'BAU',
            pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
            excludeCredentials: [{ type: 'public-key', id: 'AQID' }],
        });
    });

    test('normalizes timeout to an unsigned long', () => {
        expect(page.creationOptionsToJSON(creationOptions({ timeout: -1 })).timeout).toBe(4294967295);
        expect(page.creationOptionsToJSON(creationOptions({ timeout: '60000.7' })).timeout).toBe(60000);
    });

    test('leaves out an omitted timeout', () => {
        expect(page.creationOptionsToJSON(creationOptions({ timeout: undefined }))).not.toHaveProperty('timeout');
    });

    test('accepts options without pubKeyCredParams and excludeCredentials', () => {
        const json = page.creationOptionsToJSON(
            creationOptions({ pubKeyCredParams: undefined, excludeCredentials: undefined })
        );
        expect(json).not.toHaveProperty('pubKeyCredParams');
    });

    test('throws for a challenge that is not a BufferSource', () => {
        expect(() => page.creationOptionsToJSON(creationOptions({ challenge: 'text' }))).toThrow(TypeError);
    });

    test('throws for a credential id that is not a BufferSource', () => {
        expect(() =>
            page.creationOptionsToJSON(creationOptions({ excludeCredentials: [{ type: 'public-key', id: 'x' }] }))
        ).toThrow(TypeError);
    });

    test('throws without a user', () => {
        expect(() => page.creationOptionsToJSON(creationOptions({ user: undefined }))).toThrow(TypeError);
    });

    test('accepts options with every member of the right type', () => {
        const options = creationOptions({
            excludeCredentials: [{ type: 'public-key', id: bytes(1), transports: ['internal'] }],
            authenticatorSelection: {
                authenticatorAttachment: 'platform',
                residentKey: 'required',
                requireResidentKey: true,
                userVerification: 'preferred',
            },
            hints: ['client-device'],
            attestation: 'none',
            attestationFormats: ['packed'],
        });
        expect(() => page.creationOptionsToJSON(options)).not.toThrow();
    });

    // Web IDL would convert these; the browser is to handle them.
    test.each([
        ['a user name that is not a string', { user: { id: bytes(1), name: 12345, displayName: 'Alice' } }],
        ['a display name that is not a string', { user: { id: bytes(1), name: 'alice', displayName: null } }],
        ['an RP ID that is not a string', { rp: { id: 1, name: 'Example' } }],
        ['an RP name that is not a string', { rp: { name: ['Example'] } }],
        ['pubKeyCredParams that are a Set', { pubKeyCredParams: new Set([{ type: 'public-key', alg: -7 }]) }],
        ['a credential type that is not a string', { pubKeyCredParams: [{ type: 1, alg: -7 }] }],
        ['excludeCredentials that are a Set', { excludeCredentials: new Set() }],
        [
            'transports that are not strings',
            { excludeCredentials: [{ type: 'public-key', id: bytes(1), transports: [1] }] },
        ],
        ['an attachment that is not a string', { authenticatorSelection: { authenticatorAttachment: 1 } }],
        ['a residentKey that is not a string', { authenticatorSelection: { residentKey: true } }],
        ['a requireResidentKey that is not a boolean', { authenticatorSelection: { requireResidentKey: 'true' } }],
        ['a userVerification that is not a string', { authenticatorSelection: { userVerification: 0 } }],
        ['hints that are a string', { hints: 'client-device' }],
        ['an attestation that is not a string', { attestation: 0 }],
        ['attestationFormats that are not strings', { attestationFormats: [0] }],
    ])('throws for %s', (_, extra) => {
        expect(() => page.creationOptionsToJSON(creationOptions(extra))).toThrow(TypeError);
    });
});

describe('requestOptionsToJSON', () => {
    test('converts binary values and normalizes timeout', () => {
        expect(
            page.requestOptionsToJSON({
                challenge: bytes(4, 5),
                rpId: 'example.com',
                allowCredentials: [{ type: 'public-key', id: bytes(1, 2, 3).buffer }],
                timeout: 1.5,
            })
        ).toEqual({
            challenge: 'BAU',
            rpId: 'example.com',
            allowCredentials: [{ type: 'public-key', id: 'AQID' }],
            timeout: 1,
        });
    });

    test('throws for a challenge that is not a BufferSource', () => {
        expect(() => page.requestOptionsToJSON({ challenge: [1, 2] })).toThrow(TypeError);
    });

    test('accepts options with every member of the right type', () => {
        const options = {
            challenge: bytes(4, 5),
            rpId: 'example.com',
            allowCredentials: [{ type: 'public-key', id: bytes(1), transports: ['internal', 'hybrid'] }],
            userVerification: 'required',
            hints: ['client-device'],
        };
        expect(() => page.requestOptionsToJSON(options)).not.toThrow();
    });

    // Web IDL would convert these; the browser is to handle them.
    test.each([
        ['an RP ID that is not a string', { rpId: 1 }],
        ['allowCredentials that are a Set', { allowCredentials: new Set() }],
        ['a credential type that is not a string', { allowCredentials: [{ type: null, id: bytes(1) }] }],
        ['a userVerification that is not a string', { userVerification: false }],
        ['hints that are not strings', { hints: [1] }],
    ])('throws for %s', (_, extra) => {
        expect(() => page.requestOptionsToJSON({ challenge: bytes(4, 5), ...extra })).toThrow(TypeError);
    });
});

describe('toPublicKeyCredential', () => {
    test('builds a registration credential', () => {
        const credential = page.toPublicKeyCredential('create', JSON.stringify(registration));

        expect(credential).toBeInstanceOf(PublicKeyCredentialStub);
        expect(credential.id).toBe('AQID');
        expect(decode(credential.rawId)).toEqual([1, 2, 3]);
        expect(credential.type).toBe('public-key');
        expect(credential.authenticatorAttachment).toBe('platform');

        const response = credential.response;
        expect(response).toBeInstanceOf(AuthenticatorAttestationResponseStub);
        expect(decode(response.clientDataJSON)).toEqual([123, 125]);
        expect(decode(response.attestationObject)).toEqual([8, 9]);
        expect(decode(response.getAuthenticatorData())).toEqual([4, 5]);
        expect(decode(response.getPublicKey())).toEqual([6, 7]);
        expect(response.getPublicKeyAlgorithm()).toBe(-7);
        expect(response.getTransports()).toEqual(['internal']);
    });

    test('returns copies of the JSON form and the extension results', () => {
        const credential = page.toPublicKeyCredential('create', JSON.stringify(registration));

        expect(credential.toJSON()).toEqual(registration);
        credential.toJSON().id = 'changed';
        credential.getClientExtensionResults().credProps.rk = false;
        expect(credential.toJSON()).toEqual(registration);
        expect(credential.getClientExtensionResults()).toEqual({ credProps: { rk: true } });
        expect(JSON.parse(JSON.stringify(credential))).toEqual(registration);
    });

    test('fills in what a registration response leaves out', () => {
        const json = {
            ...registration,
            authenticatorAttachment: undefined,
            clientExtensionResults: undefined,
            response: { ...registration.response, publicKey: undefined, transports: undefined },
        };
        const credential = page.toPublicKeyCredential('create', JSON.stringify(json));

        expect(credential.authenticatorAttachment).toBeNull();
        expect(credential.getClientExtensionResults()).toEqual({});
        expect(credential.response.getPublicKey()).toBeNull();
        expect(credential.response.getTransports()).toEqual([]);
    });

    test('builds an authentication credential', () => {
        const credential = page.toPublicKeyCredential('get', JSON.stringify(authentication));
        const response = credential.response;

        expect(credential).toBeInstanceOf(PublicKeyCredentialStub);
        expect(response).toBeInstanceOf(AuthenticatorAssertionResponseStub);
        expect(decode(response.clientDataJSON)).toEqual([123, 125]);
        expect(decode(response.authenticatorData)).toEqual([4, 5]);
        expect(decode(response.signature)).toEqual([6, 7]);
        expect(decode(response.userHandle)).toEqual([8, 9]);
    });

    test('has a null userHandle when the response has none', () => {
        const json = { ...authentication, response: { ...authentication.response, userHandle: undefined } };
        expect(page.toPublicKeyCredential('get', JSON.stringify(json)).response.userHandle).toBeNull();
    });
});

describe('install', () => {
    async function reload() {
        vi.resetModules();
        await import('gopassbridge/web-extension/passkey-page.js');
    }

    test('replaces create and get', () => {
        expect(CredentialsContainer.prototype.create).not.toBe(nativeCreate);
        expect(CredentialsContainer.prototype.get).not.toBe(nativeGet);
    });

    test.each([
        ['an insecure context', () => vi.stubGlobal('isSecureContext', false)],
        ['a document with an opaque origin', () => vi.stubGlobal('origin', 'null')],
        ['no navigator.credentials', () => setCredentials(undefined)],
        ['no PublicKeyCredential', () => vi.stubGlobal('PublicKeyCredential', undefined)],
    ])('leaves the browser alone in %s', async (_, change) => {
        stubBrowser();
        change();
        await reload();

        expect(CredentialsContainer.prototype.create).toBe(nativeCreate);
        expect(CredentialsContainer.prototype.get).toBe(nativeGet);
    });
});

describe('navigator.credentials', () => {
    const publicKey = {
        challenge: bytes(4, 5),
        rpId: 'example.com',
        timeout: 60000,
    };
    const creationPublicKey = {
        rp: { id: 'example.com', name: 'Example' },
        user: { id: bytes(1, 2, 3), name: 'alice', displayName: 'Alice' },
        challenge: bytes(4, 5),
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    };

    function lastPosted() {
        const calls = window.postMessage.mock.calls;
        return calls[calls.length - 1];
    }

    function respond(data, source = window) {
        window.dispatchEvent(
            new MessageEvent('message', { source, data: { gopassbridge: 'passkey-response', ...data } })
        );
    }

    function respondToLast(data) {
        respond({ id: lastPosted()[0].id, ...data });
    }

    test('sends a get request to the content script', async () => {
        const promise = navigator.credentials.get({ publicKey });

        const [message, targetOrigin] = lastPosted();
        expect(targetOrigin).toBe('http://localhost');
        expect(message).toEqual({
            gopassbridge: 'passkey-request',
            id: expect.any(String),
            kind: 'get',
            options: JSON.stringify({ challenge: 'BAU', rpId: 'example.com', timeout: 60000 }),
        });

        respondToLast({ outcome: 'credential', credential: JSON.stringify(authentication) });
        const credential = await promise;
        expect(credential).toBeInstanceOf(PublicKeyCredentialStub);
        expect(credential.response).toBeInstanceOf(AuthenticatorAssertionResponseStub);
        expect(nativeGet).not.toHaveBeenCalled();
    });

    test('sends a create request to the content script', async () => {
        const promise = navigator.credentials.create({ publicKey: creationPublicKey, mediation: 'required' });

        expect(lastPosted()[0]).toMatchObject({ kind: 'create' });
        expect(JSON.parse(lastPosted()[0].options).user.id).toBe('AQID');

        respondToLast({ outcome: 'credential', credential: JSON.stringify(registration) });
        const credential = await promise;
        expect(credential.response).toBeInstanceOf(AuthenticatorAttestationResponseStub);
        expect(nativeCreate).not.toHaveBeenCalled();
    });

    test('uses a new id for every request', () => {
        navigator.credentials.get({ publicKey });
        const first = lastPosted()[0].id;
        navigator.credentials.get({ publicKey, mediation: 'optional' });

        expect(lastPosted()[0].id).not.toBe(first);
    });

    test('ignores answers of other windows, other tags and other requests', async () => {
        const settled = vi.fn();
        navigator.credentials.get({ publicKey }).then(settled, settled);
        const id = lastPosted()[0].id;

        respond({ id, outcome: 'fallback' }, null);
        respond({ id: 'other', outcome: 'fallback' });
        window.dispatchEvent(new MessageEvent('message', { source: window, data: { id, outcome: 'fallback' } }));
        window.dispatchEvent(new MessageEvent('message', { source: window, data: null }));
        await vi.advanceTimersByTimeAsync(0);

        expect(settled).not.toHaveBeenCalled();
        expect(nativeGet).not.toHaveBeenCalled();
    });

    test('hands the call to the browser on fallback', async () => {
        const signal = new AbortController().signal;
        const options = { publicKey, signal };
        const promise = navigator.credentials.get(options);
        respondToLast({ outcome: 'fallback' });

        await expect(promise).resolves.toBe('native get');
        expect(nativeGet).toHaveBeenCalledWith(options);
        expect(nativeGet.mock.contexts[0]).toBe(navigator.credentials);
    });

    test('rejects if the browser throws on fallback', async () => {
        const error = new TypeError('native');
        nativeCreate.mockImplementation(() => {
            throw error;
        });
        const promise = navigator.credentials.create({ publicKey: creationPublicKey });
        respondToLast({ outcome: 'fallback' });

        await expect(promise).rejects.toBe(error);
    });

    test('rejects with a DOMException that carries only the name', async () => {
        const promise = navigator.credentials.get({ publicKey });
        respondToLast({ outcome: 'error', name: 'NotAllowedError' });

        const error = await promise.catch((e) => e);
        expect(error).toBeInstanceOf(DOMException);
        expect(error.name).toBe('NotAllowedError');
        expect(error.message).toBe('The operation either timed out or was not allowed.');
    });

    test('rejects with a TypeError', async () => {
        const promise = navigator.credentials.create({ publicKey: creationPublicKey });
        respondToLast({ outcome: 'error', name: 'TypeError' });

        await expect(promise).rejects.toBeInstanceOf(TypeError);
    });

    test('rejects with the reason of an abort and cancels the request', async () => {
        const controller = new AbortController();
        const promise = navigator.credentials.get({ publicKey, signal: controller.signal });
        const id = lastPosted()[0].id;
        controller.abort('stop');

        await expect(promise).rejects.toBe('stop');
        expect(lastPosted()).toEqual([{ gopassbridge: 'passkey-cancel', id }, 'http://localhost']);

        respond({ id, outcome: 'fallback' });
        expect(nativeGet).not.toHaveBeenCalled();
    });

    test('stops listening for an abort once answered', async () => {
        const controller = new AbortController();
        const promise = navigator.credentials.get({ publicKey, signal: controller.signal });
        respondToLast({ outcome: 'error', name: 'NotAllowedError' });
        await promise.catch(() => {});
        const posted = window.postMessage.mock.calls.length;
        controller.abort();

        expect(window.postMessage.mock.calls.length).toBe(posted);
    });

    test.each([
        ['no options', []],
        ['null options', [null]],
        ['no publicKey', [{ password: true }]],
        ['a password credential too', [{ publicKey, password: true }]],
        ['federated credentials too', [{ publicKey, federated: { providers: [] } }]],
        ['conditional mediation', [{ publicKey, mediation: 'conditional' }]],
        ['silent mediation', [{ publicKey, mediation: 'silent' }]],
        ['an aborted signal', [{ publicKey, signal: AbortSignal.abort() }]],
        ['options the browser refuses', [{ publicKey: { challenge: 'not a buffer' } }]],
    ])('leaves a get call with %s to the browser', async (_, args) => {
        await expect(navigator.credentials.get(...args)).resolves.toBe('native get');
        expect(nativeGet).toHaveBeenCalledWith(...args);
        expect(window.postMessage).not.toHaveBeenCalled();
    });

    test('leaves a create call the browser refuses to the browser', async () => {
        const options = { publicKey: { ...creationPublicKey, user: undefined } };
        await expect(navigator.credentials.create(options)).resolves.toBe('native create');
        expect(nativeCreate).toHaveBeenCalledWith(options);
    });

    test('leaves a create call with members Web IDL would convert to the browser', async () => {
        const options = {
            publicKey: { ...creationPublicKey, pubKeyCredParams: new Set([{ type: 'public-key', alg: -7 }]) },
        };
        await expect(navigator.credentials.create(options)).resolves.toBe('native create');
        expect(nativeCreate).toHaveBeenCalledWith(options);
        expect(window.postMessage).not.toHaveBeenCalled();
    });
});
