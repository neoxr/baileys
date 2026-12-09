import { proto } from 'protococktail';
import { bytesField, readFields, varintField } from './proto-wire.js';
/** app state index name, `WAWebSyncdConst.Actions.GroupHistoryToggle` */
export const GROUP_HISTORY_TOGGLE_ACTION = 'group_history_toggle';
/** `SyncActionValue.groupHistoryToggleAction` field number; newer than protococktail */
const GROUP_HISTORY_TOGGLE_FIELD = 97;
/** `SyncActionValue.GroupHistoryToggleAction.GroupHistoryToggleMode` */
export const GroupHistoryToggleMode = {
    UNKNOWN: 0,
    ON: 1,
    OFF: 2
};
/** reads SyncActionValue field 97 out of encoded SyncActionData, which protobufjs drops */
export const readGroupHistoryToggleAction = (syncActionData) => {
    for (const { field, value } of readFields(syncActionData)) {
        if (field !== 2 || !(value instanceof Uint8Array))
            continue;
        for (const inner of readFields(value)) {
            if (inner.field !== GROUP_HISTORY_TOGGLE_FIELD || !(inner.value instanceof Uint8Array))
                continue;
            const action = {};
            for (const mode of readFields(inner.value)) {
                if (mode.field === 1 && typeof mode.value === 'number') {
                    action.groupHistoryToggleMode = mode.value;
                }
            }
            return action;
        }
    }
    return undefined;
};
/** decodes SyncActionData and keeps a `groupHistoryToggleAction` on its value */
export const decodeSyncActionData = (bytes) => {
    const syncAction = proto.SyncActionData.decode(bytes);
    const toggle = readGroupHistoryToggleAction(bytes);
    if (toggle) {
        const value = (syncAction.value || proto.SyncActionValue.create());
        value.groupHistoryToggleAction = toggle;
        syncAction.value = value;
    }
    return syncAction;
};
/** encodes SyncActionData, writing a `groupHistoryToggleAction` on the value as field 97 */
export const encodeSyncActionData = (data) => {
    const value = data.value;
    const toggle = value?.groupHistoryToggleAction;
    if (!toggle) {
        return proto.SyncActionData.encode(data).finish();
    }
    const valueBytes = Buffer.concat([
        proto.SyncActionValue.encode(value).finish(),
        bytesField(GROUP_HISTORY_TOGGLE_FIELD, varintField(1, toggle.groupHistoryToggleMode ?? GroupHistoryToggleMode.UNKNOWN))
    ]);
    return Buffer.concat([
        data.index ? bytesField(1, data.index) : Buffer.alloc(0),
        bytesField(2, valueBytes),
        data.padding ? bytesField(3, data.padding) : Buffer.alloc(0),
        // int32: protobufjs writes a negative version as a 10 byte varint, varintField would clamp it
        typeof data.version === 'number' ? proto.SyncActionData.encode({ version: data.version }).finish() : Buffer.alloc(0)
    ]);
};
