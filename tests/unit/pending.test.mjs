import { beforeEach, describe, expect, test, vi } from 'vitest';

describe('pending', () => {
    let pending;
    let stored;

    beforeEach(async () => {
        stored = {};
        browser.storage.session.get.mockImplementation((key) => Promise.resolve({ [key]: stored[key] }));
        browser.storage.session.set.mockImplementation((items) => {
            Object.assign(stored, items);
            return Promise.resolve();
        });
        vi.setSystemTime(new Date('2026-12-14T12:00:00Z'));
        pending = await import('../../web-extension/pending.js');
    });

    test('keeps a password per site', async () => {
        await pending.setPendingPassword('a.test', 'one');
        await pending.setPendingPassword('b.test', 'two');
        expect(await pending.getPendingPassword('a.test')).toEqual({ password: 'one', created: Date.now() });
        expect((await pending.getPendingPassword('b.test')).password).toBe('two');
        expect(await pending.getPendingPassword('c.test')).toBeUndefined();
    });

    test('writes only to session storage', async () => {
        await pending.setPendingPassword('a.test', 'one');
        expect(browser.storage.local.set).not.toHaveBeenCalled();
        expect(browser.storage.sync.set).not.toHaveBeenCalled();
    });

    test('clears one site', async () => {
        await pending.setPendingPassword('a.test', 'one');
        await pending.setPendingPassword('b.test', 'two');
        await pending.clearPendingPassword('a.test');
        expect(await pending.getPendingPassword('a.test')).toBeUndefined();
        expect((await pending.getPendingPassword('b.test')).password).toBe('two');
    });

    test('clearing a site without one writes nothing', async () => {
        await pending.clearPendingPassword('a.test');
        expect(browser.storage.session.set).not.toHaveBeenCalled();
    });

    test('forgets a password after a day', async () => {
        await pending.setPendingPassword('a.test', 'one');
        vi.setSystemTime(Date.now() + pending.PENDING_MAX_AGE_MS);
        expect(await pending.getPendingPassword('a.test')).toBeUndefined();
        expect(stored[pending.PENDING_KEY]).toEqual({});
    });
});
