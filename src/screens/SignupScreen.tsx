import React, { useState } from 'react';
import {
  View,
  TextInput,
  Text,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { authService } from '../services/authService';

const C = {
  bg: '#09090f',
  surface: '#111118',
  border: 'rgba(255,255,255,0.07)',
  borderError: 'rgba(244,63,94,0.4)',
  text: '#ededf0',
  muted: '#4a4a62',
  accent: '#6366f1',
  danger: '#f43f5e',
};

function parseError(err: unknown): string {
  if (!(err instanceof Error)) return 'Something went wrong. Please try again.';
  switch ((err as any).name) {
    case 'UsernameExistsException':
      return 'An account with this email already exists.';
    case 'InvalidPasswordException':
      return 'Password must be 8+ characters and include uppercase, lowercase, a number, and a symbol.';
    case 'InvalidParameterException':
      return err.message.includes('password')
        ? 'Password must be 8+ characters and include uppercase, lowercase, a number, and a symbol.'
        : 'Please enter a valid email address.';
    case 'NetworkError':
      return 'No internet connection. Please try again.';
    default:
      return err.message || 'Something went wrong. Please try again.';
  }
}

export default function SignupScreen({ navigation }: any) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const insets = useSafeAreaInsets();

  const handleSignup = async () => {
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await authService.signup(email.trim(), password);
      navigation.replace('Login');
    } catch (e) {
      setError(parseError(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.inner}
      >
        <Animated.View entering={FadeIn.delay(80)} style={styles.brand}>
          <Text style={styles.wordmark}>AVAZ</Text>
          <Text style={styles.tagline}>your voice, preserved</Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(220)} style={styles.form}>
          <Text style={styles.title}>Create account</Text>

          <View style={styles.field}>
            <Text style={styles.label}>EMAIL</Text>
            <TextInput
              style={styles.input}
              placeholder="you@example.com"
              placeholderTextColor={C.muted}
              value={email}
              onChangeText={v => { setEmail(v); setError(''); }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>PASSWORD</Text>
            <TextInput
              style={styles.input}
              placeholder="min. 8 characters"
              placeholderTextColor={C.muted}
              secureTextEntry
              value={password}
              onChangeText={v => { setPassword(v); setError(''); }}
            />
          </View>

          {error ? (
            <Animated.View entering={FadeIn} style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </Animated.View>
          ) : null}

          <TouchableOpacity
            style={[styles.primaryBtn, loading && styles.primaryBtnDisabled]}
            onPress={handleSignup}
            activeOpacity={0.82}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>Create account</Text>
            )}
          </TouchableOpacity>
        </Animated.View>

        <Animated.View entering={FadeIn.delay(380)} style={styles.footer}>
          <Text style={styles.footerText}>Already have an account?  </Text>
          <TouchableOpacity onPress={() => navigation.navigate('Login')}>
            <Text style={styles.footerLink}>Sign in</Text>
          </TouchableOpacity>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.bg,
  },
  inner: {
    flex: 1,
    paddingHorizontal: 28,
    justifyContent: 'center',
  },
  brand: {
    marginBottom: 52,
  },
  wordmark: {
    fontSize: 26,
    fontWeight: '700',
    color: C.text,
    letterSpacing: 7,
  },
  tagline: {
    fontSize: 13,
    color: C.muted,
    marginTop: 5,
    letterSpacing: 0.3,
  },
  title: {
    fontSize: 24,
    fontWeight: '600',
    color: C.text,
    marginBottom: 28,
  },
  form: {},
  field: {
    marginBottom: 18,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    color: C.muted,
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  input: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    color: C.text,
  },
  errorBox: {
    backgroundColor: 'rgba(244,63,94,0.08)',
    borderWidth: 1,
    borderColor: C.borderError,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  errorText: {
    fontSize: 13,
    color: C.danger,
    lineHeight: 18,
  },
  primaryBtn: {
    backgroundColor: C.accent,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnDisabled: {
    opacity: 0.6,
  },
  primaryBtnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 36,
  },
  footerText: {
    color: C.muted,
    fontSize: 14,
  },
  footerLink: {
    color: C.accent,
    fontSize: 14,
    fontWeight: '500',
  },
});
