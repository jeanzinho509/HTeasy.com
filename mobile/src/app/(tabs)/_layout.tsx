import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  Grid2x2,
  Home,
  Package,
  ShoppingCart,
  User,
} from 'lucide-react-native';
import { useCart } from '../../contexts/CartContext';
import { colors } from '../../theme/colors';
import { FirstLaunchPreferencesModal } from '../components/FirstLaunchPreferencesModal';

export default function TabsLayout() {
  const { t } = useTranslation();
  const { cart } = useCart();

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.brandPrimary },
        headerTintColor: '#ffffff',
        headerTitleStyle: { fontWeight: '800' },
        tabBarActiveTintColor: colors.brandPrimary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: 60,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'HTEasy',
          headerShown: false,
          tabBarLabel: t('product.home'),
          tabBarIcon: ({ color, size }) => <Home size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="catalog"
        options={{
          title: t('catalog.title'),
          tabBarLabel: t('header.catalog'),
          tabBarIcon: ({ color, size }) => (
            <Grid2x2 size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="cart"
        options={{
          title: t('cart.title'),
          tabBarLabel: t('header.cartAria'),
          tabBarBadge: cart.itemCount > 0 ? cart.itemCount : undefined,
          tabBarBadgeStyle: {
            backgroundColor: colors.brandHighlight,
            color: colors.brandSecondary,
            fontWeight: '800',
            fontSize: 11,
          },
          tabBarIcon: ({ color, size }) => (
            <ShoppingCart size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: t('orders.title'),
          tabBarLabel: t('header.orders'),
          tabBarIcon: ({ color, size }) => (
            <Package size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('profile.title'),
          tabBarLabel: t('header.profile'),
          tabBarIcon: ({ color, size }) => <User size={size} color={color} />,
        }}
      />
    </Tabs>
  );
}