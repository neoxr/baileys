import { proto } from 'protococktail';
/** app state index name, `WAWebSyncdConst.Actions.GroupHistoryToggle` */
export declare const GROUP_HISTORY_TOGGLE_ACTION = "group_history_toggle";
/** `SyncActionValue.GroupHistoryToggleAction.GroupHistoryToggleMode` */
export declare const GroupHistoryToggleMode: {
    readonly UNKNOWN: 0;
    readonly ON: 1;
    readonly OFF: 2;
};
export type GroupHistoryToggleAction = {
    groupHistoryToggleMode?: number;
};
/** a SyncActionValue that may carry the hand-coded `groupHistoryToggleAction` (field 97) */
export type SyncActionValueWithGroupHistoryToggle = proto.ISyncActionValue & {
    groupHistoryToggleAction?: GroupHistoryToggleAction;
};
/** reads SyncActionValue field 97 out of encoded SyncActionData, which protobufjs drops */
export declare const readGroupHistoryToggleAction: (syncActionData: Uint8Array) => GroupHistoryToggleAction | undefined;
/** decodes SyncActionData and keeps a `groupHistoryToggleAction` on its value */
export declare const decodeSyncActionData: (bytes: Uint8Array) => proto.ISyncActionData;
/** encodes SyncActionData, writing a `groupHistoryToggleAction` on the value as field 97 */
export declare const encodeSyncActionData: (data: proto.ISyncActionData) => Uint8Array;
