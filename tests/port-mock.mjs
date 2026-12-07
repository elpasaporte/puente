import { vi } from 'vitest';

function event() {
    const listeners = new Set();
    return {
        addListener: vi.fn((listener) => listeners.add(listener)),
        removeListener: vi.fn((listener) => listeners.delete(listener)),
        hasListeners: () => listeners.size > 0,
        emit: (...args) => {
            for (const listener of [...listeners]) {
                listener(...args);
            }
        },
    };
}

// A runtime.Port whose events can be fired by the test.
export function makePort(name, sender) {
    return {
        name,
        sender,
        postMessage: vi.fn(),
        disconnect: vi.fn(),
        onMessage: event(),
        onDisconnect: event(),
    };
}
