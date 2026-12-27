import { useEffect, useRef } from "react";
import { Redirect, Tabs } from "expo-router";
import { Animated, Platform, StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import {
  RyvvAccountIcon,
  RyvvActivityIcon,
  RyvvHomeIcon,
  useRyvvAuth,
  useRyvvTheme
} from "@ryvv/mobile-core";

function TabGlyph({
  focused,
  accent,
  children
}: {
  focused: boolean;
  accent: string;
  children: React.ReactNode;
}) {
  const iconScale = useRef(new Animated.Value(focused ? 1.08 : 1)).current;
  const barScale = useRef(new Animated.Value(focused ? 1 : 0.01)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(iconScale, {
        toValue: focused ? 1.08 : 1,
        tension: 220,
        friction: 14,
        useNativeDriver: true
      }),
      Animated.spring(barScale, {
        toValue: focused ? 1 : 0.01,
        tension: 180,
        friction: 15,
        useNativeDriver: true
      })
    ]).start();
  }, [barScale, focused, iconScale]);

  return (
    <View style={styles.tabWrap}>
      <Animated.View
        style={[
          styles.activeDot,
          {
            backgroundColor: focused ? accent : "transparent",
            transform: [{ scaleX: barScale }]
          }
        ]}
      />
      <Animated.View style={{ transform: [{ scale: iconScale }] }}>{children}</Animated.View>
    </View>
  );
}

export default function RiderTabsLayout() {
  const { session, bootstrapping } = useRyvvAuth();
  const { theme } = useRyvvTheme();

  if (!bootstrapping && !session) {
    return <Redirect href="/onboarding" />;
  }

  const fireTabHaptic = () => {
    if (Platform.OS !== "web") {
      void Haptics.selectionAsync().catch(() => undefined);
    }
  };

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.brand.velocitySky,
        tabBarInactiveTintColor: theme.text.muted,
        tabBarStyle: {
          backgroundColor: theme.bg.surfaceElevated,
          borderTopColor: theme.border.subtle,
          borderTopWidth: 1,
          minHeight: 76,
          height: 76,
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
      screenListeners={{
        tabPress: fireTabHaptic
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: ({ color, focused }) => (
            <TabGlyph focused={focused} accent={theme.brand.velocitySky}>
              <RyvvHomeIcon
                size={22}
                color={typeof color === "string" ? color : theme.text.muted}
                filled={focused}
              />
            </TabGlyph>
          )
        }}
      />
      <Tabs.Screen
        name="activity"
        options={{
          title: "Activity",
          tabBarIcon: ({ color, focused }) => (
            <TabGlyph focused={focused} accent={theme.brand.velocitySky}>
              <RyvvActivityIcon
                size={22}
                color={typeof color === "string" ? color : theme.text.muted}
                filled={focused}
              />
            </TabGlyph>
          )
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: "Account",
          tabBarIcon: ({ color, focused }) => (
            <TabGlyph focused={focused} accent={theme.brand.velocitySky}>
              <RyvvAccountIcon
                size={22}
                color={typeof color === "string" ? color : theme.text.muted}
                filled={focused}
              />
            </TabGlyph>
          )
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabWrap: {
    alignItems: "center",
    gap: 3
  },
  activeDot: {
    width: 20,
    height: 3,
    borderRadius: 2
  }
});
