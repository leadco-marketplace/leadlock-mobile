import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Text } from 'react-native';
import { LiveFeedScreen }    from '@/screens/buyer/LiveFeedScreen';
import { MyLeadsScreen }     from '@/screens/buyer/MyLeadsScreen';
import { AlertsScreen }      from '@/screens/buyer/AlertsScreen';
import { AccountScreen }     from '@/screens/shared/AccountScreen';
import { LeadDetailScreen }  from '@/screens/buyer/LeadDetailScreen';
import { AreaPickerScreen }  from '@/screens/buyer/AreaPickerScreen';
import { AnnouncementsScreen } from '@/screens/buyer/AnnouncementsScreen';
import { HelpSupportScreen } from '@/screens/shared/HelpSupportScreen';
import { GuestLockedScreen } from '@/screens/shared/GuestLockedScreen';
import { useAuth }           from '@/contexts/AuthContext';
import { useTheme }          from '@/contexts/ThemeContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontSize, DarkColors, LightColors, InnerLightColors } from '@/theme';

const Tab   = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function TabIcon({ emoji, focused }: { emoji: string; focused: boolean }) {
  return (
    <Text style={{
      fontSize:  22,
      opacity:   focused ? 1 : 0.65,
      transform: [{ scale: focused ? 1.08 : 1 }],
    }}>
      {emoji}
    </Text>
  );
}

// Guest teaser wrappers — Tab.Screen needs stable component references,
// so define them once at module level rather than inline closures.
const GuestMyLeads = () => <GuestLockedScreen tab="myleads" />;
const GuestAlerts  = () => <GuestLockedScreen tab="alerts"  />;
const GuestAccount = () => <GuestLockedScreen tab="account" />;

/** The four-tab buyer bottom bar. Guests see all tabs, but My Leads /
 *  Alerts / Account open teaser screens with a Sign Up CTA instead. */
function BuyerTabs() {
  const { isGuest } = useAuth();
  const insets = useSafeAreaInsets();
  // Subscribe to the theme so the tab bar RE-RENDERS the instant the mode
  // changes. Reading the mutable module-level `Colors` (as before) left the
  // bar stuck on the old palette until some other re-render — switching tabs —
  // happened to pick up the mutated object. Deriving from the mode-specific
  // palette keyed on `mode` makes the bar update immediately.
  const { mode } = useTheme();
  const C = mode === 'light' ? LightColors : mode === 'inner-light' ? InnerLightColors : DarkColors;
  return (
    // key={mode} fully remounts the tab bar on an appearance change, so it is
    // always rebuilt from the current palette — React Navigation otherwise keeps
    // the bar's background/tint from its first mount even when screenOptions change.
    <Tab.Navigator
      key={mode}
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: C.panel,
          borderTopColor:  'rgba(59,130,246,0.35)',
          borderTopWidth:  1.5,
          paddingBottom:   8 + insets.bottom,
          paddingTop:      4,
          height:          66 + insets.bottom,
          shadowColor:     '#000',
          shadowOffset:    { width: 0, height: -4 },
          shadowOpacity:   0.25,
          shadowRadius:    12,
          elevation:       12,
        },
        tabBarActiveTintColor:   C.orange,
        tabBarInactiveTintColor: C.tabInactive,
        tabBarLabelStyle: {
          fontSize:      FontSize.xs,
          fontWeight:    '700',
          marginTop:     -2,
          letterSpacing: 0.2,
        },
      }}
    >
      <Tab.Screen
        name="LiveFeed"
        component={LiveFeedScreen}
        options={{
          title: 'Live Feed',
          tabBarIcon: ({ focused }) => <TabIcon emoji="⚡" focused={focused} />,
        }}
      />
      <Tab.Screen
        name="MyLeads"
        component={isGuest ? GuestMyLeads : MyLeadsScreen}
        options={{
          title: 'My Leads',
          tabBarIcon: ({ focused }) => <TabIcon emoji="🔓" focused={focused} />,
        }}
      />
      <Tab.Screen
        name="Alerts"
        component={isGuest ? GuestAlerts : AlertsScreen}
        options={{
          title: 'Alerts',
          tabBarIcon: ({ focused }) => <TabIcon emoji="🔔" focused={focused} />,
        }}
      />
      <Tab.Screen
        name="Account"
        component={isGuest ? GuestAccount : AccountScreen}
        options={{
          title: 'Account',
          tabBarIcon: ({ focused }) => <TabIcon emoji="👤" focused={focused} />,
        }}
      />
    </Tab.Navigator>
  );
}

/**
 * BuyerNavigator = Stack wrapping the tab bar + LeadDetail.
 * This allows the detail screen to push on top of (and fully cover) the tabs.
 */
export function BuyerNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="BuyerTabs"   component={BuyerTabs} />
      <Stack.Screen name="LeadDetail"  component={LeadDetailScreen} />
      <Stack.Screen name="AreaPicker"  component={AreaPickerScreen} />
      <Stack.Screen name="Announcements" component={AnnouncementsScreen} />
      <Stack.Screen name="HelpSupport" component={HelpSupportScreen} />
    </Stack.Navigator>
  );
}
