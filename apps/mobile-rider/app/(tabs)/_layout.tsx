import { Redirect, Tabs } from "expo-router";
import { Car, LayoutGrid, User, Wallet } from "lucide-react-native";
import { useRyvvAuth, useRyvvTheme } from "@ryvv/mobile-core";

export default function RiderTabsLayout() {
  const { session, bootstrapping } = useRyvvAuth();
  const { theme } = useRyvvTheme();

  if (!bootstrapping && !session) {
    return <Redirect href="/onboarding" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.brand.primary,
        tabBarInactiveTintColor: theme.text.muted,
        tabBarStyle: {
          backgroundColor: theme.bg.surfaceElevated,
          borderTopColor: theme.border.subtle,
          minHeight: 74,
          height: 74,
          paddingTop: 4,
          paddingBottom: 14
        },
        tabBarItemStyle: {
          justifyContent: "center",
          paddingVertical: 0
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "700",
          lineHeight: 15,
          marginBottom: 2
        }
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Ride",
          tabBarIcon: ({ color }) => <Car size={20} color={color} />
        }}
      />
      <Tabs.Screen
        name="services"
        options={{
          title: "Services",
          tabBarIcon: ({ color }) => <LayoutGrid size={20} color={color} />
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{
          title: "Wallet",
          tabBarIcon: ({ color }) => <Wallet size={20} color={color} />
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Profile",
          tabBarIcon: ({ color }) => <User size={20} color={color} />
        }}
      />
    </Tabs>
  );
}
