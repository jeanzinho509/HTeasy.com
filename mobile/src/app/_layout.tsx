import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import '../i18n';
import { loadSavedLanguage } from '../i18n';
import { AuthProvider } from '../contexts/AuthContext';
import { CurrencyProvider } from '../contexts/CurrencyContext';
import { CartProvider } from '../contexts/CartContext';
import { FirstLaunchPreferencesModal } from '../components/FirstLaunchPreferencesModal';
import { colors } from '../theme/colors';

export default function RootLayout() {
  useEffect(() => {
    loadSavedLanguage();
  }, []);

  return (
    <AuthProvider>
      <CurrencyProvider>
        <CartProvider>
          <StatusBar style="light" />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: colors.brandPrimary },
              headerTintColor: '#ffffff',
              headerTitleStyle: { fontWeight: '700' },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="product/[slug]" options={{ title: 'HTEasy' }} />
            <Stack.Screen name="auth/login" options={{ title: 'HTEasy' }} />
            <Stack.Screen name="auth/register" options={{ title: 'HTEasy' }} />
            <Stack.Screen
              name="auth/forgot-password"
              options={{ title: 'HTEasy' }}
            />
            <Stack.Screen
              name="payment/[orderId]"
              options={{ title: 'HTEasy' }}
            />
            <Stack.Screen name="profile/edit" options={{ title: 'HTEasy' }} />
            <Stack.Screen
              name="profile/addresses"
              options={{ title: 'HTEasy' }}
            />
            <Stack.Screen
              name="profile/preferences"
              options={{ title: 'HTEasy' }}
            />
            <Stack.Screen
              name="profile/security"
              options={{ title: 'HTEasy' }}
            />
            <Stack.Screen name="seller/index" options={{ title: 'HTEasy' }} />
            <Stack.Screen
              name="seller/product-form"
              options={{ title: 'HTEasy' }}
            />
          </Stack>
          <FirstLaunchPreferencesModal />
        </CartProvider>
      </CurrencyProvider>
    </AuthProvider>
  );
}