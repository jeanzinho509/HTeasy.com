import { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import '../i18n';
import { loadSavedLanguage } from '../i18n';
import { AuthProvider } from '../contexts/AuthContext';
import { CurrencyProvider } from '../contexts/CurrencyContext';
import { NotificationProvider } from '../contexts/NotificationContext';
import { CartProvider } from '../contexts/CartContext';
import { FirstLaunchPreferencesModal } from '../components/FirstLaunchPreferencesModal';
import { configureForegroundNotifications } from '../lib/pushNotifications';
import { colors } from '../theme/colors';
import { MfaResumeModal } from '../components/MfaResumeModal';


configureForegroundNotifications();

export default function RootLayout() {
  const router = useRouter();

  useEffect(() => {
    loadSavedLanguage();
  }, []);

  useEffect(() => {
    const subscription =
      Notifications.addNotificationResponseReceivedListener((response) => {
        const data = response.notification.request.content.data as
          | { route?: string }
          | undefined;

        if (data?.route === '/seller') {
          router.push('/seller');
        } else if (data?.route === '/catalog') {
          router.push('/(tabs)/catalog');
        } else if (data?.route === '/') {
          router.push('/');
        } else if (data?.route === '/notifications') {
          router.push('/notifications');
        } else if (data?.route === '/orders') {
          router.push('/(tabs)/orders');
        }
      });

    return () => {
      subscription.remove();
    };
  }, [router]);

  return (
    <AuthProvider>
      <CurrencyProvider>
        <NotificationProvider>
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
              <Stack.Screen
                name="notifications"
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="product/[slug]"
                options={{ title: 'HTEasy' }}
              />
              <Stack.Screen name="auth/login" options={{ title: 'HTEasy' }} />
              <Stack.Screen
                name="auth/register"
                options={{ title: 'HTEasy' }}
              />
              <Stack.Screen
                name="auth/verify-email"
                options={{ title: 'HTEasy' }}
              />
              <Stack.Screen
                name="auth/forgot-password"
                options={{ title: 'HTEasy' }}
              />
              <Stack.Screen
                name="payment/[orderId]"
                options={{ title: 'HTEasy' }}
              />
              <Stack.Screen
                name="profile/edit"
                options={{ title: 'HTEasy' }}
              />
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
              <Stack.Screen
                name="seller/index"
                options={{ title: 'HTEasy' }}
              />
              <Stack.Screen
                name="seller/product-form"
                options={{ title: 'HTEasy' }}
              />
              <Stack.Screen name="become-seller" options={{ title: 'HTEasy' }} />
            </Stack>
            <FirstLaunchPreferencesModal />
            <MfaResumeModal/>
          </CartProvider>
        </NotificationProvider>
      </CurrencyProvider>
    </AuthProvider>
  );
}