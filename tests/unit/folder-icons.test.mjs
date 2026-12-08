import { beforeEach, describe, expect, test, vi } from 'vitest';

describe('folder icons', () => {
    let icons;

    const lucide = { version: '1.47.0', icons: { cloud: 'M1 2h3', wifi: 'M5 6v7' } };

    beforeEach(async () => {
        vi.stubGlobal('sendNativeAppMessage', vi.fn());
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: () => Promise.resolve(lucide) }));
        icons = await import('../../web-extension/folder-icons.js');
    });

    test('draws the icon and the colour of the top-level folder', async () => {
        sendNativeAppMessage.mockResolvedValue({ folders: { aws: { icon: 'cloud', color: 'orange' } } });
        await icons.loadFolderIcons();

        expect(sendNativeAppMessage).toHaveBeenCalledWith({ type: 'getIcons' });
        expect(fetch).toHaveBeenCalledWith('chrome-extension://mock-id/vendor/lucide.json');
        const svg = icons.folderIconFor('aws/console/root');
        expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
        expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
        expect(svg.getAttribute('aria-hidden')).toBe('true');
        expect([...svg.classList]).toEqual(['folder-icon', 'folder-icon-orange']);
        expect(svg.firstChild.getAttribute('d')).toBe('M1 2h3');
    });

    test('draws a plain folder without a colour', () => {
        const svg = icons.plainFolderIcon();
        expect([...svg.classList]).toEqual(['folder-icon']);
        expect(svg.firstChild.getAttribute('d')).toMatch(/^M20 20a2/);
    });

    test('asks the host only once', async () => {
        sendNativeAppMessage.mockResolvedValue({ folders: {} });
        await icons.loadFolderIcons();
        await icons.loadFolderIcons();
        expect(sendNativeAppMessage).toHaveBeenCalledTimes(1);
    });

    test('keeps the default colour for an unknown one', async () => {
        sendNativeAppMessage.mockResolvedValue({ folders: { wifi: { icon: 'wifi', color: 'teal' } } });
        await icons.loadFolderIcons();
        expect([...icons.folderIconFor('wifi/home').classList]).toEqual(['folder-icon']);
    });

    test('gives no icon for a folder without one, or an icon Lucide lacks', async () => {
        sendNativeAppMessage.mockResolvedValue({
            folders: { aws: { icon: 'no-such-icon' }, proto: { icon: 'toString' } },
        });
        await icons.loadFolderIcons();
        expect(icons.folderIconFor('aws/root')).toBeNull();
        expect(icons.folderIconFor('proto/x')).toBeNull();
        expect(icons.folderIconFor('constructor/x')).toBeNull();
        expect(icons.folderIconFor('bank/x')).toBeNull();
    });

    test('loads no glyphs when the store has no icons', async () => {
        sendNativeAppMessage.mockResolvedValue({ folders: {} });
        await icons.loadFolderIcons();
        expect(fetch).not.toHaveBeenCalled();
        expect(icons.folderIconFor('aws/root')).toBeNull();
    });

    test('shows no icons with gopass-jsonapi, which has no getIcons', async () => {
        sendNativeAppMessage.mockResolvedValue({ error: 'unknown message of type getIcons' });
        await icons.loadFolderIcons();
        expect(fetch).not.toHaveBeenCalled();
        expect(icons.folderIconFor('aws/root')).toBeNull();
    });

    test('shows no icons when the host fails', async () => {
        sendNativeAppMessage.mockRejectedValue(new Error('Native host has exited'));
        await expect(icons.loadFolderIcons()).resolves.toBeUndefined();
        expect(icons.folderIconFor('aws/root')).toBeNull();
    });
});
