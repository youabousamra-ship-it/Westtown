import { View, Text, StyleSheet, ScrollView, Pressable, Linking } from "react-native";
import { Mail, Phone } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { colors, fonts, spacing } from "@/src/theme";

export default function Support() {
  return (
    <View style={styles.container}>
      <ScreenHeader title="Help & Support" subtitle="WJD Westtown" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}>
        <Text style={styles.intro}>
          Need help with the app, or have a question about your account or data? Reach out and we&apos;ll get back to you.
        </Text>

        <Pressable testID="support-email" onPress={() => Linking.openURL("mailto:westownphotos@gmail.com")} style={styles.card}>
          <View style={styles.iconBox}>
            <Mail size={22} color={colors.brand} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Email Support</Text>
            <Text style={styles.value}>westownphotos@gmail.com</Text>
          </View>
        </Pressable>

        <Pressable testID="support-phone" onPress={() => Linking.openURL("tel:8105693119")} style={styles.card}>
          <View style={styles.iconBox}>
            <Phone size={22} color={colors.brand} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Call Us</Text>
            <Text style={styles.value}>810-569-3119</Text>
          </View>
        </Pressable>

        <Pressable testID="support-privacy" onPress={() => Linking.openURL("mailto:westownphotos@gmail.com?subject=Privacy%20Request")} style={styles.card}>
          <View style={styles.iconBox}>
            <Mail size={22} color={colors.brand} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Privacy / Data Requests</Text>
            <Text style={styles.value}>Request access, correction, or deletion</Text>
          </View>
        </Pressable>

        <Text style={styles.note}>
          This app is for internal use by authorized Westtown Towing staff only.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  intro: { color: colors.onSurface2, fontSize: 14, lineHeight: 21 },
  card: { flexDirection: "row", alignItems: "center", gap: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md },
  iconBox: { height: 46, width: 46, borderWidth: 1, borderColor: colors.brand, alignItems: "center", justifyContent: "center" },
  label: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 16 },
  value: { color: colors.faint, fontSize: 13, marginTop: 2 },
  note: { color: colors.faint, fontSize: 12, marginTop: spacing.md, textAlign: "center" },
});
