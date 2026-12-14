import fs from 'node:fs';
import path from 'node:path';

import { beforeEach, describe, expect, test, vi } from 'vitest';

const SETTINGS = { defaultpasswordlength: '24', defaultpassphrasewords: '6', generatepassphrase: false };

describe('create', () => {
    let create;

    const element = (id) => document.getElementById(id);

    beforeEach(async () => {
        vi.stubGlobal('armSpinnerTimeout', vi.fn());
        vi.stubGlobal('sendNativeAppMessage', vi.fn());
        vi.stubGlobal('getSettings', vi.fn());
        global.getSettings.mockResolvedValue({ appendlogintoname: true });
        vi.stubGlobal('switchToSearch', vi.fn());
        vi.stubGlobal('setStatusText', vi.fn());
        vi.stubGlobal(
            'urlDomain',
            vi.fn(() => 'domain.test')
        );
        vi.stubGlobal('searchHost', vi.fn());
        vi.stubGlobal('logAndDisplayError', vi.fn());
        vi.stubGlobal('copyToClipboard', vi.fn());
        vi.stubGlobal('currentPageUrl', 'http://domain.test');
        vi.stubGlobal('currentTabId', 7);
        vi.stubGlobal('searchTerm', '');
        vi.stubGlobal(
            'generateCharacters',
            vi.fn(() => 'Abc1!xyz')
        );
        vi.stubGlobal('generatePassphrase', vi.fn().mockResolvedValue('one-two-three'));
        vi.stubGlobal(
            'characterBits',
            vi.fn(() => 52.4)
        );
        vi.stubGlobal(
            'passphraseBits',
            vi.fn(() => 38.8)
        );
        vi.stubGlobal('getPendingPassword', vi.fn().mockResolvedValue(undefined));
        vi.stubGlobal('setPendingPassword', vi.fn().mockResolvedValue());
        vi.stubGlobal('clearPendingPassword', vi.fn().mockResolvedValue());

        document.body.innerHTML = fs.readFileSync(
            path.join(import.meta.dirname, '../../web-extension/gopassbridge.html'),
            'utf8'
        );
        create = await import('../../web-extension/create.js');
    });

    test('doAbort switches to search', () => {
        create.onDoAbort();
        expect(global.switchToSearch).toHaveBeenCalledTimes(1);
    });

    describe('resetGenerator', () => {
        test('sets the character defaults', async () => {
            await create.resetGenerator(SETTINGS);
            expect(element('create_passphrase').checked).toBe(false);
            expect(element('create_generate_length').value).toBe('24');
            expect(element('create_generate_length_label').textContent).toBe(
                '__translated_createGenerateLengthLabel__'
            );
            expect(element('create_use_symbols').disabled).toBe(false);
            expect(element('create_password').value).toBe('');
            expect(element('create_discard').style.display).toBe('none');
        });

        test('sets the passphrase defaults', async () => {
            await create.resetGenerator({ ...SETTINGS, generatepassphrase: true });
            expect(element('create_passphrase').checked).toBe(true);
            expect(element('create_generate_length').value).toBe('6');
            expect(element('create_generate_length_label').textContent).toBe(
                '__translated_createPassphraseWordsLabel__'
            );
            expect(element('create_use_symbols').disabled).toBe(true);
        });

        test('shows the pending password of the site', async () => {
            global.getPendingPassword.mockResolvedValue({ password: 'kept', created: 0 });
            await create.resetGenerator(SETTINGS);
            expect(global.getPendingPassword.mock.calls).toEqual([['domain.test']]);
            expect(element('create_password').value).toBe('kept');
            expect(element('create_discard').style.display).toBe('block');
            expect(element('create_status').textContent).toBe('__translated_createPendingRestoredMessage__');
        });
    });

    test('onPassphraseChange switches the count between length and words', async () => {
        await create.resetGenerator(SETTINGS);
        create.onPassphraseChange({ target: { checked: true } });
        expect(element('create_generate_length').value).toBe('6');
        create.onPassphraseChange({ target: { checked: false } });
        expect(element('create_generate_length').value).toBe('24');
    });

    describe('onGenerate', () => {
        beforeEach(() => create.resetGenerator(SETTINGS));

        test('makes a character password and keeps it', async () => {
            await create.onGenerate();
            expect(global.generateCharacters.mock.calls).toEqual([[24, true]]);
            expect(element('create_password').value).toBe('Abc1!xyz');
            expect(element('create_strength').textContent).toBe('__translated_createStrengthText__');
            expect(global.i18n.getMessage).toHaveBeenCalledWith('createStrengthText', ['52']);
            expect(global.setPendingPassword.mock.calls).toEqual([['domain.test', 'Abc1!xyz']]);
        });

        test('makes a passphrase', async () => {
            element('create_passphrase').checked = true;
            create.onPassphraseChange({ target: element('create_passphrase') });
            await create.onGenerate();
            expect(global.generatePassphrase.mock.calls).toEqual([[6]]);
            expect(element('create_password').value).toBe('one-two-three');
            expect(global.i18n.getMessage).toHaveBeenCalledWith('createStrengthText', ['39']);
        });

        test('shows why it could not', async () => {
            global.generateCharacters.mockImplementation(() => {
                throw new Error('too short');
            });
            await create.onGenerate();
            expect(element('create_status').textContent).toBe('too short');
            expect(global.setPendingPassword).not.toHaveBeenCalled();
        });
    });

    describe('onCopy', () => {
        test('copies the password', () => {
            element('create_password').value = 'secret';
            create.onCopy();
            expect(global.copyToClipboard.mock.calls).toEqual([['secret']]);
            expect(element('create_status').textContent).toBe('__translated_createCopiedMessage__');
        });

        test('does nothing without a password', () => {
            create.onCopy();
            expect(global.copyToClipboard).not.toHaveBeenCalled();
        });
    });

    describe('onFill', () => {
        test('sends the password to the page', async () => {
            browser.tabs.sendMessage.mockResolvedValue({ filled: 2 });
            element('create_password').value = 'secret';
            await create.onFill();
            expect(browser.tabs.sendMessage.mock.calls).toEqual([
                [7, { type: 'FILL_NEW_PASSWORD', password: 'secret' }],
            ]);
            expect(element('create_status').textContent).toBe('__translated_createFilledMessage__');
        });

        test('says when the page has no field', async () => {
            browser.tabs.sendMessage.mockResolvedValue({ filled: 0 });
            element('create_password').value = 'secret';
            await create.onFill();
            expect(element('create_status').textContent).toBe('__translated_createNoPasswordFieldMessage__');
        });

        test('shows an error from the page', async () => {
            browser.tabs.sendMessage.mockRejectedValue(new Error('no content script'));
            element('create_password').value = 'secret';
            await create.onFill();
            expect(element('create_status').textContent).toBe('no content script');
        });

        test('does nothing without a password', async () => {
            await create.onFill();
            expect(browser.tabs.sendMessage).not.toHaveBeenCalled();
        });
    });

    test('onDiscard forgets the pending password', async () => {
        element('create_password').value = 'secret';
        await create.onDiscard();
        expect(element('create_password').value).toBe('');
        expect(global.clearPendingPassword.mock.calls).toEqual([['domain.test']]);
    });

    describe('onDoCreate', () => {
        let mockEvent;

        beforeEach(async () => {
            await create.resetGenerator(SETTINGS);
            mockEvent = { preventDefault: vi.fn() };
            global.sendNativeAppMessage.mockResolvedValue({});
        });

        test('sends the typed password, never asks gopass to generate', async () => {
            element('create_password').value = 'typed';
            await create.onDoCreate(mockEvent);
            expect(mockEvent.preventDefault).toHaveBeenCalledTimes(1);
            expect(global.armSpinnerTimeout).toHaveBeenCalledTimes(1);
            expect(global.generateCharacters).not.toHaveBeenCalled();
            expect(global.sendNativeAppMessage.mock.calls).toEqual([
                [
                    {
                        entry_name: '/',
                        generate: false,
                        length: 5,
                        login: '',
                        password: 'typed',
                        type: 'create',
                        use_symbols: true,
                    },
                ],
            ]);
        });

        test('generates and keeps a password when none is there', async () => {
            vi.stubGlobal('getSettings', vi.fn().mockResolvedValue({ appendlogintoname: false }));
            await create.onDoCreate(mockEvent);
            expect(global.setPendingPassword.mock.calls).toEqual([['domain.test', 'Abc1!xyz']]);
            expect(global.sendNativeAppMessage.mock.lastCall[0]).toMatchObject({
                entry_name: '',
                password: 'Abc1!xyz',
                generate: false,
            });
        });

        test('shows a failed generation', async () => {
            global.generateCharacters.mockImplementation(() => {
                throw new Error('too short');
            });
            await create.onDoCreate(mockEvent);
            expect(global.sendNativeAppMessage).not.toHaveBeenCalled();
            expect(global.logAndDisplayError.mock.calls).toEqual([[new Error('too short')]]);
        });

        test('starts query after successful finishing', async () => {
            element('create_password').value = 'typed';
            await create.onDoCreate(mockEvent);
            expect(global.searchHost).toHaveBeenCalledTimes(1);
        });
    });

    describe('onCreateResult', () => {
        test('clears the pending password and searches', async () => {
            await create.onCreateResult({});
            expect(global.switchToSearch).toHaveBeenCalledTimes(1);
            expect(global.clearPendingPassword.mock.calls).toEqual([['domain.test']]);
            expect(global.searchHost.mock.calls).toEqual([['domain.test']]);
            expect(global.setStatusText).not.toHaveBeenCalled();
        });

        test('keeps the pending password on an error', async () => {
            await create.onCreateResult({ error: 'some error' });
            expect(global.switchToSearch).toHaveBeenCalledTimes(1);
            expect(global.clearPendingPassword).not.toHaveBeenCalled();
            expect(global.searchHost).not.toHaveBeenCalled();
            expect(global.setStatusText.mock.calls).toEqual([['some error']]);
        });
    });

    test.each([
        'create_docreate',
        'create_doabort',
        'create_generate',
        'create_copy',
        'create_fill',
        'create_discard',
    ])('initCreate registers a click handler on %s', (id) => {
        vi.spyOn(element(id), 'addEventListener');
        create.initCreate();
        expect(element(id).addEventListener).toHaveBeenCalledWith('click', expect.any(Function));
    });

    test('initCreate registers a change handler on create_passphrase', () => {
        vi.spyOn(element('create_passphrase'), 'addEventListener');
        create.initCreate();
        expect(element('create_passphrase').addEventListener).toHaveBeenCalledWith('change', create.onPassphraseChange);
    });
});
