import type {ProcessId} from './receipts.ts';

export const operationStatusTag = (id: ProcessId) => 'dashboard-public-operation-status-v1-' + id;
