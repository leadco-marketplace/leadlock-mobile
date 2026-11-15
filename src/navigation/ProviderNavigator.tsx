import React from 'react';
import { createBottomTabNavigator }  from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Text } from 'react-native';
import { MySubmissionsScreen } from '@/screens/provider/MySubmissionsScreen';
import { SubmitLeadScreen }    from '@/screens/provider/SubmitLeadScreen';
import { LeadChatScreen }      from '@/screens/provider/LeadChatScreen';
import { ReachChatScreen }     from '@/screens/provider/ReachChatScreen';
import { ReachInboxScreen }    from '@/screens/provider/ReachInboxScreen';
import { AnnouncementsScreen } from '@/screens/buyer/AnnouncementsScreen';
import { HelpSupportScreen }   from '@/screens/shared/HelpSupportScreen';
import { AccountScreen }       from '@/screens/shared/AccountScreen';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/contexts/ThemeContext';
import { FontSize, DarkColors, LightColors, InnerLightColors } from '@/theme';
import type { ThemeMode } from '@/theme';

// Pick the palette for the active mode. Used so the tab bar + stack backgrounds
// re-render on a theme switch instead of staying stuck on the mutable `Colors`.
function paletteFor(mode: ThemeMode) {
  return mode === 'light' ? LightColors : mode === 'inner-light' ? InnerLightColors : DarkColors;
}

const Tab   = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function TabIcon({ emoji, focused }: { emoji: string; focused: boolean }) {
  return <Text style={{ fontSize: 22, opacity: focused ? 1 : 0.5 }}>{emoji}</Text>;
}

// Wrap My Submissions + Submit Lead in a stack so Submit is accessible from the tab
function SubmissionsStack() {
  const { mode } = useTheme();
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: paletteFor(mode).bg } }}>
      <Stack.Screen name="MySubmissions" component={MySubmissionsScreen} />
      <Stack.Screen name="SubmitLead"    component={SubmitLeadScreen}    />
      <Stack.Screen name="LeadChat"      component={LeadChatScreen}      />
      <Stack.Screen name="ReachChat"     component={ReachChatScreen}     />
      <Stack.Screen name="Announcements" component={AnnouncementsScreen} />
      <Stack.Screen name="HelpSupport"   component={HelpSupportScreen}   />
    </Stack.Navigator>
  );
}

// Messages inbox tab → buyer reachability chats. ReachChat lives here too so
// the inbox (and a push deep-link) can open a thread within this stack.
function MessagesStack() {
  const { mode } = useTheme();
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: paletteFor(mode).bg } }}>
      <Stack.Screen name="ReachInbox" component={ReachInboxScreen} />
      <Stack.Screen name="ReachChat"  component={ReachChatScreen}  />
    </Stack.Navigator>
  );
}

export function ProviderNavigator() {
  const insets = useSafeAreaInsets();
  // Subscribe to the theme so the bottom tab bar updates the instant the mode
  // changes (previously it read the mutable `Colors` and stayed on the old
  // palette until another re-render — switching tabs — happened to run).
  const { mode } = useTheme();
  const C = paletteFor(mode);
  return (
    // key={mode} fully remounts the tab bar on an appearance change so it is
    // always rebuilt from the current palette (RN otherwise keeps the first
    // mount's background/tint even when screenOptions change).
    <Tab.Navigator
      key={mode}
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: C.panel,
          borderTopColor:  'rgba(59,130,246,0.30)',
          borderTopWidth:  1,
          paddingBottom:   8 + insets.bottom,
          height:          62 + insets.bottom,
        },
        tabBarActiveTintColor:   C.orange,
        tabBarInactiveTintColor: C.tabInactive,
        tabBarLabelStyle: { fontSize: FontSize.xs - 1, fontWeight: '600', marginTop: -2 },
      }}
    >
      <Tab.Screen
        name="SubmissionsTab"
        component={SubmissionsStack}
        options={{
          title: 'My Leads',
          tabBarIcon: ({ focused }) => <TabIcon emoji="📋" focused={focused} />,
        }}
      />
      <Tab.Screen
        name="SubmitLeadTab"
        component={SubmitLeadScreen}
        options={{
          title: 'Submit Lead',
          tabBarIcon: ({ focused }) => <TabIcon emoji="➕" focused={focused} />,
        }}
      />
      <Tab.Screen
        name="MessagesTab"
        component={MessagesStack}
        options={{
          title: 'Messages',
          tabBarIcon: ({ focused }) => <TabIcon emoji="💬" focused={focused} />,
        }}
      />
      <Tab.Screen
        name="AccountTab"
        component={AccountScreen}
        options={{
          title: 'Account',
          tabBarIcon: ({ focused }) => <TabIcon emoji="👤" focused={focused} />,
        }}
      />
    </Tab.Navigator>
  );
}
