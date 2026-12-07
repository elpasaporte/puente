'use strict';

// Runs in the world of the web page. Everything stays inside this function,
// so that the page sees no new globals.
(() => {
    function isArrayBuffer(value) {
        return Object.prototype.toString.call(value) === '[object ArrayBuffer]';
    }

    function isBufferSource(value) {
        return isArrayBuffer(value) || ArrayBuffer.isView(value);
    }

    function toBase64url(source) {
        const bytes = isArrayBuffer(source)
            ? new Uint8Array(source)
            : new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
        let binary = '';
        for (const byte of bytes) {
            binary += String.fromCharCode(byte);
        }
        return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function fromBase64url(text) {
        const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        return bytes.buffer;
    }

    // Converts options to their JSON form: binary values become base64url
    // strings, undefined values and functions are left out.
    function toJSONValue(value) {
        if (isBufferSource(value)) {
            return toBase64url(value);
        }
        if (Array.isArray(value)) {
            return value.map(toJSONValue);
        }
        if (value !== null && typeof value === 'object') {
            const result = {};
            for (const [key, item] of Object.entries(value)) {
                if (item !== undefined && typeof item !== 'function') {
                    result[key] = toJSONValue(item);
                }
            }
            return result;
        }
        return value;
    }

    // Throws for a value the browser would refuse with a TypeError, so that
    // the call is handed to the browser, which raises the correct error.
    function requireBufferSource(value) {
        if (!isBufferSource(value)) {
            throw new TypeError('Expected a BufferSource');
        }
    }

    // Web IDL converts a member of another type, e.g. a number to a
    // DOMString or a Set to a sequence. gopass-jsonapi does not, so options
    // with such members are handed to the browser too.
    function requireType(value, type) {
        if (value !== undefined && typeof value !== type) {
            throw new TypeError(`Expected a ${type}`);
        }
    }

    function requireString(value) {
        requireType(value, 'string');
    }

    function requireSequence(value, requireItem) {
        if (value === undefined) {
            return;
        }
        if (!Array.isArray(value)) {
            throw new TypeError('Expected a sequence');
        }
        for (const item of value) {
            requireItem(item);
        }
    }

    function requireCredentialDescriptors(descriptors) {
        requireSequence(descriptors, (descriptor) => {
            requireString(descriptor.type);
            requireBufferSource(descriptor.id);
            requireSequence(descriptor.transports, requireString);
        });
    }

    // Web IDL converts timeout to an unsigned long. An omitted timeout stays
    // omitted.
    function normalizeTimeout(json) {
        if (json.timeout !== undefined) {
            json.timeout = json.timeout >>> 0;
        }
        return json;
    }

    function creationOptionsToJSON(publicKey) {
        const { rp, user, authenticatorSelection } = publicKey;
        requireBufferSource(publicKey.challenge);
        requireBufferSource(user.id);
        requireString(user.name);
        requireString(user.displayName);
        requireString(rp?.id);
        requireString(rp?.name);
        requireSequence(publicKey.pubKeyCredParams, (param) => requireString(param.type));
        requireCredentialDescriptors(publicKey.excludeCredentials);
        requireString(authenticatorSelection?.authenticatorAttachment);
        requireString(authenticatorSelection?.residentKey);
        requireType(authenticatorSelection?.requireResidentKey, 'boolean');
        requireString(authenticatorSelection?.userVerification);
        requireSequence(publicKey.hints, requireString);
        requireString(publicKey.attestation);
        requireSequence(publicKey.attestationFormats, requireString);
        const json = normalizeTimeout(toJSONValue(publicKey));
        if (Array.isArray(json.pubKeyCredParams)) {
            // Web IDL converts alg to a long.
            json.pubKeyCredParams = json.pubKeyCredParams.map((param) => ({ ...param, alg: param.alg | 0 }));
        }
        return json;
    }

    function requestOptionsToJSON(publicKey) {
        requireBufferSource(publicKey.challenge);
        requireString(publicKey.rpId);
        requireCredentialDescriptors(publicKey.allowCredentials);
        requireString(publicKey.userVerification);
        requireSequence(publicKey.hints, requireString);
        return normalizeTimeout(toJSONValue(publicKey));
    }

    // Returns an object with the prototype of a native object and the given
    // values as its own properties. The prototype only has getters, so the
    // values can not be assigned.
    function withPrototype(prototype, values) {
        const descriptors = {};
        for (const [key, value] of Object.entries(values)) {
            descriptors[key] = { value, enumerable: true, configurable: true };
        }
        return Object.create(prototype, descriptors);
    }

    function attestationResponse(response) {
        return withPrototype(AuthenticatorAttestationResponse.prototype, {
            clientDataJSON: fromBase64url(response.clientDataJSON),
            attestationObject: fromBase64url(response.attestationObject),
            getTransports: () => [...(response.transports || [])],
            getAuthenticatorData: () => fromBase64url(response.authenticatorData),
            getPublicKey: () => (response.publicKey ? fromBase64url(response.publicKey) : null),
            getPublicKeyAlgorithm: () => response.publicKeyAlgorithm,
        });
    }

    function assertionResponse(response) {
        return withPrototype(AuthenticatorAssertionResponse.prototype, {
            clientDataJSON: fromBase64url(response.clientDataJSON),
            authenticatorData: fromBase64url(response.authenticatorData),
            signature: fromBase64url(response.signature),
            userHandle: response.userHandle ? fromBase64url(response.userHandle) : null,
        });
    }

    // Builds the PublicKeyCredential for the page from the JSON text of a
    // RegistrationResponseJSON (create) or an AuthenticationResponseJSON (get).
    function toPublicKeyCredential(kind, text) {
        const json = JSON.parse(text);
        return withPrototype(PublicKeyCredential.prototype, {
            id: json.id,
            rawId: fromBase64url(json.rawId),
            type: json.type,
            authenticatorAttachment: json.authenticatorAttachment ?? null,
            response: kind === 'create' ? attestationResponse(json.response) : assertionResponse(json.response),
            getClientExtensionResults: () => JSON.parse(text).clientExtensionResults ?? {},
            toJSON: () => JSON.parse(text),
        });
    }

    const OTHER_CREDENTIAL_TYPES = ['password', 'federated', 'identity', 'otp'];
    const HANDLED_MEDIATIONS = [undefined, 'optional', 'required'];

    // Only plain passkey calls go to gopass. Everything else, including
    // conditional mediation, stays with the browser.
    function shouldHandle(options) {
        return (
            options !== null &&
            typeof options === 'object' &&
            !!options.publicKey &&
            !OTHER_CREDENTIAL_TYPES.some((type) => options[type] !== undefined) &&
            HANDLED_MEDIATIONS.includes(options.mediation) &&
            !options.signal?.aborted
        );
    }

    // The page learns the name of the error, nothing else.
    function toError(name) {
        if (name === 'TypeError') {
            return new TypeError('The operation failed.');
        }
        return new DOMException('The operation either timed out or was not allowed.', name);
    }

    function intercept(kind, native, container, args) {
        const options = args[0];
        if (!shouldHandle(options)) {
            return native.apply(container, args);
        }
        let json;
        try {
            const publicKey = options.publicKey;
            json = JSON.stringify(
                kind === 'create' ? creationOptionsToJSON(publicKey) : requestOptionsToJSON(publicKey)
            );
        } catch (_) {
            // The browser raises the right error for options it can not read.
            return native.apply(container, args);
        }

        const id = crypto.randomUUID();
        const signal = options.signal;
        return new Promise((resolve, reject) => {
            const finish = () => {
                window.removeEventListener('message', onMessage);
                signal?.removeEventListener('abort', onAbort);
            };
            const onAbort = () => {
                finish();
                window.postMessage({ gopassbridge: 'passkey-cancel', id }, window.location.origin);
                reject(signal.reason);
            };
            const onMessage = (event) => {
                const data = event.data;
                if (event.source !== window || data?.gopassbridge !== 'passkey-response' || data.id !== id) {
                    return;
                }
                finish();
                try {
                    if (data.outcome === 'credential') {
                        resolve(toPublicKeyCredential(kind, data.credential));
                    } else if (data.outcome === 'error') {
                        reject(toError(data.name));
                    } else {
                        resolve(native.apply(container, args));
                    }
                } catch (error) {
                    reject(error);
                }
            };
            window.addEventListener('message', onMessage);
            signal?.addEventListener('abort', onAbort);
            window.postMessage({ gopassbridge: 'passkey-request', id, kind, options: json }, window.location.origin);
        });
    }

    // Replaces navigator.credentials.create() and get(). This runs before
    // any script of the page, so the native functions are the real ones.
    // A sandboxed document has an opaque origin that is not the origin of
    // its URL; its calls stay with the browser.
    function install() {
        if (
            !window.isSecureContext ||
            window.origin !== window.location.origin ||
            !navigator.credentials ||
            typeof PublicKeyCredential === 'undefined'
        ) {
            return false;
        }
        const prototype = CredentialsContainer.prototype;
        const nativeCreate = prototype.create;
        const nativeGet = prototype.get;
        prototype.create = function create(...args) {
            return intercept('create', nativeCreate, this, args);
        };
        prototype.get = function get(...args) {
            return intercept('get', nativeGet, this, args);
        };
        return true;
    }

    install();

    try {
        module.exports = {
            install,
            toBase64url,
            fromBase64url,
            toJSONValue,
            creationOptionsToJSON,
            requestOptionsToJSON,
            toPublicKeyCredential,
        };
    } catch (_) {}
})();
