import { Redirect, Tabs } from "expo-router";
import { Banknote, FileCheck2, Navigation, User } from "lucide-react-native";
import { useRyvvAuth, useRyvvTheme } from "@ryvv/mobile-core";

export default function DriverTabsLayout() {
  const { session, bootstrapping } = useRyvvAuth();
  const { theme } = useRyvvTheme();

  if (!bootstrapping && !session) {
    return <Redirect href="/auth" />;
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
          title: "Drive",
          tabBarIcon: ({ color }) => <Navigation size={20} color={color} />
        }}
      />
      <Tabs.Screen
        name="kyc"
        options={{
          title: "KYC & Car",
          tabBarIcon: ({ color }) => <FileCheck2 size={20} color={color} />
        }}
      />
      <Tabs.Screen
        name="earnings"
        options={{
          title: "Earnings",
          tabBarIcon: ({ color }) => <Banknote size={20} color={color} />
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
