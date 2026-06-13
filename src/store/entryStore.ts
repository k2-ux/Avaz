import { create } from 'zustand';
import RNFS from 'react-native-fs';
import { Entry } from '../models/Entry';
import { storageService } from '../services/storageService';
import { updateAudioTitle } from '../services/s3Service';

type EntryState = {
  entries: Entry[];
  loadEntries: () => void;
  addEntry: (entry: Entry) => void;
  deleteEntry: (id: string) => Promise<void>;
  renameEntry: (id: string, title: string) => void;
};

export const useEntryStore = create<EntryState>((set, get) => ({
  entries: [],

  loadEntries: () => {
    const entries = storageService.getEntries();
    set({ entries });
  },

  addEntry: entry => {
    storageService.addEntry(entry);
    set(state => ({ entries: [entry, ...state.entries] }));
  },

  deleteEntry: async id => {
    const entry = get().entries.find(e => e.id === id);

    // Delete the local audio file if the entry has not been synced yet
    if (entry && !entry.synced && entry.audioPath) {
      try {
        const cleanPath = entry.audioPath.replace('file://', '');
        if (await RNFS.exists(cleanPath)) {
          await RNFS.unlink(cleanPath);
        }
      } catch (err) {
        console.log('Failed to delete audio file on entry delete:', err);
      }
    }

    set(state => {
      const updated = state.entries.filter(e => e.id !== id);
      storageService.saveEntries(updated);
      return { entries: updated };
    });
  },

  renameEntry: (id, title) => {
    const entry = get().entries.find(e => e.id === id);

    set(state => {
      const updated = state.entries.map(e => (e.id === id ? { ...e, title } : e));
      storageService.saveEntries(updated);
      return { entries: updated };
    });

    // Sync new title to S3 if the audio file has already been uploaded
    if (entry?.synced && entry.audioUrl) {
      updateAudioTitle(entry.audioUrl, title).catch(err =>
        console.log('Failed to update S3 title:', err),
      );
    }
  },
}));
