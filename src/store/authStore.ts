import { create } from 'zustand';
import type { AuthUser } from 'aws-amplify/auth';
import { getCurrentUser } from 'aws-amplify/auth';
import { authService } from '../services/authService';
import { syncEntries } from '../services/syncService';

type AuthState = {
  user: AuthUser | null;
  loading: boolean;

  checkUser: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

export const useAuthStore = create<AuthState>(set => ({
  user: null,
  loading: true,

  checkUser: async () => {
    try {
      const user = await getCurrentUser();
      set({ user, loading: false });
    } catch {
      set({ user: null, loading: false });
    }
  },

  login: async (email, password) => {
    await authService.login(email, password);
    const user = await getCurrentUser();
    set({ user });

    // Sync in background — never block login on sync failures
    syncEntries().catch(err =>
      console.error('Background sync failed after login:', err),
    );
  },

  logout: async () => {
    await authService.logout();

    // Reset all stores so no data leaks to the next user session
    const { useEntryStore } = require('./entryStore');
    const { usePlayerStore } = require('./playerStore');
    const { useRecordingStore } = require('./recordingStore');
    const { useSyncStore } = require('./syncStore');

    useEntryStore.setState({ entries: [] });
    usePlayerStore.setState({ isPlaying: false, currentPosition: 0, duration: 0 });
    useRecordingStore.setState({
      isRecording: false,
      isPaused: false,
      recordingTime: 0,
      audioPath: null,
    });
    useSyncStore.getState().reset();

    set({ user: null });
  },
}));
