import React from 'react';
import { Text } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BuyHomeScreen } from '@/screens/buy/BuyHomeScreen';
import { SellHomeScreen } from '@/screens/sell/SellHomeScreen';
import { WalletScreen } from '@/screens/wallet/WalletScreen';
import { InboxScreen } from '@/screens/inbox/InboxScreen';
import { AccountScreen } from '@/screens/shared/AccountScreen';
import { LeadDetailScreen } from '@/screens/buyer/LeadDetailScreen';
import { AreaPickerScreen } from '@/screens/buyer/AreaPickerScreen';
import { AnnouncementsScreen } from '@/screens/buyer/AnnouncementsScreen';
import { HelpSupportScreen } from '@/screens/shared/HelpSupportScreen';
import { AlertsScreen } from '@/screens/buyer/AlertsScreen';
import { CallStatsScreen } from '@/screens/buyer/CallStatsScreen';
import { SubmitLeadScreen } from '@/screens/provider/SubmitLeadScreen';
import { LeadChatScreen } from '@/screens/provider/LeadChatScreen';
import { MySubmissionsScreen } from '@/screens/provider/MySubmissionsScreen';
import { ReachInboxScreen } from '@/screens/provider/ReachInboxScreen';
import { ReachChatScreen } from '@/screens/provider/ReachChatScreen';
import { TextToSubmitScreen } from '@/screens/seller/TextToSubmitScreen';
import { PayoutScreen } from '@/screens/seller/PayoutScreen';
import { ProviderAreasScreen } from '@/screens/seller/ProviderAreasScreen';
import { ApiWidgetScreen } from '@/screens/seller/ApiWidgetScreen';
import { SavedCardsScreen } from '@/screens/wallet/SavedCardsScreen';
import { CallingPhonesScreen } from '@/screens/shared/CallingPhonesScreen';
import { PhoneVerifyScreen } from '@/screens/shared/PhoneVerifyScreen';
import { GuestLockedScreen } from '@/screens/shared/GuestLockedScreen';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { FontSize, DarkColors, LightColors, InnerLightColors } from '@/theme';
import type { ThemeMode } from '@/theme';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function paletteFor(mode: ThemeMode) {
  return mode === 'light' ? LightColors : mode === 'inner-light' ? InnerLightColors : DarkColors;
}

function TabIcon({ emoji, focused }: { emoji: string; focused: boolean }) {
  return (
    <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.6, transform: [{ scale: focused ? 1.08 : 1 }] }}>
      {emoji}
    </Text>
  );
}

const GuestWallet = () => <GuestLockedScreen tab="wallet" />;
const GuestInbox = () => <GuestLockedScreen tab="inbox" />;
const GuestAccount = () => <GuestLockedScreen tab="account" />;
const GuestSell = () => <GuestLockedScreen tab="sell" />;

function MainTabs() {
  const { isGuest } = useAuth();
  const insets = useSafeAreaInsets();
  const { mode } = useTheme();
  const C = paletteFor(mode);

  return (
    <Tab.Navigator
      key={mode}
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: C.panel,
          borderTopColor: 'rgba(59,130,246,0.35)',
          borderTopWidth: 1.5,
          paddingBottom: 8 + insets.bottom,
          paddingTop: 4,
          height: 66 + insets.bottom,
        },
        tabBarActiveTintColor: C.orange,
        tabBarInactiveTintColor: C.tabInactive,
        tabBarLabelStyle: { fontSize: FontSize.xs, fontWeight: '700', marginTop: -2 },
      }}
    >
      <Tab.Screen name="Buy" component={BuyHomeScreen} options={{ tabBarIcon: ({ focused }) => <TabIcon emoji="⚡" focused={focused} />, tabBarAccessibilityLabel: 'Buy leads' }} />
      <Tab.Screen name="Sell" component={isGuest ? GuestSell : SellHomeScreen} options={{ tabBarIcon: ({ focused }) => <TabIcon emoji="💼" focused={focused} />, tabBarAccessibilityLabel: 'Sell leads' }} />
      <Tab.Screen name="Wallet" component={isGuest ? GuestWallet : WalletScreen} options={{ tabBarIcon: ({ focused }) => <TabIcon emoji="💳" focused={focused} />, tabBarAccessibilityLabel: 'Wallet' }} />
      <Tab.Screen name="Inbox" component={isGuest ? GuestInbox : InboxScreen} options={{ tabBarIcon: ({ focused }) => <TabIcon emoji="🔔" focused={focused} />, tabBarAccessibilityLabel: 'Inbox' }} />
      <Tab.Screen name="Account" component={isGuest ? GuestAccount : AccountScreen} options={{ tabBarIcon: ({ focused }) => <TabIcon emoji="👤" focused={focused} />, tabBarAccessibilityLabel: 'Account' }} />
    </Tab.Navigator>
  );
}

export function MainNavigator() {
  const { mode } = useTheme();
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, gestureEnabled: true, contentStyle: { backgroundColor: paletteFor(mode).bg } }}>
      <Stack.Screen name="MainTabs" component={MainTabs} />
      <Stack.Screen name="LeadDetail" component={LeadDetailScreen} />
      <Stack.Screen name="AreaPicker" component={AreaPickerScreen} />
      <Stack.Screen name="Announcements" component={AnnouncementsScreen} />
      <Stack.Screen name="HelpSupport" component={HelpSupportScreen} />
      <Stack.Screen name="AlertSettings" component={AlertsScreen} />
      <Stack.Screen name="CallStats" component={CallStatsScreen} />
      <Stack.Screen name="SubmitLead" component={SubmitLeadScreen} />
      <Stack.Screen name="LeadChat" component={LeadChatScreen} />
      <Stack.Screen name="MySubmissions" component={MySubmissionsScreen} />
      <Stack.Screen name="Messages" component={ReachInboxScreen} />
      <Stack.Screen name="ReachChat" component={ReachChatScreen} />
      <Stack.Screen name="TextToSubmit" component={TextToSubmitScreen} />
      <Stack.Screen name="Payout" component={PayoutScreen} />
      <Stack.Screen name="ProviderAreas" component={ProviderAreasScreen} />
      <Stack.Screen name="ApiWidget" component={ApiWidgetScreen} />
      <Stack.Screen name="SavedCards" component={SavedCardsScreen} />
      <Stack.Screen name="CallingPhones" component={CallingPhonesScreen} />
      <Stack.Screen name="PhoneVerify" component={PhoneVerifyScreen} />
    </Stack.Navigator>
  );
}
