import { createHash, createPrivateKey, createPublicKey, verify } from 'node:crypto';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import vectors from '../vectors/gopass-1.17.6.json';

// formato's shared vectors: what gopass 1.17.6's own pkg/passkey makes.
// VECTORS_REF names the formato commit; "pnpm vectors" updates both.
const ORIGIN = 'https://example.com';
const RP_ID = 'example.com';
// Signature algorithms for node:crypto's verify, by COSE algorithm.
const HASHES = { '-7': 'sha256', '-8': null, '-257': 'sha256' };

let page;

class PublicKeyCredentialStub {}
class AuthenticatorAttestationResponseStub {}
class AuthenticatorAssertionResponseStub {}

beforeEach(async () => {
    class CredentialsContainerStub {}
    vi.stubGlobal('CredentialsContainer', CredentialsContainerStub);
    Object.defineProperty(navigator, 'credentials', { value: new CredentialsContainerStub(), configurable: true });
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('PublicKeyCredential', PublicKeyCredentialStub);
    vi.stubGlobal('AuthenticatorAttestationResponse', AuthenticatorAttestationResponseStub);
    vi.stubGlobal('AuthenticatorAssertionResponse', AuthenticatorAssertionResponseStub);
    page = await import('../../web-extension/passkey-page.js');
});

function hex(buffer) {
    return Buffer.from(buffer).toString('hex');
}

function fromBase64url(text) {
    return Buffer.from(text, 'base64url');
}

function text(buffer) {
    return Buffer.from(buffer).toString('utf8');
}

// The passkey of a gopass "passkey:" line, its key as gopass wrote it.
function readLine(line) {
    const passkey = JSON.parse(line);
    const privateKey = createPrivateKey({ key: fromBase64url(passkey.key), format: 'der', type: 'pkcs8' });
    const publicKey = createPublicKey(privateKey).export({ format: 'der', type: 'spki' });
    return { ...passkey, privateKey: fromBase64url(passkey.key), publicKey };
}

function verifies(passkey, authenticatorData, clientDataJSON, signature) {
    const signed = Buffer.concat([
        Buffer.from(authenticatorData),
        createHash('sha256').update(Buffer.from(clientDataJSON)).digest(),
    ]);
    const key = { key: passkey.publicKey, format: 'der', type: 'spki' };
    return verify(HASHES[passkey.coseAlg], signed, key, Buffer.from(signature));
}

// The options as a page passes them: binary members as ArrayBuffers.
function toBuffer(text) {
    const bytes = fromBase64url(text);
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

function requestOptions(json) {
    const options = JSON.parse(json);
    return {
        ...options,
        challenge: toBuffer(options.challenge),
        allowCredentials: options.allowCredentials.map((credential) => ({
            ...credential,
            id: toBuffer(credential.id),
        })),
    };
}

function creationOptions(json) {
    const options = JSON.parse(json);
    return {
        ...options,
        challenge: toBuffer(options.challenge),
        user: { ...options.user, id: toBuffer(options.user.id) },
    };
}

// Every other test runs over the file's members: a missing one would pass in silence.
test('the vectors hold every algorithm gopass makes', () => {
    expect(Object.keys(vectors).sort()).toEqual(['ES256', 'EdDSA', 'RS256']);
});

describe.each(Object.entries(vectors))('gopass 1.17.6 %s', (algorithm, vector) => {
    describe('passkey line', () => {
        test('holds the PKCS#8 and public keys of the vectors', () => {
            const passkey = readLine(vector.line);
            expect(hex(passkey.privateKey)).toBe(vector.privateKey);
            expect(hex(passkey.publicKey)).toBe(vector.publicKey);
            expect(passkey).toMatchObject({ v: 1, rpId: RP_ID, userName: 'alice', userDisplayName: 'Alice & Bob' });
            expect(vector.secret).toBe(`\npasskey: ${vector.line}\n`);
        });

        test('signs the assertion authenticator data and client data', () => {
            const passkey = readLine(vector.line);
            const signature = Buffer.from(vector.signature, 'hex');
            const authenticatorData = Buffer.from(vector.assertAuthData, 'hex');
            expect(verifies(passkey, authenticatorData, vector.clientDataJSON, signature)).toBe(true);
        });
    });

    describe('authentication', () => {
        test('sends gopass the request options it expects', () => {
            const json = page.requestOptionsToJSON(requestOptions(vector.requestOptions));
            expect(json).toEqual(JSON.parse(vector.requestOptions));
        });

        test("hands the page gopass's assertion", () => {
            const passkey = readLine(vector.line);
            const credential = page.toPublicKeyCredential('get', vector.authenticationResponse);
            const { response } = credential;

            expect(Object.getPrototypeOf(credential)).toBe(PublicKeyCredentialStub.prototype);
            expect(Object.getPrototypeOf(response)).toBe(AuthenticatorAssertionResponseStub.prototype);
            expect(credential.id).toBe(passkey.credentialId);
            expect(hex(credential.rawId)).toBe(hex(fromBase64url(passkey.credentialId)));
            expect(credential.type).toBe('public-key');
            expect(credential.authenticatorAttachment).toBe('platform');
            expect(credential.getClientExtensionResults()).toEqual({});
            expect(credential.toJSON()).toEqual(JSON.parse(vector.authenticationResponse));

            expect(text(response.clientDataJSON)).toBe(vector.clientDataJSON);
            expect(hex(response.authenticatorData)).toBe(vector.assertAuthData);
            expect(text(response.userHandle)).toBe('user-handle-1');
            expect(verifies(passkey, response.authenticatorData, response.clientDataJSON, response.signature)).toBe(
                true
            );
            if (algorithm !== 'ES256') {
                // Ed25519 and RSA PKCS#1 v1.5 signatures are deterministic.
                expect(hex(response.signature)).toBe(vector.signature);
            }
        });
    });

    describe('registration', () => {
        test('sends gopass the creation options it expects', () => {
            const json = page.creationOptionsToJSON(creationOptions(vector.creationOptions));
            expect(json).toEqual(JSON.parse(vector.creationOptions));
        });

        test("hands the page gopass's attestation for the passkey it wrote", () => {
            const passkey = readLine(vector.registrationLine);
            const credential = page.toPublicKeyCredential('create', vector.registrationResponse);
            const { response } = credential;
            const authenticatorData = Buffer.from(response.getAuthenticatorData());
            const credentialId = fromBase64url(passkey.credentialId);

            expect(Object.getPrototypeOf(response)).toBe(AuthenticatorAttestationResponseStub.prototype);
            expect(credential.id).toBe(passkey.credentialId);
            expect(hex(credential.rawId)).toBe(hex(credentialId));
            expect(credential.authenticatorAttachment).toBe('platform');
            expect(credential.getClientExtensionResults()).toEqual({ credProps: { rk: true } });
            expect(credential.toJSON()).toEqual(JSON.parse(vector.registrationResponse));
            expect(response.getTransports()).toEqual(['internal']);
            expect(response.getPublicKeyAlgorithm()).toBe(passkey.coseAlg);
            expect(hex(response.getPublicKey())).toBe(hex(passkey.publicKey));

            expect(JSON.parse(text(response.clientDataJSON))).toEqual({
                type: 'webauthn.create',
                challenge: Buffer.from('registration-challenge').toString('base64url'),
                origin: ORIGIN,
                crossOrigin: false,
            });
            // RP ID hash, flags UP UV BE BS AT, a zero counter, gopass's AAGUID, the credential ID.
            expect(hex(authenticatorData.subarray(0, 32))).toBe(createHash('sha256').update(RP_ID).digest('hex'));
            expect(authenticatorData[32]).toBe(0x5d);
            expect(authenticatorData.readUInt32BE(33)).toBe(0);
            expect(hex(authenticatorData.subarray(37, 53))).toBe(vector.attestedAuthData.slice(74, 106));
            expect(authenticatorData.readUInt16BE(53)).toBe(credentialId.length);
            expect(hex(authenticatorData.subarray(55, 55 + credentialId.length))).toBe(hex(credentialId));
            // The "none" attestation object ends with the authenticator data.
            expect(hex(response.attestationObject).endsWith(hex(authenticatorData))).toBe(true);
            expect(vector.registrationSecret).toBe(`\npasskey: ${vector.registrationLine}\n`);
            expect(vector.registrationEntry).toBe(`passkeys/${RP_ID}/${passkey.userName}`);
        });
    });
});
