export * from './Auth.js';
export * from './GroupMetadata.js';
export * from './Chat.js';
export * from './Contact.js';
export * from './State.js';
export * from './Message.js';
export * from './Interactive.js';
export * from './Socket.js';
export * from './Events.js';
export * from './Product.js';
export * from './Call.js';
export * from './Signal.js';
export * from './Mex.js';
/**
 * Status codes Baileys puts on the `Boom` error in `lastDisconnect` when the connection closes.
 *
 * For a `<stream:error>` from the server, Baileys follows WhatsApp Web (see `getErrorCodeFromStreamError`):
 * a `<conflict type="replaced">` child is `connectionReplaced` and any other `<conflict>` is `loggedOut`,
 * whatever the `code` attribute says. Otherwise a `code` attribute is passed through, except 516, which is
 * reported as `loggedOut`. Without a `code`, anything else is `connectionLost`.
 */
export var DisconnectReason;
(function (DisconnectReason) {
    DisconnectReason[DisconnectReason["connectionClosed"] = 428] = "connectionClosed";
    /**
     * The connection dropped and can be reopened; the credentials are still valid.
     * Also used for a stream error without a `code` that is not a `<conflict>` (for example `<ack>` or
     * `<xml-not-well-formed>`), where WhatsApp Web closes the socket and reconnects.
     */
    DisconnectReason[DisconnectReason["connectionLost"] = 408] = "connectionLost";
    /** Another client opened a session with the same credentials (`<conflict type="replaced">`, with or without a `code`). Do not reconnect. */
    DisconnectReason[DisconnectReason["connectionReplaced"] = 440] = "connectionReplaced";
    DisconnectReason[DisconnectReason["timedOut"] = 408] = "timedOut";
    /**
     * The device was logged out: by `logout()`, by a `<failure reason="401">`, by a stream error with code 401
     * or 516, or by a `<conflict>` stream error other than `replaced`, with or without a `code`
     * (WhatsApp Web treats those as `device_removed`).
     * Reconnecting with the same credentials will not work; pair again.
     */
    DisconnectReason[DisconnectReason["loggedOut"] = 401] = "loggedOut";
    /**
     * The server reported an internal error (a stream error or `<failure>` with code 500).
     * Despite the name, the session is not known to be bad: WhatsApp Web reconnects with backoff
     * and keeps the credentials. Stream errors without a `code` are no longer reported with this value.
     */
    DisconnectReason[DisconnectReason["badSession"] = 500] = "badSession";
    DisconnectReason[DisconnectReason["restartRequired"] = 515] = "restartRequired";
    DisconnectReason[DisconnectReason["multideviceMismatch"] = 411] = "multideviceMismatch";
    DisconnectReason[DisconnectReason["forbidden"] = 403] = "forbidden";
    DisconnectReason[DisconnectReason["unavailableService"] = 503] = "unavailableService";
})(DisconnectReason || (DisconnectReason = {}));
