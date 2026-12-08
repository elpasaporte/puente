'use strict';

// The icons of the store's top-level folders, the same as pasaporte-android
// shows. pilar, the native host, answers getIcons with the store's
// .icons.json: a Lucide name and a colour for each folder. The glyphs are
// Lucide's, vendored as vendor/lucide.json. gopass-jsonapi has no getIcons,
// so with it every entry keeps the key glyph.

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const FOLDER_ICON_COLORS = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink', 'gray'];

let folderIconsLoading;
let folderIcons = {};

// Asks the host for the icons once, then keeps them for the popup's life.
// It never fails: without icons the popup looks as before.
function loadFolderIcons() {
    if (!folderIconsLoading) {
        folderIconsLoading = sendNativeAppMessage({ type: 'getIcons' })
            .then((response) => {
                const folders = response?.folders;
                if (!folders || !Object.keys(folders).length) {
                    return {};
                }
                return fetch(browser.runtime.getURL('vendor/lucide.json'))
                    .then((lucide) => lucide.json())
                    .then((lucide) => _glyphsOf(folders, lucide.icons));
            })
            .catch((error) => {
                console.log('No folder icons:', error.message);
                return {};
            })
            .then((icons) => {
                folderIcons = icons;
            });
    }
    return folderIconsLoading;
}

// Keeps the folders whose icon Lucide has, with the glyph's path.
function _glyphsOf(folders, glyphs) {
    const icons = {};
    Object.entries(folders).forEach(([folder, icon]) => {
        const glyph = Object.hasOwn(glyphs, icon.icon) ? glyphs[icon.icon] : undefined;
        if (typeof glyph === 'string') {
            icons[folder] = { glyph, color: FOLDER_ICON_COLORS.includes(icon.color) ? icon.color : undefined };
        }
    });
    return icons;
}

// The icon of the entry's top-level folder as an SVG element, or null.
function folderIconFor(entry) {
    const folder = entry.split('/')[0];
    const icon = Object.hasOwn(folderIcons, folder) ? folderIcons[folder] : undefined;
    if (!icon) {
        return null;
    }

    const svg = document.createElementNS(SVG_NAMESPACE, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('folder-icon');
    if (icon.color) {
        svg.classList.add(`folder-icon-${icon.color}`);
    }
    const path = document.createElementNS(SVG_NAMESPACE, 'path');
    path.setAttribute('d', icon.glyph);
    svg.appendChild(path);
    return svg;
}

try {
    module.exports = {
        loadFolderIcons,
        folderIconFor,
    };
} catch (_) {}
