import React, { useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
  interpolate,
  Easing,
  SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useRecordingStore } from '../store/recordingStore';
import { usePlayerStore } from '../store/playerStore';
import { useEntryStore } from '../store/entryStore';
import { useAuthStore } from '../store/authStore';

const C = {
  bg: '#09090f',
  surface: '#111118',
  border: 'rgba(255,255,255,0.07)',
  text: '#ededf0',
  muted: '#4a4a62',
  accent: '#6366f1',
  danger: '#f43f5e',
};

const BAR_COUNT = 26;
const BAR_WIDTH = 3;
const BAR_GAP = 3;

// Extracted component — keeps useAnimatedStyle out of .map()
function WaveBar({
  height,
  index,
  waveAnim,
  activeAnim,
}: {
  height: number;
  index: number;
  waveAnim: SharedValue<number>;
  activeAnim: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const lo = 0.45 + (index % 4) * 0.07;
    const hi = 1.0 + (index % 3) * 0.25;
    const scaleY =
      lo + activeAnim.value * (interpolate(waveAnim.value, [0, 1], [lo, hi]) - lo);
    return {
      transform: [{ scaleY }],
      opacity: 0.18 + activeAnim.value * 0.72,
      backgroundColor: C.accent,
    };
  });
  return <Animated.View style={[styles.bar, { height }, style]} />;
}

const barHeights = Array.from(
  { length: BAR_COUNT },
  (_, i) => 14 + Math.abs(Math.sin(i * 0.75)) * 34,
);

export default function PreviewScreen({ navigation }: any) {
  const { audioPath, recordingTime } = useRecordingStore();
  const { addEntry, entries } = useEntryStore();
  const { user } = useAuthStore();
  const { startPlayback, stopPlayback, currentPosition, duration, isPlaying } =
    usePlayerStore();
  const insets = useSafeAreaInsets();

  const progress = useSharedValue(0);
  const waveAnim = useSharedValue(0);
  const activeAnim = useSharedValue(0);

  useEffect(() => {
    if (duration > 0) {
      progress.value = withTiming(currentPosition / duration, { duration: 100 });
    }
  }, [currentPosition, duration]);

  useEffect(() => {
    activeAnim.value = withTiming(isPlaying ? 1 : 0, { duration: 300 });
    if (isPlaying) {
      waveAnim.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 600, easing: Easing.inOut(Easing.ease) }),
          withTiming(0, { duration: 600, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
    } else {
      waveAnim.value = withTiming(0, { duration: 300 });
    }
  }, [isPlaying]);

  const progressStyle = useAnimatedStyle(() => ({
    width: `${progress.value * 100}%` as any,
  }));

  const play = async () => {
    if (audioPath) await startPlayback(audioPath);
  };

  const saveEntry = () => {
    if (!audioPath || !user) return;
    const title = `Voice Memo ${entries.length + 1}`;
    addEntry({
      id: `entry_${Date.now()}`,
      userId: user.userId,
      audioPath,
      duration: recordingTime,
      createdAt: Date.now(),
      synced: false,
      title,
    });
    navigation.navigate('Home');
  };

  const formatTime = (ms: number) => {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Text style={styles.backBtn}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Preview</Text>
        <View style={styles.headerSpacer} />
      </View>

      {/* Player card */}
      <View style={styles.card}>
        {/* Waveform */}
        <View style={styles.waveform}>
          {barHeights.map((h, i) => (
            <WaveBar
              key={i}
              height={h}
              index={i}
              waveAnim={waveAnim}
              activeAnim={activeAnim}
            />
          ))}
        </View>

        {/* Progress bar */}
        <View style={styles.progressTrack}>
          <Animated.View style={[styles.progressFill, progressStyle]} />
        </View>

        {/* Time */}
        <View style={styles.timeRow}>
          <Text style={styles.timeText}>{formatTime(currentPosition)}</Text>
          <Text style={styles.timeText}>{formatTime(duration || recordingTime)}</Text>
        </View>

        {/* Play / Stop */}
        <TouchableOpacity
          style={[styles.playBtn, isPlaying && styles.playBtnActive]}
          onPress={isPlaying ? stopPlayback : play}
          activeOpacity={0.82}
        >
          <Text style={styles.playBtnText}>{isPlaying ? '■  Stop' : '▶  Play'}</Text>
        </TouchableOpacity>
      </View>

      {/* Actions */}
      <View style={[styles.actions, { paddingBottom: insets.bottom + 20 }]}>
        <TouchableOpacity
          style={styles.saveBtn}
          onPress={saveEntry}
          activeOpacity={0.85}
        >
          <Text style={styles.saveBtnText}>Save entry</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.discardBtn}
          onPress={() => navigation.goBack()}
          activeOpacity={0.8}
        >
          <Text style={styles.discardBtnText}>Discard</Text>
        </TouchableOpacity>
      </View>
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
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 12,
  },
  backBtn: {
    fontSize: 22,
    color: C.muted,
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: C.text,
    letterSpacing: 0.3,
  },
  headerSpacer: {
    width: 24,
  },
  card: {
    flex: 1,
    marginHorizontal: 20,
    marginTop: 16,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 20,
    padding: 24,
    justifyContent: 'center',
    gap: 20,
  },
  waveform: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 56,
    gap: BAR_GAP,
  },
  bar: {
    width: BAR_WIDTH,
    borderRadius: BAR_WIDTH,
    backgroundColor: C.accent,
  },
  progressTrack: {
    height: 2,
    backgroundColor: C.border,
    borderRadius: 1,
    overflow: 'hidden',
  },
  progressFill: {
    height: 2,
    backgroundColor: C.accent,
    borderRadius: 1,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -8,
  },
  timeText: {
    fontSize: 12,
    color: C.muted,
    fontVariant: ['tabular-nums'],
  },
  playBtn: {
    backgroundColor: C.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  playBtnActive: {
    backgroundColor: '#1f1f2e',
    borderWidth: 1,
    borderColor: C.border,
  },
  playBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: C.text,
    letterSpacing: 0.3,
  },
  actions: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 10,
  },
  saveBtn: {
    backgroundColor: C.accent,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
  },
  saveBtnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  discardBtn: {
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: C.border,
  },
  discardBtnText: {
    color: C.muted,
    fontSize: 15,
    fontWeight: '500',
  },
});
