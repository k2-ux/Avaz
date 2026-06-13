import 'react-native-get-random-values';
// @ts-ignore — no type declarations for this polyfill
import 'web-streams-polyfill/dist/polyfill';

import React, { useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import NetInfo from '@react-native-community/netinfo';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Buffer } from 'buffer';

import AppNavigator from './src/navigation/AppNavigator';
import { useAuthStore } from './src/store/authStore';
import { syncEntries } from './src/services/syncService';
import './src/services/amplify';

(globalThis as any).Buffer = (globalThis as any).Buffer || Buffer;

export default function App() {
  const { checkUser } = useAuthStore();

  useEffect(() => {
    async function init() {
      await checkUser();
      const { user } = useAuthStore.getState();
      if (user) syncEntries().catch(console.error);
    }

    init();

    // Re-sync automatically whenever connectivity is restored from offline
    let wasConnected: boolean | null = null;
    const unsubscribe = NetInfo.addEventListener(state => {
      const isNowConnected = Boolean(
        state.isConnected && state.isInternetReachable,
      );

      if (wasConnected === false && isNowConnected) {
        const { user } = useAuthStore.getState();
        if (user) syncEntries().catch(console.error);
      }

      wasConnected = isNowConnected;
    });

    return () => unsubscribe();
  }, []);

  return (
    <GestureHandlerRootView>
      <NavigationContainer>
        <AppNavigator />
      </NavigationContainer>
    </GestureHandlerRootView>
  );
}
