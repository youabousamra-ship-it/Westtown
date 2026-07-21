import { useEffect, useState } from "react";
import { Redirect } from "expo-router";
import { View, ActivityIndicator, StyleSheet } from "react-native";
import { useAuth } from "@/src/context/AuthContext";
import { storage } from "@/src/utils/storage";
import { TOS_KEY } from "./consent";
import { colors } from "@/src/theme";

export default function Index() {
  const { user, ready } = useAuth();
  const [consent, setConsent] = useState<boolean | null>(null);

  useEffect(() => {
    storage.getItem(TOS_KEY, false).then((v) => setConsent(!!v));
  }, []);

  if (!ready || consent === null) {
    return (
      <View style={styles.center} testID="boot-loader">
        <ActivityIndicator color={colors.brand} size="large" />
      </View>
    );
  }
  if (!consent) return <Redirect href="/consent" />;
  return <Redirect href={user ? "/(app)" : "/login"} />;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
});
