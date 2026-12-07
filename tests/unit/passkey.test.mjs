import fs from 'node:fs';
import path from 'node:path';

import { beforeEach, describe, expect, test, vi } from 'vitest';

let picker;

const answer = {
    origin: 'https://login.example.com',
    candidates: [
        { id: 'AQID', entry: 'passkeys/example.com/alice', user_name: 'alice', user_display_name: 'Alice' },
        { id: 'BAU', entry: 'passkeys/example.com/bob', user_name: 'bob', user_display_name: 'bob' },
        { id: 'Bgc', entry: 'passkeys/example.com/anonymous', user_name: '', user_display_name: '' },
    ],
};

function accountButtons() {
    return [...document.querySelectorAll('#passkey_accounts button')];
}

beforeEach(async () => {
    document.body.innerHTML = fs.readFileSync(
        path.join(import.meta.dirname, '../../web-extension/passkey.html'),
        'utf8'
    );
    window.history.replaceState(null, '', '/passkey.html?request=r1');
    vi.stubGlobal('logError', vi.fn());
    vi.stubGlobal(
        'createButtonWithCallback',
        vi.fn((attributes, callback) => {
            const button = document.createElement('button');
            Object.assign(button, attributes);
            button.addEventListener('click', callback);
            return button;
        })
    );
    browser.runtime.sendMessage.mockImplementation((message) =>
        Promise.resolve(message.type === 'PASSKEY_CANDIDATES' ? answer : undefined)
    );
    picker = await import('gopassbridge/web-extension/passkey.js');
});

describe('initPasskeyPicker', () => {
    test('asks for the candidates of its request', async () => {
        await picker.initPasskeyPicker();

        expect(browser.runtime.sendMessage).toHaveBeenCalledWith({ type: 'PASSKEY_CANDIDATES', request: 'r1' });
    });

    test('shows the site and one button per account', async () => {
        await picker.initPasskeyPicker();

        expect(document.getElementById('passkey_origin').textContent).toBe('https://login.example.com');
        expect(accountButtons().map((button) => [button.textContent, button.title])).toEqual([
            ['Alice (alice)', 'passkeys/example.com/alice'],
            ['bob', 'passkeys/example.com/bob'],
            ['passkeys/example.com/anonymous', 'passkeys/example.com/anonymous'],
        ]);
    });

    test('selects the passkey of a button', async () => {
        await picker.initPasskeyPicker();
        accountButtons()[1].click();

        expect(browser.runtime.sendMessage).toHaveBeenLastCalledWith({
            type: 'PASSKEY_SELECT',
            credentialId: 'BAU',
            request: 'r1',
        });
    });

    test('hands the request to the browser', async () => {
        await picker.initPasskeyPicker();
        document.getElementById('passkey_fallback').click();

        expect(browser.runtime.sendMessage).toHaveBeenLastCalledWith({ type: 'PASSKEY_FALLBACK', request: 'r1' });
    });

    test('shows nothing if the request is gone', async () => {
        const error = new Error('No passkey request is waiting for this window.');
        browser.runtime.sendMessage.mockRejectedValue(error);
        await picker.initPasskeyPicker();

        expect(logError).toHaveBeenCalledWith(error);
        expect(accountButtons()).toEqual([]);
    });

    test('runs on load', async () => {
        window.dispatchEvent(new Event('load'));
        await vi.advanceTimersByTimeAsync(0);

        expect(accountButtons()).not.toEqual([]);
    });
});
