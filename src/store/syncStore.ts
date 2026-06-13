import { create } from 'zustand';

export type SyncStatus = 'idle' | 'syncing' | 'error';

type SyncState = {
  status: SyncStatus;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: number | null;

  begin: (pendingCount: number) => void;
  complete: (failedCount: number) => void;
  reset: () => void;
};

export const useSyncStore = create<SyncState>(set => ({
  status: 'idle',
  pendingCount: 0,
  failedCount: 0,
  lastSyncedAt: null,

  begin: pendingCount =>
    set({ status: 'syncing', pendingCount, failedCount: 0 }),

  complete: failedCount =>
    set(state => {
      const anySynced =
        failedCount < state.pendingCount || state.pendingCount === 0;
      return {
        status: failedCount > 0 ? 'error' : 'idle',
        failedCount,
        pendingCount: 0,
        lastSyncedAt: anySynced ? Date.now() : state.lastSyncedAt,
      };
    }),

  reset: () =>
    set({ status: 'idle', pendingCount: 0, failedCount: 0, lastSyncedAt: null }),
}));
