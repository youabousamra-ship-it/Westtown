import { Stack, Redirect } from "expo-router";
import { View } from "react-native";
import { useAuth } from "@/src/context/AuthContext";
import SecurityOverlay from "@/src/components/SecurityOverlay";
import { colors } from "@/src/theme";

export default function AppLayout() {
  const { user, ready } = useAuth();
  if (!ready) return null;
  if (!user) return <Redirect href="/login" />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.surface },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="wizard" options={{ presentation: "modal" }} />
        <Stack.Screen name="charge" options={{ presentation: "modal" }} />
        <Stack.Screen name="payout" options={{ presentation: "modal" }} />
        <Stack.Screen name="manage" options={{ presentation: "modal" }} />
        <Stack.Screen name="more" options={{ presentation: "modal" }} />
        <Stack.Screen name="analytics" options={{ presentation: "modal" }} />
        <Stack.Screen name="timeclock" options={{ presentation: "modal" }} />
        <Stack.Screen name="employees" options={{ presentation: "modal" }} />
        <Stack.Screen name="fleet" options={{ presentation: "modal" }} />
        <Stack.Screen name="storage" options={{ presentation: "modal" }} />
        <Stack.Screen name="safety" options={{ presentation: "modal" }} />
        <Stack.Screen name="reminders" options={{ presentation: "modal" }} />
        <Stack.Screen name="scorecard" options={{ presentation: "modal" }} />
        <Stack.Screen name="surveys" options={{ presentation: "modal" }} />
        <Stack.Screen name="labor" options={{ presentation: "modal" }} />
        <Stack.Screen name="fuel" options={{ presentation: "modal" }} />
        <Stack.Screen name="training" options={{ presentation: "modal" }} />
        <Stack.Screen name="crm" options={{ presentation: "modal" }} />
        <Stack.Screen name="assistant" options={{ presentation: "modal" }} />
        <Stack.Screen name="complaints" options={{ presentation: "modal" }} />
        <Stack.Screen name="expenses" options={{ presentation: "modal" }} />
        <Stack.Screen name="security" options={{ presentation: "modal" }} />
        <Stack.Screen name="drivers" options={{ presentation: "modal" }} />
        <Stack.Screen name="voided" options={{ presentation: "modal" }} />
        <Stack.Screen name="settings" options={{ presentation: "modal" }} />
        <Stack.Screen name="privacy" options={{ presentation: "modal" }} />
        <Stack.Screen name="terms" options={{ presentation: "modal" }} />
        <Stack.Screen name="support" options={{ presentation: "modal" }} />
        <Stack.Screen name="employee/[name]" options={{ presentation: "modal" }} />
      </Stack>
      <SecurityOverlay name={user.name} role={user.role} />
    </View>
  );
}
