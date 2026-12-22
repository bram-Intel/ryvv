import { Redirect, Tabs } from "expo-router";
import { Home, ReceiptText, UserCircle2 } from "lucide-react-native";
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
          paddingTop: 6,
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
          title: "Home",
          tabBarIcon: ({ color }) => <Home size={21} color={color} />
        }}
      />
      <Tabs.Screen
        name="activity"
        options={{
          title: "Activity",
          tabBarIcon: ({ color }) => <ReceiptText size={21} color={color} />
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: "Account",
          tabBarIcon: ({ color }) => <UserCircle2 size={21} color={color} />
        }}
      />
    </Tabs>
  );
}
