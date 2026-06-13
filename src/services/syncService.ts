import { fetchAuthSession } from 'aws-amplify/auth';
import RNFS from 'react-native-fs';
import { Buffer } from 'buffer';
import { storageService } from './storageService';
import { uploadAudio } from './s3Service';
import { useSyncStore } from '../store/syncStore';
import { useEntryStore } from '../store/entryStore';

// Polls for valid Cognito credentials — Amplify sometimes takes a few seconds
// after login before the Identity Pool has issued temporary AWS credentials.
async function waitForCredentials() {
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      const session = await fetchAuthSession();
      if (session.credentials && session.identityId) return;
    } catch {
      // not ready yet
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error('AWS credentials unavailable after 10 attempts');
}

export async function syncEntries() {
  const { status, begin, complete } = useSyncStore.getState();

  // Concurrency guard — a sync run is already in progress
  if (status === 'syncing') return;

  const entries = storageService.getEntries();
  const unsynced = entries.filter(e => !e.synced);

  if (unsynced.length === 0) {
    complete(0);
    return;
  }

  begin(unsynced.length);

  try {
    await waitForCredentials();
  } catch (err) {
    console.error('Sync aborted — credentials unavailable:', err);
    complete(unsynced.length);
    return;
  }

  let failedCount = 0;

  for (const entry of unsynced) {
    try {
      if (!entry.audioPath) continue;

      const cleanPath = entry.audioPath.replace('file://', '');
      if (!(await RNFS.exists(cleanPath))) continue;

      const base64 = await RNFS.readFile(cleanPath, 'base64');
      const buffer = Buffer.from(base64, 'base64');
      const key = await uploadAudio(buffer, `${entry.id}.m4a`, entry.title || '');

      entry.synced = true;
      entry.audioUrl = key;
      entry.audioPath = '';

      await RNFS.unlink(cleanPath);
    } catch (err) {
      console.error(`Failed to upload entry ${entry.id}:`, err);
      failedCount++;
    }
  }

  storageService.saveEntries(entries);

  // Reflect the updated sync state in the Zustand entry store
  useEntryStore.getState().loadEntries();

  complete(failedCount);
}
