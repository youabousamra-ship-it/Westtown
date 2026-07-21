import { View, Text, StyleSheet, ScrollView, Pressable, Linking } from "react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { colors, fonts, spacing } from "@/src/theme";

const EFFECTIVE = "July 21, 2026";

const SECTIONS: { h: string; b: string }[] = [
  {
    h: "Introduction",
    b: "Welcome to WJD Westtown. Your privacy is important to us. This Privacy Policy explains how WJD Westtown (\u201cwe,\u201d \u201cour,\u201d or \u201cus\u201d) collects, uses, stores, and protects your information when you use our mobile application.\n\nWJD Westtown is an internal business management application designed for Westtown Towing personnel. It helps manage operations including cash call tracking, sales tracking, vehicle and truck maintenance, employee management, time clock records, dispatch notes, customer information, equipment management, business reports, and other operational functions. By using the app, you agree to this Privacy Policy.",
  },
  {
    h: "Information We Collect",
    b: "Depending on your role and how you use the app, we may collect:\n\n\u2022 Account Information: name, email address, employee ID, username, encrypted password.\n\u2022 Business Information: cash call records, sales transactions, payment status, customer names and phone numbers, vehicle information, VIN and license plate numbers, service history, dispatch information, driver assignments, work orders.\n\u2022 Vehicle & Equipment: truck maintenance records, mileage, fuel usage, repairs, inspections, equipment inventory.\n\u2022 Employee Information: time clock entries, work schedules, job assignments, performance and training records.\n\u2022 Device Information: device type, OS version, app version, crash reports, diagnostic information.",
  },
  {
    h: "How We Use Your Information",
    b: "We use collected information to operate the application, manage towing operations, track company finances, monitor truck maintenance, improve efficiency, generate reports, authenticate users, provide customer support, maintain system security, and comply with legal obligations.",
  },
  {
    h: "Information Sharing",
    b: "We do not sell your personal information. Information may be shared only: with authorized Westtown Towing employees; with service providers who help operate the application; when required by law; to protect legal rights or investigate fraud; and during a business merger or acquisition if applicable.",
  },
  {
    h: "Data Security",
    b: "We use reasonable administrative, technical, and physical safeguards including encrypted connections (HTTPS/TLS), secure authentication, role-based access controls, password encryption, secure cloud storage, and regular security updates. No method of electronic transmission or storage is completely secure.",
  },
  {
    h: "Data Retention",
    b: "Information is retained only as long as necessary for business operations, legal compliance, accounting requirements, maintenance records, and company reporting. When no longer needed, it will be securely deleted or anonymized where appropriate.",
  },
  {
    h: "Your Rights",
    b: "Depending on applicable law, you may have the right to access your information, correct inaccurate information, request deletion of information, request a copy of your information, request correction of employee records, and contact us regarding privacy concerns. You can delete your own account in-app under More \u2192 Delete My Account. Some requests may be limited by legal or business recordkeeping obligations.",
  },
  {
    h: "Children\u2019s Privacy",
    b: "WJD Westtown is intended solely for business use by authorized users and is not directed to children under 13. We do not knowingly collect personal information from children.",
  },
  {
    h: "Third-Party Services",
    b: "The application may use trusted third-party services for cloud data storage, authentication, crash reporting, and performance monitoring. These providers may process information only as necessary to provide their services and are required to protect it appropriately.",
  },
  {
    h: "Location Information",
    b: "If enabled by your organization or authorized by you, the application may collect location information to support towing operations, dispatching, and vehicle management. Location services can be managed through your device settings where applicable.",
  },
  {
    h: "App Permissions",
    b: "Depending on features you use, the app may request access to: Camera (vehicle photos and documentation), Photos (uploading images), Notifications (dispatch alerts and reminders), Location (dispatch and truck operations), Files and documents (attachments), and Network access (cloud synchronization). Permissions are requested only when needed.",
  },
  {
    h: "Changes to This Policy",
    b: "We may update this Privacy Policy from time to time. Updates will be reflected by revising the Effective Date. Continued use after changes constitutes acceptance of the updated policy.",
  },
  {
    h: "California & International",
    b: "California residents may have additional rights under the CCPA/CPRA, subject to legal exceptions. If the application is accessed outside the United States, your information may be transferred to and processed in the United States, where privacy laws may differ.",
  },
];

export default function Privacy() {
  return (
    <View style={styles.container}>
      <ScreenHeader title="Privacy Policy" subtitle={`Effective ${EFFECTIVE}`} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl }}>
        <Text style={styles.intro}>Privacy Policy for WJD Westtown</Text>
        {SECTIONS.map((s) => (
          <View key={s.h} style={styles.block}>
            <Text style={styles.h}>{s.h}</Text>
            <Text style={styles.b}>{s.b}</Text>
          </View>
        ))}
        <View style={styles.block}>
          <Text style={styles.h}>Contact</Text>
          <Text style={styles.b}>Questions about this Privacy Policy? Contact WJD Westtown:</Text>
          <Pressable onPress={() => Linking.openURL("mailto:westownphotos@gmail.com")}>
            <Text style={styles.link}>westownphotos@gmail.com</Text>
          </Pressable>
          <Pressable onPress={() => Linking.openURL("tel:8105693119")}>
            <Text style={styles.link}>810-569-3119</Text>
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
