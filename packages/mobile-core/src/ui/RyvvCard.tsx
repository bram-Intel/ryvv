import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { RYVV_RADII } from "@ryvv/ui-tokens";
import { useRyvvTheme } from "../theme/ThemeProvider";

export function RyvvCard({
  children,
  elevated = false,
  brandBorder = false,
  style
}: {
  children: React.ReactNode;
  elevated?: boolean;
  brandBorder?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useRyvvTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: elevated ? theme.bg.surfaceElevated : theme.bg.surface,
          borderColor: brandBorder ? theme.border.brand : theme.border.subtle
        },
        style
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RYVV_RADII.card,
    borderWidth: 1,
    padding: 16
  }
});
