'use strict';

let searching, searchedUrl, searchTerm, queuedSearch;

function initSearch() {
    const input = document.getElementById('search_input');

    input.addEventListener('input', _onSearchInputEvent);
    input.addEventListener('keypress', _onSearchKeypressEvent);
    document.getElementById('browse_folders').addEventListener('click', showFolders);

    setTimeout(() => {
        input.focus();
    }, 200);
}

function _onSearchKeypressEvent(event) {
    if (event.keyCode === 13) {
        const logins = document.getElementsByClassName('login');
        const creates = document.getElementsByClassName('createlogin');
        if (logins.length - creates.length === 1) {
            _onEntryAction(event, logins[0]);
        }
        event.preventDefault();
    }
}

function _onSearchInputEvent() {
    const input = document.getElementById('search_input');
    if (input.value.length) {
        search(input.value);
    } else {
        const currentHost = urlDomain(currentPageUrl);
        searchHost(currentHost);
    }
}

function _queueSearch(term, queryHost, folder) {
    console.log(`You type fast, queuing search for ${term}`);
    queuedSearch = () => {
        console.log(`Starting search for ${term}`);
        return _doSearch(term, queryHost, folder);
    };
    return searching.then(() => {
        if (queuedSearch) {
            console.log(`Running queued search for ${term}`);
            const searchToExecute = queuedSearch;
            queuedSearch = false;
            return searchToExecute();
        }
        console.log(`Queued search ${term} already started`);
    });
}

function _doSearch(term, queryHost, folder) {
    if (!term) {
        console.log('Will not search for empty string');
        return Promise.resolve();
    }

    if (searching) {
        return _queueSearch(term, queryHost, folder);
    }

    searchTerm = term;
    armSpinnerTimeout();
    searchedUrl = currentPageUrl;
    searching = new Promise((resolve, reject) => {
        const message = {
            type: queryHost ? 'queryHost' : 'query',
        };
        message[queryHost ? 'host' : 'query'] = term;
        return Promise.all([sendNativeAppMessage(message), loadFolderIcons()])
            .then(
                ([result]) => _onSearchResults(folder ? _onlyInFolder(result, folder) : result, queryHost),
                logAndDisplayError
            )
            .then(resolve, reject);
    });
    return searching;
}

function search(term) {
    document.getElementById('search_input').value = term;

    console.log(`Searching for string ${term}`);
    return _doSearch(term);
}

// The host matches a query as plain text anywhere in the name, so a folder's
// search also returns folders of the same name further down.
function searchFolder(folder) {
    document.getElementById('search_input').value = `${folder}/`;

    console.log(`Searching for folder ${folder}`);
    return _doSearch(`${folder}/`, false, folder);
}

function _onlyInFolder(response, folder) {
    if (response.error) {
        return response;
    }
    return response.filter((entry) => entry.replace(/\\/g, '/').startsWith(`${folder}/`));
}

function searchHost(host) {
    browser.storage.local.remove(LAST_DOMAIN_SEARCH_PREFIX + host);
    document.getElementById('search_input').value = '';

    console.log(`Searching for host ${host}`);
    return _doSearch(host, true);
}

// Chrome lets extension pages load images only from the extension
// (default-src 'self'), so the icon comes from Chrome's own favicon cache
// (the "favicon" permission) and the popup sends no request to the site.
// Firefox has no such policy for images and shows the tab's icon.
function _faviconUrl() {
    if (isChrome() && /^https?:/.test(currentPageUrl)) {
        return `${browser.runtime.getURL('_favicon/')}?pageUrl=${_cssUrlEscape(currentPageUrl)}&size=32`;
    }
    if (currentTabFavIconUrl && currentTabFavIconUrl.indexOf(urlDomain(currentPageUrl)) > -1) {
        return _cssUrlEscape(currentTabFavIconUrl, true);
    }

    return 'icons/si-glyph-key-2.svg';
}

// The URL goes inside url('...') in a style attribute: a quote or a parenthesis must not end it.
function _cssUrlEscape(url, keepUrl = false) {
    const encoded = keepUrl ? url : encodeURIComponent(url);
    return encoded.replace(/['()\\]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
}

function _displaySearchResults(response, isHostQuery) {
    const isWindows = window.navigator.userAgent.toLocaleLowerCase().includes('windows');
    const results = document.getElementById('results');
    results.innerHTML = '';
    response.forEach((result) => {
        // This is a workaround for gopass issue #1166 (windows only)
        const item = isWindows ? result.replace(/\\/g, '/') : result;
        const entry = document.createElement('div');
        entry.classList.add('entry');

        entry.appendChild(_createSearchResultLoginButton(item, isHostQuery));
        entry.appendChild(
            _createSimpleSearchResultButton('open', item, i18n.getMessage('searchResultOpenTooltip'), _onEntryOpen)
        );
        entry.appendChild(
            _createSimpleSearchResultButton('copy', item, i18n.getMessage('searchResultCopyTooltip'), _onEntryCopy)
        );
        entry.appendChild(
            _createSimpleSearchResultButton(
                'details',
                item,
                i18n.getMessage('searchResultDetailsTooltip'),
                _onEntryDetails
            )
        );

        results.appendChild(entry);
    });

    results.appendChild(_createAnotherEntryButton());
}

const _createAnotherEntryButton = () =>
    createButtonWithCallback(
        {
            className: 'login createlogin',
            textContent: i18n.getMessage('createAnotherEntryButtonText'),
        },
        switchToCreateNewDialog
    );

// An entry in a folder with an icon shows the folder's icon, as
// pasaporte-android does; any other shows the site's icon or the key.
function _createSearchResultLoginButton(item, isHostQuery) {
    const title = i18n.getMessage('searchResultLoginTooltip');
    const icon = folderIconFor(item);
    if (!icon) {
        return createButtonWithCallback(
            {
                className: 'login',
                textContent: item,
                title,
                style: `background-image: url('${isHostQuery ? _faviconUrl() : 'icons/si-glyph-key-2.svg'}')`,
            },
            _onEntryAction
        );
    }
    const button = createButtonWithCallback(
        { className: 'login has-folder-icon', textContent: item, title },
        _onEntryAction
    );
    button.prepend(icon);
    return button;
}

const _createSimpleSearchResultButton = (className, text, title, clickHandler) =>
    createButtonWithCallback({ className, title, textContent: text }, (event) => clickHandler(event.target));

function _displayNoResults() {
    const results = document.getElementById('results');
    setStatusText(`${i18n.getMessage('noResultsForMessage')} ${searchTerm}`);
    results.appendChild(
        createButtonWithCallback(
            {
                className: 'login',
                textContent: i18n.getMessage('createNewEntryButtonText'),
            },
            switchToCreateNewDialog
        )
    );
}

function _onSearchResults(response, isHostQuery) {
    try {
        if (response.error) {
            setStatusText(response.error);
        } else if (currentPageUrl !== searchedUrl) {
            console.log('Result is not from the same URL as we were searching for, ignoring');
        } else if (response.length) {
            setLocalStorageKey(
                LAST_DOMAIN_SEARCH_PREFIX + urlDomain(currentPageUrl),
                document.getElementById('search_input').value
            );
            _displaySearchResults(response, isHostQuery);
        } else {
            browser.storage.local.remove(LAST_DOMAIN_SEARCH_PREFIX + urlDomain(currentPageUrl));
            _displayNoResults();
        }
    } finally {
        // As long as everything in the try block happens synchronously, we can just reset the search state here.
        clearTimeout(spinnerTimeout);
        searching = false;
    }
}

function _onEntryAction(event, element) {
    if (event.altKey) {
        _onEntryDetails(element || event.target);
    } else if (event.shiftKey) {
        _onEntryCopy(element || event.target);
    } else if (event.ctrlKey) {
        _onEntryOpen(element || event.target);
    } else {
        const value = (element || event.target).innerText;
        browser.runtime
            .sendMessage({ type: 'LOGIN_TAB', entry: value, tab: { id: currentTabId, url: currentPageUrl } })
            .then(_onLoginCredentialsDidLogin, logAndDisplayError);
    }
}

function _onEntryCopy(element) {
    sendNativeAppMessage({ type: 'copyToClipboard', entry: element.innerText }).then(
        _onLoginCredentialsDoCopyClipboard,
        logAndDisplayError
    );
}

function _onEntryOpen(element) {
    browser.runtime
        .sendMessage({ type: 'OPEN_TAB', entry: element.innerText })
        .then(_onLoginCredentialsDidLogin, logAndDisplayError);
}

function _onEntryDetails(element) {
    sendNativeAppMessage({ type: 'getData', entry: element.innerText }).then(
        (message) => onEntryData(element, message),
        logAndDisplayError
    );
}

function _onLoginCredentialsDoCopyClipboard(response) {
    if (response.error) {
        setStatusText(response.error);
        return;
    }

    const content = document.getElementById('content');
    content.innerHTML = `<div class="copied">${i18n.getMessage('copiedToClipboardMessage')}</div>`;
    setTimeout(window.close, 1000);
}

function _onLoginCredentialsDidLogin(response) {
    if (response?.error) {
        setStatusText(response.error);
        return;
    }
    if (response?.loginMethod) {
        setStatusText(i18n.getMessage('signInWithMessage', [response.loginMethod]));
        return;
    }
    window.close();
}

// The store's top-level folders, as pasaporte-android lists them, each with
// its icon and the number of entries in it. A folder opens as a search.
function showFolders() {
    document.getElementById('search_input').value = '';
    armSpinnerTimeout();
    return Promise.all([sendNativeAppMessage({ type: 'query', query: '' }), loadFolderIcons()]).then(
        ([entries]) => _displayFolders(entries),
        logAndDisplayError
    );
}

function _displayFolders(entries) {
    if (entries.error) {
        setStatusText(entries.error);
        return;
    }
    clearTimeout(spinnerTimeout);
    const counts = new Map();
    entries.forEach((entry) => {
        const slash = entry.replace(/\\/g, '/').indexOf('/');
        if (slash > 0) {
            const folder = entry.slice(0, slash);
            counts.set(folder, (counts.get(folder) || 0) + 1);
        }
    });

    const results = document.getElementById('results');
    results.innerHTML = '';
    [...counts.keys()]
        .sort((a, b) => a.localeCompare(b))
        .forEach((folder) => {
            const button = createButtonWithCallback(
                { className: 'login folder has-folder-icon', textContent: folder },
                () => searchFolder(folder)
            );
            button.prepend(folderIconFor(`${folder}/`) || plainFolderIcon());
            const count = document.createElement('span');
            count.className = 'folder-count';
            count.textContent = counts.get(folder);
            button.append(count);
            results.appendChild(button);
        });
}

initSearch();

try {
    module.exports = {
        initSearch,
        showFolders,
        _onSearchInputEvent,
        _onSearchKeypressEvent,
        search,
        searchHost,
        _onEntryAction,
        _onSearchResults,
    };
} catch (_) {}
