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

beforeEach(async () => {
    vi.stubGlobal('PublicKeyCredential', PublicKeyCredentialStub);
    vi.stubGlobal('AuthenticatorAttestationResponse', AuthenticatorAttestationResponseStub);
    vi.stubGlobal('AuthenticatorAssertionResponse', AuthenticatorAssertionResponseStub);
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
