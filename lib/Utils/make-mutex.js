import { Mutex as AsyncMutex } from 'async-mutex';
export const makeMutex = () => {
    const mutex = new AsyncMutex();
    return {
        mutex(code) {
            return mutex.runExclusive(code);
        }
    };
};
let warnedUnkeyed = false;
export const makeKeyedMutex = () => {
    const tails = new Map();
    // Tail of the latest unkeyed call; keyed calls that arrive after it wait for it.
    let exclusiveTail;
    const runKeyed = async (key, task) => {
        const previous = tails.get(key);
        const gate = exclusiveTail;
        let release;
        const tail = new Promise(resolve => {
            release = resolve;
        });
        tails.set(key, tail);
        try {
            await previous;
            await gate;
            return await task();
        }
        finally {
            // Keep a later caller's tail so new arrivals queue behind it.
            if (tails.get(key) === tail)
                tails.delete(key);
            release();
        }
    };
    const runExclusive = async (task) => {
        if (!warnedUnkeyed) {
            warnedUnkeyed = true;
            process.emitWarning('Calling a keyed mutex (sock.messageMutex, receiptMutex, appStatePatchMutex) without a key is deprecated. It now locks every key at once; pass a key, e.g. mutex(jid, task).', { type: 'DeprecationWarning', code: 'BAILEYS_UNKEYED_MUTEX' });
        }
        // Everything that arrived before this call, keyed or not.
        const earlier = [...tails.values(), exclusiveTail];
        let release;
        const tail = new Promise(resolve => {
            release = resolve;
        });
        exclusiveTail = tail;
        try {
            await Promise.all(earlier);
            return await task();
        }
        finally {
            if (exclusiveTail === tail)
                exclusiveTail = undefined;
            release();
        }
    };
    return {
        mutex(keyOrTask, task) {
            if (typeof keyOrTask === 'function')
                return runExclusive(keyOrTask);
            return runKeyed(keyOrTask, task);
        }
    };
};
