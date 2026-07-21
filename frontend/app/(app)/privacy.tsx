import { View, Text, StyleSheet, ScrollView, Pressable, Linking } from "react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { colors, fonts, spacing } from "@/src/theme";
import { PRIVACY_SECTIONS, PRIVACY_EFFECTIVE, LEGAL_EMAIL, PRIVACY_PHONE } from "@/src/legal";

export default function Privacy() {
  return (
    <View style={styles.container}>
      <ScreenHeader title="Privacy Policy" subtitle={`Effective ${PRIVACY_EFFECTIVE}`} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl }}>
        <Text style={styles.intro}>Privacy Policy for WJD Westtown</Text>
        {PRIVACY_SECTIONS.map((s) => (
          <View key={s.h} style={styles.block}>
            <Text style={styles.h}>{s.h}</Text>
            <Text style={styles.b}>{s.b}</Text>
          </View>
        ))}
        <View style={styles.block}>
          <Text style={styles.h}>Contact</Text>
          <Text style={styles.b}>Questions about this Privacy Policy? Contact WJD Westtown:</Text>
          <Pressable onPress={() => Linking.openURL(`mailto:${LEGAL_EMAIL}`)}>
            <Text style={styles.link}>{LEGAL_EMAIL}</Text>
          </Pressable>
          <Pressable onPress={() => Linking.openURL(`tel:${PRIVACY_PHONE.replace(/-/g, "")}`)}>
            <Text style={styles.link}>{PRIVACY_PHONE}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  intro: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 18, marginBottom: spacing.md },
  block: { marginBottom: spacing.lg },
  h: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 15, marginBottom: 6, letterSpacing: 0.3 },
  b: { color: colors.onSurface2, fontSize: 14, lineHeight: 21 },
  link: { color: colors.brand, fontFamily: fonts.displayBold, fontSize: 15, marginTop: 8 },
});
