import React, { useEffect, useRef } from 'react';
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
  withSpring,
  interpolate,
  Easing,
  SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';

import { useRecordingStore } from '../store/recordingStore';

const C = {
  bg: '#09090f',
  surface: '#111118',
  border: 'rgba(255,255,255,0.07)',
  text: '#ededf0',
  muted: '#4a4a62',
  accent: '#6366f1',
  accentDim: 'rgba(99,102,241,0.15)',
  danger: '#f43f5e',
  warn: '#f59e0b',
};

const BAR_COUNT = 28;
const BAR_WIDTH = 3;
const BAR_GAP = 3;

// Extracted so useAnimatedStyle is never called inside .map()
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
    const lo = 0.5 + (index % 4) * 0.08;
    const hi = 1.1 + (index % 3) * 0.22;
    const scaleY =
      lo + activeAnim.value * (interpolate(waveAnim.value, [0, 1], [lo, hi]) - lo);
    return {
      transform: [{ scaleY }],
      opacity: 0.15 + activeAnim.value * 0.75,
      backgroundColor: C.accent,
    };
  });
  return <Animated.View style={[styles.bar, { height }, style]} />;
}

const barHeights = Array.from(
  { length: BAR_COUNT },
  (_, i) => 14 + Math.abs(Math.sin(i * 0.7)) * 36,
);

export default function RecordScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();

  const {
    isRecording,
    isPaused,
    recordingTime,
    startRecording,
    stopRecording,
    pauseRecording,
    resumeRecording,
  } = useRecordingStore();

  const waveAnim = useSharedValue(0);
  const activeAnim = useSharedValue(0);
  const pulseAnim = useSharedValue(1);

  useEffect(() => {
    const active = isRecording && !isPaused;
    activeAnim.value = withTiming(active ? 1 : 0, { duration: 350 });

    if (active) {
      waveAnim.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 700, easing: Easing.inOut(Easing.ease) }),
          withTiming(0, { duration: 700, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
      pulseAnim.value = withRepeat(
        withSequence(
          withTiming(1.15, { duration: 900, easing: Easing.inOut(Easing.ease) }),
          withTiming(1, { duration: 900, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
    } else {
      waveAnim.value = withTiming(0, { duration: 300 });
      pulseAnim.value = withSpring(1);
    }
  }, [isRecording, isPaused]);

  const handleStop = async () => {
    await stopRecording();
    navigation.navigate('Preview' as never);
  };

  const formatTime = (ms: number) => {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60)
      .toString()
      .padStart(2, '0')}`;
  };

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseAnim.value }],
  }));

  const recordBtnStyle = useAnimatedStyle(() => ({
    backgroundColor: isRecording
      ? C.danger
      : C.accent,
  }));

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
        <Text style={styles.headerTitle}>Record</Text>
        <View style={styles.headerSpacer} />
      </View>

      {/* Status */}
      <Text style={styles.status}>
        {isRecording
          ? isPaused
            ? 'Paused'
            : 'Recording'
          : 'Ready'}
      </Text>

      {/* Timer */}
      <Text style={styles.timer}>{formatTime(recordingTime)}</Text>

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

      {/* Record button */}
      <View style={styles.recordRow}>
        <Animated.View style={[styles.pulseRing, pulseStyle]} />
        <Animated.View style={[styles.recordBtn, recordBtnStyle]}>
          {!isRecording ? (
            <TouchableOpacity
              style={styles.recordBtnInner}
              onPress={startRecording}
              activeOpacity={0.85}
            >
              <View style={styles.recordDot} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.recordBtnInner}
              onPress={handleStop}
              activeOpacity={0.85}
            >
              <View style={styles.stopSquare} />
            </TouchableOpacity>
          )}
        </Animated.View>
      </View>

      {/* Pause / Resume */}
      {isRecording && (
        <TouchableOpacity
          style={styles.secondaryBtn}
          onPress={isPaused ? resumeRecording : pauseRecording}
          activeOpacity={0.8}
        >
          <Text style={styles.secondaryBtnText}>
            {isPaused ? 'Resume' : 'Pause'}
          </Text>
        </TouchableOpacity>
      )}

      {!isRecording && (
        <Text style={styles.hint}>Tap the button to start recording</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.bg,
    alignItems: 'center',
  },
  header: {
    width: '100%',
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
  status: {
    fontSize: 12,
    fontWeight: '500',
    color: C.muted,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginTop: 24,
  },
  timer: {
    fontSize: 64,
    fontWeight: '200',
    color: C.text,
    letterSpacing: 2,
    marginTop: 8,
    marginBottom: 32,
    fontVariant: ['tabular-nums'],
  },
  waveform: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 60,
    marginBottom: 48,
    gap: BAR_GAP,
  },
  bar: {
    width: BAR_WIDTH,
    borderRadius: BAR_WIDTH,
    backgroundColor: C.accent,
  },
  recordRow: {
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 28,
  },
  pulseRing: {
    position: 'absolute',
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: C.accentDim,
  },
  recordBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  recordBtnInner: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 36,
  },
  recordDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#fff',
  },
  stopSquare: {
    width: 18,
    height: 18,
    borderRadius: 3,
    backgroundColor: '#fff',
  },
  secondaryBtn: {
    paddingVertical: 10,
    paddingHorizontal: 28,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '500',
    color: C.muted,
  },
  hint: {
    fontSize: 13,
    color: C.muted,
    marginTop: 4,
  },
});
