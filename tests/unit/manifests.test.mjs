import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'vitest';

// The glass design needs its own tab and no browser form styles on top of it.
const manifests = ['chrome-manifest.json', 'chrome-manifest-dev.json', 'firefox-manifest.json'];

function read(name) {
    return JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../../manifests', name), 'utf8'));
}

describe.each(manifests)('%s', (name) => {
    const manifest = read(name);
    const action = manifest.action ?? manifest.browser_action;

    test('opens the settings page in its own tab', () => {
        expect(manifest.options_ui).toMatchObject({ page: 'options.html', open_in_tab: true });
    });

    test('adds no browser styles to the settings page or the popup', () => {
        expect(manifest.options_ui.browser_style ?? false).toBe(false);
        expect(action.browser_style ?? false).toBe(false);
    });
});
