import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  StatusBar,
} from 'react-native';
import Animated, {
  FadeInDown,
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { signOut } from 'aws-amplify/auth';

import { useEntryStore } from '../store/entryStore';
import { usePlayerStore } from '../store/playerStore';
import { useAuthStore } from '../store/authStore';
import { useSyncStore } from '../store/syncStore';
import { Entry } from '../models/Entry';
import { formatDuration } from '../utils/time';
import { getS3Url } from '../services/s3Service';

const C = {
  bg: '#09090f',
  surface: '#111118',
  border: 'rgba(255,255,255,0.07)',
  text: '#ededf0',
  muted: '#4a4a62',
  accent: '#6366f1',
  danger: '#f43f5e',
  synced: '#10b981',
  unsynced: '#f59e0b',
};

const AnimatedTouchable = Animated.createAnimatedComponent(TouchableOpacity);

function SyncStatusBar() {
  const { status, pendingCount, failedCount, lastSyncedAt } = useSyncStore();

  if (status === 'syncing') {
    return (
      <View style={styles.syncBar}>
        <View style={[styles.syncDot, { backgroundColor: C.accent }]} />
        <Text style={styles.syncText}>
          Uploading {pendingCount} {pendingCount === 1 ? 'entry' : 'entries'}…
        </Text>
      </View>
    );
  }

  if (status === 'error') {
    return (
      <View style={styles.syncBar}>
        <View style={[styles.syncDot, { backgroundColor: C.danger }]} />
        <Text style={styles.syncText}>
          {failedCount} {failedCount === 1 ? 'entry' : 'entries'} failed to upload
        </Text>
      </View>
    );
  }

  if (lastSyncedAt) {
    const time = new Date(lastSyncedAt).toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
    return (
      <View style={styles.syncBar}>
        <View style={[styles.syncDot, { backgroundColor: C.synced }]} />
        <Text style={styles.syncText}>All synced · {time}</Text>
      </View>
    );
  }

  return null;
}

function EntryCard({
  item,
  index,
  isActive,
  onPlay,
  onDelete,
  onRename,
}: {
  item: Entry;
  index: number;
  isActive: boolean;
  onPlay: () => void;
  onDelete: () => void;
  onRename: (title: string) => void;
}) {
  const date = new Date(item.createdAt).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const displayTitle = item.title || `Voice Memo ${index + 1}`;

  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(displayTitle);
  const inputRef = useRef<TextInput>(null);

  const commitRename = () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== displayTitle) onRename(trimmed);
    else setDraft(displayTitle);
    setIsEditing(false);
  };

  return (
    <Animated.View
      entering={FadeInDown.delay(index * 55).springify()}
      style={[
        styles.card,
        !item.synced && styles.cardLocal,
        isActive && styles.cardActive,
      ]}
    >
      <View
        style={[
          styles.statusDot,
          { backgroundColor: item.synced ? C.synced : C.unsynced },
        ]}
      />
      <View style={styles.cardBody}>
        <View style={styles.cardInfo}>
          {isEditing ? (
            <TextInput
              ref={inputRef}
              style={styles.titleInput}
              value={draft}
              onChangeText={setDraft}
              onBlur={commitRename}
              onSubmitEditing={commitRename}
              autoFocus
              selectTextOnFocus
              returnKeyType="done"
              maxLength={60}
            />
          ) : (
            <TouchableOpacity
              style={styles.titleRow}
              onPress={() => { setDraft(displayTitle); setIsEditing(true); }}
              hitSlop={{ top: 6, bottom: 6, left: 0, right: 8 }}
              activeOpacity={0.7}
            >
              <Text style={styles.entryTitle} numberOfLines={1}>{displayTitle}</Text>
              <Text style={styles.editIcon}>✎</Text>
            </TouchableOpacity>
          )}
          <View style={styles.metaRow}>
            <Text style={styles.entryDate}>{date}</Text>
            <Text style={styles.metaDot}>·</Text>
            <Text style={styles.entryDuration}>{formatDuration(item.duration)}</Text>
            <View style={[styles.badge, item.synced ? styles.badgeSynced : styles.badgeLocal]}>
              <Text style={[styles.badgeText, item.synced ? styles.badgeTextSynced : styles.badgeTextLocal]}>
                {item.synced ? 'CLOUD' : 'LOCAL'}
              </Text>
            </View>
          </View>
        </View>
        <View style={styles.cardActions}>
          <TouchableOpacity
            style={[styles.iconBtn, isActive && styles.iconBtnActive]}
            onPress={onPlay}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text style={[styles.iconBtnText, isActive && styles.iconBtnTextActive]}>
              {isActive ? '■' : '▶'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.iconBtn, styles.iconBtnDestructive]}
            onPress={onDelete}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text style={[styles.iconBtnText, styles.iconBtnDestructiveText]}>
              ×
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );
}

export default function HomeScreen({ navigation }: any) {
  const { entries, loadEntries, deleteEntry, renameEntry } = useEntryStore();
  const { startPlayback, stopPlayback, isPlaying } = usePlayerStore();
  const { logout } = useAuthStore();
  const insets = useSafeAreaInsets();
  const [playingId, setPlayingId] = useState<string | null>(null);

  const fabScale = useSharedValue(1);
  const fabStyle = useAnimatedStyle(() => ({
    transform: [{ scale: fabScale.value }],
  }));

  useEffect(() => {
    loadEntries();
  }, []);

  // Clear the active entry when playback ends naturally
  useEffect(() => {
    if (!isPlaying) setPlayingId(null);
  }, [isPlaying]);

  const playEntry = async (entry: Entry) => {
    try {
      if (playingId === entry.id) {
        await stopPlayback();
        return;
      }
      if (isPlaying) await stopPlayback();

      setPlayingId(entry.id);
      if (entry.synced && entry.audioUrl) {
        const url = await getS3Url(entry.audioUrl);
        await startPlayback(url);
      } else {
        await startPlayback(entry.audioPath);
      }
    } catch (err) {
      console.log('Playback error:', err);
      setPlayingId(null);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut();
      logout();
    } catch (err) {
      console.log('Logout error:', err);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />

      <View style={styles.header}>
        <View>
          <Text style={styles.wordmark}>AVAZ</Text>
          <Text style={styles.entryCount}>
            {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
          </Text>
        </View>
        <TouchableOpacity
          onPress={handleLogout}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={styles.signOutText}>Sign out</Text>
        </TouchableOpacity>
      </View>

      <SyncStatusBar />

      <FlatList
        data={entries}
        keyExtractor={item => item.id}
        renderItem={({ item, index }) => (
          <EntryCard
            item={item}
            index={index}
            isActive={playingId === item.id}
            onPlay={() => playEntry(item)}
            onDelete={() => deleteEntry(item.id)}
            onRename={title => renameEntry(item.id, title)}
          />
        )}
        contentContainerStyle={[
          styles.list,
          entries.length === 0 && styles.listCentered,
        ]}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No entries yet</Text>
            <Text style={styles.emptySubtitle}>
              Tap + to record your first voice entry
            </Text>
          </View>
        }
      />

      <AnimatedTouchable
        style={[styles.fab, fabStyle, { bottom: insets.bottom + 24 }]}
        onPress={() => navigation.navigate('Record')}
        onPressIn={() => { fabScale.value = withSpring(0.9); }}
        onPressOut={() => { fabScale.value = withSpring(1); }}
        activeOpacity={1}
      >
        <Text style={styles.fabText}>+</Text>
      </AnimatedTouchable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.bg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  wordmark: {
    fontSize: 18,
    fontWeight: '700',
    color: C.text,
    letterSpacing: 5,
  },
  entryCount: {
    fontSize: 12,
    color: C.muted,
    marginTop: 3,
  },
  signOutText: {
    fontSize: 14,
    color: C.muted,
  },
  list: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 110,
  },
  listCentered: {
    flex: 1,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 16,
    marginBottom: 10,
    gap: 14,
  },
  cardLocal: {
    borderColor: 'rgba(245,158,11,0.2)',
  },
  cardActive: {
    borderColor: 'rgba(99,102,241,0.35)',
    backgroundColor: 'rgba(99,102,241,0.07)',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  cardBody: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardInfo: {
    gap: 3,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  entryTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: C.text,
    flexShrink: 1,
  },
  editIcon: {
    fontSize: 11,
    color: C.muted,
  },
  titleInput: {
    fontSize: 14,
    fontWeight: '500',
    color: C.text,
    padding: 0,
    margin: 0,
    minWidth: 80,
    borderBottomWidth: 1,
    borderBottomColor: C.accent,
  },
  entryDate: {
    fontSize: 12,
    color: C.muted,
  },
  metaDot: {
    fontSize: 12,
    color: C.muted,
  },
  entryDuration: {
    fontSize: 12,
    color: C.muted,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
  },
  badge: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
  },
  badgeSynced: {
    borderColor: 'rgba(16,185,129,0.3)',
    backgroundColor: 'rgba(16,185,129,0.08)',
  },
  badgeLocal: {
    borderColor: 'rgba(245,158,11,0.3)',
    backgroundColor: 'rgba(245,158,11,0.08)',
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  badgeTextSynced: {
    color: C.synced,
  },
  badgeTextLocal: {
    color: C.unsynced,
  },
  cardActions: {
    flexDirection: 'row',
    gap: 8,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: C.bg,
  },
  iconBtnActive: {
    backgroundColor: C.accent,
    borderColor: C.accent,
  },
  iconBtnDestructive: {
    borderColor: 'rgba(244,63,94,0.2)',
  },
  iconBtnText: {
    color: C.text,
    fontSize: 14,
  },
  iconBtnTextActive: {
    color: '#fff',
    fontSize: 12,
  },
  iconBtnDestructiveText: {
    color: C.danger,
    fontSize: 20,
    lineHeight: 22,
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: C.text,
  },
  emptySubtitle: {
    fontSize: 13,
    color: C.muted,
    textAlign: 'center',
  },
  fab: {
    position: 'absolute',
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: C.accent,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: C.accent,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 6,
  },
  fabText: {
    color: '#fff',
    fontSize: 26,
    fontWeight: '300',
    lineHeight: 30,
    marginTop: -2,
  },
  syncBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 8,
    gap: 7,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  syncDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  syncText: {
    fontSize: 12,
    color: C.muted,
  },
});
