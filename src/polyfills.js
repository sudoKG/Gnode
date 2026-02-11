import { Buffer } from 'buffer';
import process from 'process/browser';

if (typeof window !== 'undefined') {
    window.Buffer = window.Buffer || Buffer;

    // Ensure process is available and has nextTick
    window.process = window.process || process;
    window.process.browser = true;
    window.process.env = window.process.env || {};

    if (!window.process.nextTick) {
        window.process.nextTick = function (callback, ...args) {
            setTimeout(() => callback(...args), 0);
        };
    }

    window.global = window.global || window;
}
