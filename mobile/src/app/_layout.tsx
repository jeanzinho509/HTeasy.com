import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import '../i18n';
import { loadSavedLanguage } from '../i18n';
import { AuthProvider } from '../contexts/AuthContext';
import { CurrencyProvider } from '../contexts/CurrencyContext';
import { colors } from '../theme/colors';

export default function RootLayout() {
  useEffect(() => {
    loadSavedLanguage();
  }, []);

  return (
    <AuthProvider>
      <CurrencyProvider>
        <StatusBar style="light" backgroundColor={colors.brandPrimary} />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.brandPrimary },
            headerTintColor: '#ffffff',
            headerTitleStyle: { fontWeight: '700' },
          }}
        >
          <Stack.Screen name="index" options={{ title: 'HTEasy' }} />
        </Stack>
      </CurrencyProvider>
    </AuthProvider>
  );
}