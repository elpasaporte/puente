'use strict';

// A password puente generated for a site and gopass has not stored yet. It
// lives in storage.session, which is kept in memory and never written to disk
// or synced, so closing the popup does not lose it and quitting the browser
// does. Every supported browser has storage.session (Chrome 102, Firefox 115),
// and its default access level keeps it from content scripts.

const PENDING_KEY = 'pendingPasswords';
const PENDING_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function _readPending() {
    return browser.storage.session.get(PENDING_KEY).then((stored) => {
        const all = stored[PENDING_KEY] || {};
        const now = Date.now();
        const fresh = Object.fromEntries(
            Object.entries(all).filter(([, entry]) => now - entry.created < PENDING_MAX_AGE_MS)
        );
        if (Object.keys(fresh).length === Object.keys(all).length) {
            return fresh;
        }
        return browser.storage.session.set({ [PENDING_KEY]: fresh }).then(() => fresh);
    });
}

function getPendingPassword(host) {
    return _readPending().then((all) => all[host]);
}

function setPendingPassword(host, password) {
    return _readPending().then((all) =>
        browser.storage.session.set({ [PENDING_KEY]: { ...all, [host]: { password, created: Date.now() } } })
    );
}

function clearPendingPassword(host) {
    return _readPending().then((all) => {
        if (!(host in all)) {
            return undefined;
        }
        const { [host]: _, ...rest } = all;
        return browser.storage.session.set({ [PENDING_KEY]: rest });
    });
}

try {
    module.exports = {
        PENDING_KEY,
        PENDING_MAX_AGE_MS,
        getPendingPassword,
        setPendingPassword,
        clearPendingPassword,
    };
} catch (_) {}
