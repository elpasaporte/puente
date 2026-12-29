import { beforeEach, describe, expect, test, vi } from 'vitest';

let showNotificationOnSettingMock;
let sendNativeAppMessageMock;
let urlDomainMock;

let executeOnSettingMock;
let getSettingsMock;
let isChromeMock;

let openURLMock;
let makeAbsoluteMock;
let getPopupUrlMock;
let initPasskeysMock;
let processPasskeyPickerMessageMock;
let background;

describe('background', () => {
    beforeEach(async () => {
        showNotificationOnSettingMock = vi.fn();
        vi.stubGlobal('showNotificationOnSetting', showNotificationOnSettingMock);

        sendNativeAppMessageMock = vi.fn();
        vi.stubGlobal('sendNativeAppMessage', sendNativeAppMessageMock);

        urlDomainMock = vi.fn(() => 'url.test');
        vi.stubGlobal('urlDomain', urlDomainMock);

        executeOnSettingMock = vi.fn();
        vi.stubGlobal('executeOnSetting', executeOnSettingMock);

        getSettingsMock = vi.fn().mockResolvedValue({ submitafterfill: false, fillotp: true });
        vi.stubGlobal('getSettings', getSettingsMock);

        isChromeMock = vi.fn();
        vi.stubGlobal('isChrome', isChromeMock);

        openURLMock = vi.fn();
        vi.stubGlobal('openURL', openURLMock);

        makeAbsoluteMock = vi.fn((string) => string);
        vi.stubGlobal('makeAbsolute', makeAbsoluteMock);

        getPopupUrlMock = vi.fn(() => 'http://localhost.test/');
        vi.stubGlobal('getPopupUrl', getPopupUrlMock);

        initPasskeysMock = vi.fn();
        vi.stubGlobal('initPasskeys', initPasskeysMock);

        processPasskeyPickerMessageMock = vi.fn(() => Promise.resolve('picker answer'));
        vi.stubGlobal('processPasskeyPickerMessage', processPasskeyPickerMessageMock);

        background = await import('../../web-extension/background.js');
    });

    describe('init', () => {
        beforeEach(() => {
            browser.runtime.onMessage.addListener.mockClear();
            browser.webRequest.onAuthRequired.addListener.mockClear();
        });

        test('registers message processors', () => {
            initPasskeysMock.mockClear();
            background.initBackground();

            expect(initPasskeysMock).toHaveBeenCalledTimes(1);

            expect(browser.runtime.onMessage.addListener).toHaveBeenCalledTimes(1);
            expect(browser.commands.onCommand.addListener).toHaveBeenCalledWith(background._onCommand);
            expect(browser.webRequest.onAuthRequired.addListener).toHaveBeenNthCalledWith(
                1,
                expect.any(Function),
                expect.any(Object),
                ['blocking']
            );
        });

        test('uses asyncBlocking for Chrome', () => {
            isChromeMock.mockReturnValue(true);

            background.initBackground();

            expect(browser.runtime.onMessage.addListener).toHaveBeenCalledTimes(1);
            expect(browser.webRequest.onAuthRequired.addListener).toHaveBeenNthCalledWith(
                1,
                expect.any(Function),
                expect.any(Object),
                ['asyncBlocking']
            );
        });
    });

    describe('processMessageAndCatch', () => {
        test('raises on content script messages', async () => {
            expect.assertions(2);
            const msg = 'Background script received unexpected message {} from content script or popup window.';
            try {
                await background.processMessageAndCatch({}, { tab: 42 });
            } catch (error) {
                expect(showNotificationOnSettingMock.mock.calls).toEqual([[msg]]);
                expect(error.message).toBe(msg);
            }
        });

        test.each(['PASSKEY_CANDIDATES', 'PASSKEY_SELECT', 'PASSKEY_FALLBACK'])(
            'passes %s from a tab to the passkey picker',
            async (type) => {
                const message = { type, request: 'r' };
                const url = 'chrome-extension://mock-id/passkey.html?request=r';

                await expect(background.processMessageAndCatch(message, { tab: { id: 1 }, url })).resolves.toBe(
                    'picker answer'
                );
                expect(processPasskeyPickerMessageMock).toHaveBeenCalledWith(message, url);
            }
        );

        test('raises on unknown message types', async () => {
            expect.assertions(2);
            const msg = `Background script received unexpected message {"type":"UNKNOWN"} from extension`;
            try {
                await background.processMessageAndCatch({ type: 'UNKNOWN' }, {});
            } catch (error) {
                expect(showNotificationOnSettingMock.mock.calls).toEqual([[msg]]);
                expect(error.message).toBe(msg);
            }
        });

        test('do not show notification if popup is shown', async () => {
            expect.assertions(1);
            browser.extension.getViews.mockReturnValueOnce({ length: 1 });
            try {
                await background.processMessageAndCatch({ type: 'UNKNOWN' }, {});
            } catch {
                expect(showNotificationOnSettingMock.mock.calls.length).toEqual(0);
            }
        });

        describe('message OPEN_TAB', () => {
            function openTabMessage() {
                return background.processMessageAndCatch({ type: 'OPEN_TAB', entry: 'some/entry' }, {});
            }

            beforeEach(() => {
                openURLMock.mockResolvedValue();
                sendNativeAppMessageMock.mockResolvedValue({
                    url: 'https://www.host.test',
                    username: 'username',
                    password: 'somepass',
                });
                browser.tabs.onUpdated = {
                    addListener: vi.fn((callback) => callback(42, { status: 'complete' })),
                    removeListener: vi.fn(),
                };
            });

            test('opens tab and immediately loads credentials if tab is loaded', async () => {
                openURLMock.mockResolvedValue({
                    id: 42,
                    status: 'complete',
                    url: 'http://www.host.test',
                });
                await openTabMessage();
                expect(browser.tabs.sendMessage.mock.calls).toEqual([
                    [42, { login: 'username', password: 'somepass', type: 'FILL_LOGIN_FIELDS' }],
                ]);
            });

            test('raises error if no url in entry', async () => {
                sendNativeAppMessageMock.mockResolvedValue({});
                expect.assertions(1);
                openURLMock.mockResolvedValue({ id: 42, status: 'complete' });
                try {
                    await openTabMessage();
                } catch (error) {
                    expect(error.message).toBe('__translated_noURLInEntry__');
                }
            });

            test('opens tab and loads credentials when tab is ready', async () => {
                openURLMock.mockResolvedValue({ id: 42, status: 'loading' });

                const promise = openTabMessage();
                vi.advanceTimersByTime(1000);
                await promise;

                expect(browser.tabs.sendMessage.mock.calls).toEqual([
                    [42, { login: 'username', password: 'somepass', type: 'FILL_LOGIN_FIELDS' }],
                ]);
            });

            test('raises error on timeout when waiting for new tab to be ready', async () => {
                sendNativeAppMessageMock.mockResolvedValue({ url: 'url.test' });
                expect.assertions(2);
                openURLMock.mockResolvedValue({ id: 42, status: 'loading' });

                browser.tabs.onUpdated.addListener = vi.fn(() => {
                    vi.advanceTimersByTime(11000);
                });

                try {
                    await openTabMessage();
                } catch (error) {
                    expect(browser.tabs.onUpdated.removeListener.mock.calls.length).toBe(1);
                    expect(error).toBe('Loading timed out');
                }
            });
        });

        describe('message LOGIN_TAB', () => {
            beforeEach(() => {
                sendNativeAppMessageMock.mockResolvedValue({ login: 'holla', password: 'waldfee' });
            });

            function loginTabMessage() {
                return background.processMessageAndCatch(
                    { type: 'LOGIN_TAB', entry: 'some/entry', tab: { id: 42, url: 'https://url.test' } },
                    {}
                );
            }

            test('raises if native app message response contains error', async () => {
                sendNativeAppMessageMock.mockResolvedValue({ error: 'some native app error' });
                expect.assertions(1);
                try {
                    await loginTabMessage();
                } catch (error) {
                    expect(error.message).toBe('some native app error');
                }
            });

            test('raises if username is equal to the domain message response contains error', async () => {
                sendNativeAppMessageMock.mockResolvedValue({ username: 'url.test', password: 'waldfee' });
                expect.assertions(1);
                try {
                    await loginTabMessage();
                } catch (error) {
                    expect(error.message).toBe('__translated_couldNotDetermineUsernameMessage__');
                }
            });

            test('sends browser tab fill login field message', async () => {
                await loginTabMessage();
                expect(browser.tabs.sendMessage.mock.calls).toEqual([
                    [42, { login: undefined, password: 'waldfee', type: 'FILL_LOGIN_FIELDS' }],
                ]);
            });

            test('sends browser tab submit after fill message if setting is on', async () => {
                getSettingsMock.mockResolvedValue({ submitafterfill: true });
                await expect(loginTabMessage()).resolves.toBeUndefined();
                expect(browser.tabs.sendMessage.mock.calls).toEqual([
                    [42, { login: undefined, password: 'waldfee', type: 'FILL_LOGIN_FIELDS' }],
                    [42, { type: 'TRY_LOGIN' }],
                ]);
                expect(sendNativeAppMessageMock).toHaveBeenCalledTimes(1);
            });

            test('fills the one-time code when the page asks for one', async () => {
                getSettingsMock.mockResolvedValue({ submitafterfill: true, fillotp: true });
                sendNativeAppMessageMock
                    .mockResolvedValueOnce({ username: 'holla', password: 'waldfee' })
                    .mockResolvedValueOnce({ current_totp: '123456' });
                browser.tabs.sendMessage.mockResolvedValueOnce({ otpField: true });
                await loginTabMessage();
                expect(sendNativeAppMessageMock).toHaveBeenLastCalledWith({ type: 'getData', entry: 'some/entry' });
                expect(browser.tabs.sendMessage.mock.calls.slice(1)).toEqual([
                    [42, { type: 'FILL_OTP_FIELD', code: '123456' }],
                    [42, { type: 'TRY_LOGIN' }],
                ]);
            });

            test('fills no code when the entry has none', async () => {
                sendNativeAppMessageMock
                    .mockResolvedValueOnce({ username: 'holla', password: 'waldfee' })
                    .mockResolvedValueOnce({ url: 'https://url.test' });
                browser.tabs.sendMessage.mockResolvedValueOnce({ otpField: true });
                await loginTabMessage();
                expect(browser.tabs.sendMessage).toHaveBeenCalledTimes(1);
            });

            test('reads no other field when the option is off', async () => {
                getSettingsMock.mockResolvedValue({ submitafterfill: false, fillotp: false });
                browser.tabs.sendMessage.mockResolvedValueOnce({ otpField: true });
                await loginTabMessage();
                expect(sendNativeAppMessageMock).toHaveBeenCalledTimes(1);
            });

            test('raises when the other fields cannot be read', async () => {
                sendNativeAppMessageMock
                    .mockResolvedValueOnce({ username: 'holla', password: 'waldfee' })
                    .mockResolvedValueOnce({ error: 'no key' });
                browser.tabs.sendMessage.mockResolvedValueOnce({ otpField: true });
                await expect(loginTabMessage()).rejects.toThrow('no key');
            });

            test('answers how to sign in to an entry without a password, without submitting', async () => {
                getSettingsMock.mockResolvedValue({ submitafterfill: true, fillotp: true });
                sendNativeAppMessageMock
                    .mockResolvedValueOnce({ username: 'me@mail.test', password: '' })
                    .mockResolvedValueOnce({ 'login-method': ' Google ' });
                await expect(loginTabMessage()).resolves.toEqual({ loginMethod: 'Google' });
                expect(browser.tabs.sendMessage).toHaveBeenCalledTimes(1);
            });

            test('keeps a login method it does not know as it is written', async () => {
                sendNativeAppMessageMock
                    .mockResolvedValueOnce({ username: 'me@mail.test', password: '' })
                    .mockResolvedValueOnce({ 'login-method': 'Okta' });
                await expect(loginTabMessage()).resolves.toEqual({ loginMethod: 'Okta' });
            });

            test('submits an entry without a password and without a login method', async () => {
                getSettingsMock.mockResolvedValue({ submitafterfill: true });
                sendNativeAppMessageMock
                    .mockResolvedValueOnce({ username: 'me@mail.test', password: '' })
                    .mockResolvedValueOnce({});
                await expect(loginTabMessage()).resolves.toBeUndefined();
                expect(browser.tabs.sendMessage).toHaveBeenLastCalledWith(42, { type: 'TRY_LOGIN' });
            });
        });

        describe('the fill-login command', () => {
            beforeEach(() => {
                browser.tabs.query.mockResolvedValue([{ id: 42, url: 'https://url.test/login' }]);
            });

            test('ignores other commands', async () => {
                await background._onCommand('other');
                expect(browser.tabs.query).not.toHaveBeenCalled();
            });

            test('does nothing on a page that is not a website', async () => {
                browser.tabs.query.mockResolvedValue([{ id: 42, url: 'chrome://newtab/' }]);
                await background._onCommand('fill-login');
                expect(sendNativeAppMessageMock).not.toHaveBeenCalled();
            });

            test('does nothing without an active tab', async () => {
                browser.tabs.query.mockResolvedValue([]);
                await background._onCommand('fill-login');
                expect(sendNativeAppMessageMock).not.toHaveBeenCalled();
            });

            test('fills the only entry of the site', async () => {
                sendNativeAppMessageMock
                    .mockResolvedValueOnce(['some/entry'])
                    .mockResolvedValueOnce({ username: 'holla', password: 'waldfee' });
                await background._onCommand('fill-login');
                expect(sendNativeAppMessageMock.mock.calls).toEqual([
                    [{ type: 'queryHost', host: 'url.test' }],
                    [{ type: 'getLogin', entry: 'some/entry' }],
                ]);
                expect(browser.tabs.sendMessage).toHaveBeenCalledWith(42, {
                    type: 'FILL_LOGIN_FIELDS',
                    login: 'holla',
                    password: 'waldfee',
                });
                expect(showNotificationOnSettingMock).not.toHaveBeenCalled();
            });

            test('says how to sign in to an entry without a password', async () => {
                sendNativeAppMessageMock
                    .mockResolvedValueOnce(['some/entry'])
                    .mockResolvedValueOnce({ username: 'holla', password: '' })
                    .mockResolvedValueOnce({ 'login-method': 'github' });
                await background._onCommand('fill-login');
                expect(browser.i18n.getMessage).toHaveBeenCalledWith('signInWithMessage', ['GitHub']);
                expect(showNotificationOnSettingMock).toHaveBeenCalledWith('__translated_signInWithMessage__');
            });

            test.each([[[]], [['a/one', 'b/two']]])('opens the popup for %j', async (entries) => {
                sendNativeAppMessageMock.mockResolvedValueOnce(entries);
                await background._onCommand('fill-login');
                expect(browser.action.openPopup).toHaveBeenCalled();
            });

            test('opens the popup through browserAction in Firefox', async () => {
                const openPopup = vi.fn().mockResolvedValue();
                browser.action = undefined;
                browser.browserAction = { openPopup };
                sendNativeAppMessageMock.mockResolvedValueOnce([]);
                await background._onCommand('fill-login');
                expect(openPopup).toHaveBeenCalled();
            });

            test('shows an error of the host as a notification', async () => {
                sendNativeAppMessageMock.mockResolvedValueOnce({ error: 'host failed' });
                await background._onCommand('fill-login');
                expect(showNotificationOnSettingMock).toHaveBeenCalledWith('host failed');
            });
        });
    });

    describe('onAuthRequired', () => {
        const authUrl = 'https://example.test';
        const validAuthPopupUrl = `http://localhost.test/?authUrl=${encodeURIComponent(authUrl)}`;
        const invalidAuthPopupUrl = `http://evil.invalid/?authUrl=${encodeURIComponent(authUrl)}`;

        let onAuthRequiredCallback, windowCreatePromise;

        beforeEach(() => {
            vi.spyOn(console, 'warn').mockImplementation(() => {});

            executeOnSettingMock.mockImplementation((_, enabled) => enabled());
            windowCreatePromise = Promise.resolve({ id: 42 });
            browser.windows = {
                create: vi.fn(() => windowCreatePromise),
                onRemoved: { addListener: vi.fn(), removeListener: vi.fn() },
            };
            onAuthRequiredCallback = browser.webRequest.onAuthRequired.addListener.mock.calls[0][0];
            sendNativeAppMessageMock.mockResolvedValue({ username: 'url.test', password: 'waldfee' });
        });

        test('opens auth popup and resolves auth request successfully with login credentials', async () => {
            const authRequiredPromise = onAuthRequiredCallback({ url: authUrl });

            await windowCreatePromise;
            const processMessagePromise = background.processMessageAndCatch(
                { type: 'LOGIN_TAB', entry: 'some/entry' },
                { tab: {}, url: validAuthPopupUrl }
            );

            const [authRequiredResult, _] = await Promise.all([authRequiredPromise, processMessagePromise]);
            expect(browser.windows.create.mock.calls.length).toBe(1);
            expect(browser.windows.onRemoved.addListener.mock.calls).toEqual(
                browser.windows.onRemoved.removeListener.mock.calls
            );
            expect(sendNativeAppMessageMock.mock.calls).toEqual([[{ type: 'getLogin', entry: 'some/entry' }]]);
            expect(showNotificationOnSettingMock.mock.calls.length).toEqual(0);
            expect(authRequiredResult).toEqual({
                authCredentials: { username: 'url.test', password: 'waldfee' },
            });
        });

        test('opens auth popup but when popup is closed falls back to browser auth dialog', async () => {
            const authRequiredPromise = onAuthRequiredCallback({ url: authUrl });

            await windowCreatePromise;
            browser.windows.onRemoved.addListener.mock.calls[0][0](42);

            const authRequiredResult = await authRequiredPromise;
            expect(browser.windows.create.mock.calls.length).toBe(1);
            expect(browser.windows.onRemoved.addListener.mock.calls).toEqual(
                browser.windows.onRemoved.removeListener.mock.calls
            );
            expect(sendNativeAppMessageMock.mock.calls.length).toBe(0);
            expect(showNotificationOnSettingMock.mock.calls.length).toEqual(0);
            expect(authRequiredResult).toEqual({ cancel: false });
        });

        test('opens auth popup but does not resolve auth request after native app error', async () => {
            expect.assertions(6);

            sendNativeAppMessageMock.mockResolvedValueOnce({ error: 'native app broken' });

            const authRequiredPromise = onAuthRequiredCallback({ url: authUrl });

            await windowCreatePromise;
            const processMessagePromise = background.processMessageAndCatch(
                { type: 'LOGIN_TAB', entry: 'some/entry' },
                { tab: {}, url: validAuthPopupUrl }
            );

            try {
                await Promise.all([authRequiredPromise, processMessagePromise]);
            } catch (processMessageError) {
                expect(browser.windows.create.mock.calls.length).toBe(1);
                expect(browser.windows.onRemoved.addListener.mock.calls.length).toBe(1);
                expect(browser.windows.onRemoved.removeListener.mock.calls.length).toBe(0); // popup still open
                expect(sendNativeAppMessageMock.mock.calls).toEqual([[{ type: 'getLogin', entry: 'some/entry' }]]);
                expect(showNotificationOnSettingMock.mock.calls.length).toEqual(0);
                expect(processMessageError.message).toEqual('native app broken');

                await background.processMessageAndCatch(
                    // Cleanup remaining popup
                    { type: 'LOGIN_TAB', entry: 'some/entry' },
                    { tab: {}, url: validAuthPopupUrl }
                );
            }
        });

        test('opens auth popup but does not resolve auth request after URL mismatch', async () => {
            const authRequiredPromise = onAuthRequiredCallback({ url: authUrl });

            await windowCreatePromise;
            await background.processMessageAndCatch(
                { type: 'LOGIN_TAB', entry: 'some/entry' },
                { tab: {}, url: invalidAuthPopupUrl }
            );

            expect(browser.windows.create.mock.calls.length).toBe(1);
            expect(browser.windows.onRemoved.addListener.mock.calls.length).toBe(1);
            expect(browser.windows.onRemoved.removeListener.mock.calls.length).toBe(0); // popup still open
            expect(sendNativeAppMessageMock.mock.calls.length).toBe(1);
            expect(showNotificationOnSettingMock.mock.calls.length).toEqual(0);
            expect(global.console.warn.mock.calls).toEqual([
                ['Could not resolve auth request due to URL mismatch', validAuthPopupUrl, invalidAuthPopupUrl],
            ]);

            const cleanupPopupPromise = background.processMessageAndCatch(
                { type: 'LOGIN_TAB', entry: 'some/entry' },
                { tab: {}, url: validAuthPopupUrl }
            );
            await Promise.all([authRequiredPromise, cleanupPopupPromise]);
        });

        test('does not open auth popup when setting is disabled', async () => {
            executeOnSettingMock.mockImplementation((_, __, disabled) => disabled());

            const authRequiredResult = await onAuthRequiredCallback({ url: authUrl });
            expect(browser.windows.create.mock.calls.length).toBe(0);
            expect(browser.windows.onRemoved.addListener.mock.calls.length).toBe(0);
            expect(browser.windows.onRemoved.removeListener.mock.calls.length).toBe(0);
            expect(sendNativeAppMessageMock.mock.calls.length).toBe(0);
            expect(authRequiredResult).toEqual({});
            expect(showNotificationOnSettingMock.mock.calls.length).toEqual(0);
        });

        test('does not open multiple auth popups at the same time', async () => {
            const firstAuthRequiredPromise = onAuthRequiredCallback({ url: authUrl });
            await windowCreatePromise;
            const secondAuthRequiredPromise = onAuthRequiredCallback({ url: authUrl });
            const processMessagePromise = background.processMessageAndCatch(
                { type: 'LOGIN_TAB', entry: 'some/entry' },
                { tab: {}, url: validAuthPopupUrl }
            );

            const [firstAuthRequiredResult, secondAuthRequiredResult, _] = await Promise.all([
                firstAuthRequiredPromise,
                secondAuthRequiredPromise,
                processMessagePromise,
            ]);
            expect(browser.windows.create.mock.calls.length).toBe(1);
            expect(browser.windows.onRemoved.addListener.mock.calls).toEqual(
                browser.windows.onRemoved.removeListener.mock.calls
            );
            expect(sendNativeAppMessageMock.mock.calls).toEqual([[{ type: 'getLogin', entry: 'some/entry' }]]);
            expect(firstAuthRequiredResult).toEqual({
                authCredentials: { username: 'url.test', password: 'waldfee' },
            });
            expect(secondAuthRequiredResult).toEqual({});
            expect(showNotificationOnSettingMock.mock.calls).toEqual([
                ['__translated_cannotHandleMultipleAuthRequests__'],
            ]);
        });

        test('does not resolve auth request when no request is pending', async () => {
            const url = validAuthPopupUrl;
            const processMessagePromise = background.processMessageAndCatch(
                { type: 'LOGIN_TAB', entry: 'some/entry' },
                { tab: {}, url }
            );

            await processMessagePromise;
            expect(browser.windows.create.mock.calls.length).toBe(0);
            expect(browser.windows.onRemoved.addListener.mock.calls.length).toBe(0);
            expect(browser.windows.onRemoved.removeListener.mock.calls.length).toBe(0);
            expect(sendNativeAppMessageMock.mock.calls).toEqual([[{ type: 'getLogin', entry: 'some/entry' }]]);
            expect(showNotificationOnSettingMock.mock.calls.length).toEqual(0);
            expect(global.console.warn.mock.calls).toEqual([
                ['Tried to resolve auth request, but no auth request is currently pending.', url],
            ]);
        });

        test('ignores unrelated popup close', async () => {
            executeOnSettingMock.mockImplementation((_, enabled) => enabled());

            browser.windows.create = vi.fn().mockResolvedValue({ id: 100 });

            const onAuth = browser.webRequest.onAuthRequired.addListener.mock.calls[0][0];
            onAuth({ url: 'https://example.test' }, () => {});

            await vi.runAllTimersAsync();

            const onPopupClose = browser.windows.onRemoved.addListener.mock.calls[0][0];

            // Wrong ID
            onPopupClose(999);
            expect(browser.windows.onRemoved.removeListener).not.toHaveBeenCalled();

            // Correct ID
            onPopupClose(100);
            expect(browser.windows.onRemoved.removeListener).toHaveBeenCalled();
        });
    });

    describe('_waitForTabLoaded', () => {
        test('resolves if tab is already complete', async () => {
            sendNativeAppMessageMock.mockResolvedValue({ url: 'http://url.test' });
            openURLMock.mockResolvedValue({ id: 42, status: 'complete', url: 'http://url.test' });
            await background.processMessageAndCatch({ type: 'OPEN_TAB', entry: 'some/entry' }, {});
        });

        test('ignores unrelated tab updates', async () => {
            openURLMock.mockResolvedValue({ id: 42, status: 'loading' });
            sendNativeAppMessageMock.mockResolvedValue({ url: 'http://url.test' });

            const promise = background.processMessageAndCatch({ type: 'OPEN_TAB', entry: 'some/entry' }, {});

            await vi.advanceTimersByTimeAsync(0);

            const listener = browser.tabs.onUpdated.addListener.mock.calls[0][0];

            // Advance timer slightly (not exceeding timeout)
            vi.advanceTimersByTime(100);

            // Call listener with wrong tab ID
            listener(999, { status: 'complete' });

            // Call listener with right tab ID but wrong status
            listener(42, { status: 'loading' });

            // Call listener with matching args
            listener(42, { status: 'complete' });

            return promise;
        });
    });

    describe('Manifest V2 compatibility', () => {
        test('checks for popup presence when getViews exists', async () => {
            expect.assertions(2);
            const msg = 'Background script received unexpected message {"type":"UNKNOWN"} from extension';
            try {
                await background.processMessageAndCatch({ type: 'UNKNOWN' }, {});
            } catch (_e) {
                expect(showNotificationOnSettingMock).toHaveBeenCalledWith(msg);
                expect(browser.extension.getViews).toHaveBeenCalledWith({ type: 'popup' });
            }
        });

        test('falls back to notification if getViews missing', async () => {
            expect.assertions(1);
            delete browser.extension.getViews;
            try {
                await background.processMessageAndCatch({ type: 'UNKNOWN' }, {});
            } catch (_e) {
                expect(showNotificationOnSettingMock).toHaveBeenCalledTimes(0);
            }
        });
    });
});
