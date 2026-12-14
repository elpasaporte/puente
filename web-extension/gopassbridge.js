'use strict';

let currentPageUrl;
let currentTabId;
let currentTabUrl;
let currentTabFavIconUrl;

browser.tabs.query({ currentWindow: true, active: true }).then((tabs) => switchTab(tabs[0]));

browser.tabs.onActivated.addListener(switchTab);

function switchTab(tab) {
    console.log('Switching to tab', tab);

    const isContentTab = tab?.url && tab.id && tab.url.startsWith('http');

    if (isContentTab) {
        currentTabUrl = tab.url;
        currentTabId = tab.id;
        currentTabFavIconUrl = tab.favIconUrl;
    }
    console.log('Starting version check');
    return checkVersion().then(() => {
        console.log('Version is safe - continuing tab switching');
        const authUrl = _parseAuthUrl();
        if (authUrl) {
            document.getElementById('auth_login').style.display = 'block';
            document.getElementById('auth_login_url').textContent = authUrl;
            return _handleUrlSearch(authUrl).catch(logAndDisplayError);
        }

        if (isContentTab) {
            executeOnSetting('markfields', () => {
                browser.tabs.sendMessage(currentTabId, { type: 'MARK_LOGIN_FIELDS' });
            });
            return _handleUrlSearch(currentTabUrl).catch(logAndDisplayError);
        }

        // A page that is not a website has no logins to suggest: show the folders.
        return showFolders();
    }, logAndDisplayError);
}

function _parseAuthUrl() {
    if (window && window.location.origin + window.location.pathname === getPopupUrl()) {
        const authUrlEncoded = new URLSearchParams(window.location.search).get('authUrl');
        if (authUrlEncoded) {
            return decodeURIComponent(authUrlEncoded);
        }
    }
    return null;
}

function _handleUrlSearch(url) {
    currentPageUrl = url;

    const searchUrl = urlDomain(url);
    if (searchUrl) {
        return getLocalStorageKey(LAST_DOMAIN_SEARCH_PREFIX + searchUrl).then((value) => {
            const searched = value ? search(value) : searchHost(searchUrl);
            return searched.then(restoreDetailView).then(() => _showPendingPassword(searchUrl));
        });
    } else {
        document.getElementById('results').innerHTML = '';
    }
    return Promise.resolve();
}

// A password generated for this site and not saved yet opens the create
// dialog again, with the password in it.
function _showPendingPassword(host) {
    return getPendingPassword(host).then((pending) => {
        if (pending) {
            return switchToCreateNewDialog();
        }
        return undefined;
    });
}

try {
    module.exports = {
        switchTab,
        getCurrentTab: () => ({ currentPageUrl, currentTabId, currentTabFavIconUrl }),
    };
} catch (_) {}
