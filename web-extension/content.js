'use strict';

const inputEventNames = ['click', 'focus', 'keypress', 'keydown', 'keyup', 'input', 'blur', 'change'],
    loginInputIds = [
        'username',
        'user_name',
        'userid',
        'user_id',
        'user',
        'login',
        'email',
        'login_field',
        'login-form-username',
    ],
    ignorePasswordIds = ['signup_minireg_password'],
    loginInputTypes = ['email', 'text'],
    loginInputTypesString = `${loginInputTypes.map((string) => `input[type=${string}]`).join(',')},input:not([type])`;

function exactMatch(property, string) {
    const idstr = `[${property}=${string}]`;
    return `${loginInputTypes.map((string) => `input[type=${string}]${idstr}`).join(',')},input:not([type])${idstr}`;
}

function partialMatch(property, string) {
    const idstr = `[${property}*=${string}]`;
    return `${loginInputTypes.map((string) => `input[type=${string}]${idstr}`).join(',')},input:not([type])${idstr}`;
}

const exactLoginInputIdString = loginInputIds.map(exactMatch.bind(null, 'id')).join(','),
    partialLoginInputIdString = loginInputIds.map(partialMatch.bind(null, 'id')).join(','),
    exactLoginInputNameString = loginInputIds.map(exactMatch.bind(null, 'name')).join(','),
    partialLoginInputNameString = loginInputIds.map(partialMatch.bind(null, 'name')).join(','),
    allLoginInputStrings = [
        exactLoginInputIdString,
        partialLoginInputIdString,
        exactLoginInputNameString,
        partialLoginInputNameString,
        loginInputTypesString,
    ],
    allLoginInputStringsJoined = allLoginInputStrings.join(',');

// The autocomplete tokens of the HTML standard. A page that sets them says
// what each field is, which is better than any guess from ids and names.
const usernameAutocompleteSelector = 'input[autocomplete~="username" i]',
    emailAutocompleteSelector = 'input[autocomplete~="email" i]',
    oneTimeCodeSelector = '[autocomplete~="one-time-code" i]',
    // A new password (sign-up, password change) is never filled with the
    // entry's password: the page would store it, or reject it as reused.
    passwordSelector = 'input[type=password]:not([autocomplete~="new-password" i])',
    currentPasswordSelector = 'input[type=password][autocomplete~="current-password" i]',
    // A password puente generated goes only into new-password fields, or,
    // on a page that marks none, into the password fields that are not
    // marked as the current one.
    newPasswordSelector = 'input[type=password][autocomplete~="new-password" i]',
    unmarkedPasswordSelector = 'input[type=password]:not([autocomplete~="current-password" i])',
    // The first step of a two-step login has only the username. Fill it alone
    // only when the field says it is one, not on any text field.
    usernameOnlySelectors = [
        usernameAutocompleteSelector,
        loginInputIds.map(exactMatch.bind(null, 'id')).join(','),
        loginInputIds.map(exactMatch.bind(null, 'name')).join(','),
        emailAutocompleteSelector,
        'input[type=email]',
    ],
    // How long a password waits for the second step of a two-step login.
    pendingPasswordMs = 60_000;

let pendingPassword = null;

function isLoginCandidate(element) {
    return !element.matches(oneTimeCodeSelector);
}

function isVisible(element) {
    // A field the page hides from people, such as the hidden password field
    // that Google's first sign-in step keeps for password managers.
    if (element.closest('[hidden],[aria-hidden="true"]')) {
        return false;
    }
    const elementStyle = window.getComputedStyle(element);
    if (element.offsetWidth < 30) {
        return false;
    }
    if (element.offsetHeight < 10) {
        return false;
    }
    return elementStyle.visibility !== 'hidden';
}

function selectFocusedElement(parent) {
    if (
        parent.body === parent.activeElement ||
        parent.activeElement.tagName === 'IFRAME' ||
        parent.activeElement.tagName === 'FRAME'
    ) {
        let focusedElement = null;
        parent.querySelectorAll('iframe,frame').forEach((iframe) => {
            if (iframe.src.startsWith(window.location.origin)) {
                const focused = selectFocusedElement(iframe.contentWindow.document);
                if (focused) {
                    focusedElement = focused;
                }
            }
        });
        return focusedElement;
    } else {
        return parent.activeElement;
    }
}

function selectVisibleElements(selector) {
    const visibleElements = [];

    document.querySelectorAll(selector).forEach((element) => {
        if (isVisible(element)) {
            visibleElements.push(element);
        }
    });

    document.querySelectorAll('iframe,frame').forEach((iframe) => {
        if (iframe.src.startsWith(window.location.origin)) {
            iframe.contentWindow.document.body.querySelectorAll(selector).forEach((element) => {
                if (isVisible(element)) {
                    visibleElements.push(element);
                }
            });
        }
    });

    return visibleElements;
}

function selectFirstVisiblePasswordElement() {
    return (
        selectFirstNotIgnored(selectVisibleElements(currentPasswordSelector)) ||
        selectFirstNotIgnored(selectVisibleElements(passwordSelector))
    );
}

function selectFirstNotIgnored(elements) {
    for (const element of elements) {
        if (
            ignorePasswordIds.every((ignore) => {
                return element.id !== ignore;
            })
        ) {
            return element;
        }
    }

    return null;
}

function selectFirstVisibleFormElement(form, selector, afterTabInd, accept = () => true) {
    for (const element of selectVisibleElements(selector)) {
        if (
            element &&
            form === element.form &&
            (afterTabInd === undefined || element.tabIndex > afterTabInd) &&
            accept(element)
        ) {
            return element;
        }
    }

    return null;
}

function updateElement(element, newValue) {
    if (!newValue.length) {
        return false;
    }
    element.setAttribute('value', newValue);
    element.value = newValue;

    inputEventNames.forEach((name) => {
        element.dispatchEvent(new Event(name, { bubbles: true }));
        // Some sites clear the fields on certain events, refill to make sure that values are in the field are set
        element.setAttribute('value', newValue);
        element.value = newValue;
    });
    return true;
}

function getLoginInputFromPasswordInputForm(passwordInputForm) {
    for (const loginInput of [usernameAutocompleteSelector, ...allLoginInputStrings]) {
        const element = selectFirstVisibleFormElement(passwordInputForm, loginInput, undefined, isLoginCandidate);
        if (element) return element;
    }
}

function _determineFieldsFromFocusedInput(focusedInput) {
    let passwordInput, loginInput;
    if (focusedInput.type === 'password') {
        passwordInput = focusedInput;
    } else if (
        isLoginCandidate(focusedInput) &&
        (focusedInput.matches(allLoginInputStringsJoined) || focusedInput.matches(usernameAutocompleteSelector))
    ) {
        passwordInput =
            selectFirstVisibleFormElement(focusedInput.form, passwordSelector, focusedInput.tabIndex) ||
            selectFirstVisibleFormElement(focusedInput.form, passwordSelector);
        if (passwordInput || isUsernameOnlyField(focusedInput)) {
            loginInput = focusedInput;
        }
    }
    return { passwordInput, loginInput };
}

function isUsernameOnlyField(element) {
    return isLoginCandidate(element) && usernameOnlySelectors.some((selector) => element.matches(selector));
}

// The username field of a page that has no password field yet.
function selectUsernameOnlyInput() {
    for (const selector of usernameOnlySelectors) {
        const element = selectVisibleElements(selector).find(isLoginCandidate);
        if (element) {
            return element;
        }
    }
    return null;
}

function getInputFieldsFromFocus() {
    const focusedInput = selectFocusedElement(document);
    if (focusedInput && focusedInput.tagName === 'INPUT') {
        return _determineFieldsFromFocusedInput(focusedInput);
    }
    return {
        loginInput: undefined,
        passwordInput: undefined,
    };
}

function _getInputFieldsFromPasswordInput(passwordInput) {
    const loginInput = getLoginInputFromPasswordInputForm(passwordInput.form);
    if (loginInput && loginInput.tabIndex > passwordInput.tabIndex) {
        const matchingPasswordInput = selectFirstVisibleFormElement(
            loginInput.form,
            passwordSelector,
            loginInput.tabIndex
        );
        passwordInput = matchingPasswordInput || passwordInput;
    }
    return { login: loginInput, password: passwordInput };
}

function getInputFields() {
    const focusedInputs = getInputFieldsFromFocus();
    const loginInput = focusedInputs.loginInput;
    const passwordInput = focusedInputs.passwordInput || selectFirstVisiblePasswordElement();

    if (passwordInput?.form && !focusedInputs.loginInput) {
        return _getInputFieldsFromPasswordInput(passwordInput);
    }

    return {
        login: loginInput || (passwordInput ? undefined : selectUsernameOnlyInput()),
        password: passwordInput,
    };
}

function markElement(element) {
    element.style.border = '3px solid blue';
}

function markLoginFields() {
    const inputs = getInputFields();
    if (inputs.login) {
        markElement(inputs.login);
    }
    if (inputs.password) {
        markElement(inputs.password);
    }
}

function updateInputFields(login, password) {
    const inputs = getInputFields();
    if (inputs.login) {
        updateElement(inputs.login, login);
    }
    if (inputs.password) {
        updateElement(inputs.password, password);
    } else if (inputs.login) {
        waitForPasswordInput(password);
    }
}

// The first step of a two-step login (Google, Microsoft, many banks) shows
// only the username; the password field comes after "Next", often in the
// same document. Keep the password in this content script for a minute and
// fill the field when it appears. A new page load ends the wait.
function waitForPasswordInput(password) {
    stopWaitingForPasswordInput();
    if (!password?.length) {
        return;
    }
    const observer = new MutationObserver(() => {
        const passwordInput = selectFirstVisiblePasswordElement();
        if (passwordInput) {
            updateElement(passwordInput, password);
            stopWaitingForPasswordInput();
        }
    });
    observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style', 'hidden', 'type', 'aria-hidden'],
    });
    pendingPassword = { observer, timer: setTimeout(stopWaitingForPasswordInput, pendingPasswordMs) };
}

function stopWaitingForPasswordInput() {
    if (pendingPassword) {
        pendingPassword.observer.disconnect();
        clearTimeout(pendingPassword.timer);
        pendingPassword = null;
    }
}

// A field for a one-time code: one the page marks as such, or a text,
// number or telephone field whose id or name names a code.
const otpInputTypes = ['text', 'tel', 'number'],
    otpInputHints = ['otp', 'totp', '2fa', 'mfa', 'one-time', 'onetime'];

function selectOtpInput() {
    const candidates = selectVisibleElements('input[autocomplete~="one-time-code"],input[id],input[name]');
    return (
        candidates.find((element) => {
            if (!otpInputTypes.includes(element.type)) {
                return false;
            }
            if ((element.getAttribute('autocomplete') || '').split(/\s+/).includes('one-time-code')) {
                return true;
            }
            const names = `${element.id} ${element.name}`.toLowerCase();
            return otpInputHints.some((hint) => names.includes(hint));
        }) || null
    );
}

function tryLogIn() {
    const passwortInputs = selectVisibleElements(passwordSelector);
    if (passwortInputs.length > 1) {
        passwortInputs[1].select();
    } else {
        window.requestAnimationFrame(() => {
            if (passwortInputs.length === 1 && passwortInputs[0].form) {
                const submitButton = selectFirstVisibleFormElement(passwortInputs[0].form, '[type=submit]');
                if (submitButton) {
                    submitButton.click();
                }
            }
        });
    }
}

function fillNewPassword(password) {
    let fields = selectVisibleElements(newPasswordSelector);
    if (!fields.length) {
        fields = selectVisibleElements(unmarkedPasswordSelector);
    }
    fields.forEach((field) => {
        updateElement(field, password);
    });
    return fields.length;
}

function processMessage(message) {
    switch (message.type) {
        case 'MARK_LOGIN_FIELDS':
            markLoginFields();
            break;
        case 'FILL_LOGIN_FIELDS':
            updateInputFields(message.login, message.password);
            return Promise.resolve({ otpField: selectOtpInput() !== null });
        case 'FILL_NEW_PASSWORD':
            return Promise.resolve({ filled: fillNewPassword(message.password) });
        case 'FILL_OTP_FIELD': {
            const otpInput = selectOtpInput();
            if (otpInput) {
                updateElement(otpInput, message.code);
            }
            break;
        }
        case 'TRY_LOGIN':
            tryLogIn();
            break;
    }

    return Promise.resolve(true);
}

browser.runtime.onMessage.addListener(processMessage);

console.log('Content script for puente initialized');

try {
    module.exports = {
        processMessage,
        stopWaitingForPasswordInput,
    };
} catch (_) {}
