import { useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator, ScrollView } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Sparkles, Send, Bot } from "lucide-react-native";
import ScreenHeader from "@/src/components/ScreenHeader";
import { mutate, errorMessage } from "@/src/lib/api";
import { useToast } from "@/src/context/ToastContext";
import { colors, fonts, spacing } from "@/src/theme";

const SUGGESTIONS = [
  "What were our sales this month?",
  "Compare this month to last month",
  "How is this year tracking so far?",
  "Find unpaid invoices",
  "Who is my top driver this month?",
  "Which trucks need attention?",
];

type Msg = { role: "user" | "ai"; text: string };

export default function Assistant() {
  const toast = useToast();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || loading) return;
    setInput("");
    setMessages((m) => [...m, { role: "user", text: question }]);
    setLoading(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    try {
      const r = await mutate("POST", "/ai/ask", { question, session_id: sessionId });
      if (r.queued) { toast.show("You're offline — the assistant needs a connection", "info"); setLoading(false); return; }
      setSessionId(r.data.session_id);
      setMessages((m) => [...m, { role: "ai", text: r.data.answer }]);
    } catch (e) {
      setMessages((m) => [...m, { role: "ai", text: `Sorry — ${errorMessage(e)}` }]);
    }
    setLoading(false);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title="AI Assistant" subtitle="Ask about your business" />
      <KeyboardAwareScrollView
        ref={scrollRef as any}
        bottomOffset={80}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 20 }}
        testID="assistant-scroll"
      >
        {messages.length === 0 && (
          <View style={styles.intro}>
            <View style={styles.introIcon}><Sparkles size={28} color={colors.brand} /></View>
            <Text style={styles.introTitle}>Ask me anything about West Town Towing</Text>
            <Text style={styles.introSub}>I read your live data — today, this week, month, year & last month.</Text>
            <View style={styles.suggWrap}>
              {SUGGESTIONS.map((s) => (
                <Pressable key={s} testID={`sugg-${s.slice(0, 8)}`} onPress={() => ask(s)} style={styles.sugg}>
                  <Text style={styles.suggText}>{s}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
        {messages.map((m, i) => (
          <View key={i} style={[styles.bubbleWrap, m.role === "user" ? styles.userWrap : styles.aiWrap]}>
            {m.role === "ai" && <View style={styles.aiIcon}><Bot size={16} color={colors.brand} /></View>}
            <View style={[styles.bubble, m.role === "user" ? styles.userBubble : styles.aiBubble]}>
              <Text style={[styles.bubbleText, m.role === "user" && { color: colors.onBrand }]}>{m.text}</Text>
            </View>
          </View>
        ))}
        {loading && (
          <View style={[styles.bubbleWrap, styles.aiWrap]}>
            <View style={styles.aiIcon}><Bot size={16} color={colors.brand} /></View>
            <View style={[styles.bubble, styles.aiBubble]}><ActivityIndicator color={colors.brand} /></View>
          </View>
        )}
      </KeyboardAwareScrollView>
      <View style={styles.inputBar}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder="Ask a question…"
          placeholderTextColor={colors.faint}
          multiline
          testID="assistant-input"
          onSubmitEditing={() => ask(input)}
        />
        <Pressable testID="assistant-send" onPress={() => ask(input)} disabled={loading || !input.trim()} style={[styles.sendBtn, (loading || !input.trim()) && { opacity: 0.4 }]}>
          <Send size={18} color={colors.onBrand} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  intro: { alignItems: "center", paddingVertical: spacing.xl, gap: spacing.sm },
  introIcon: { height: 64, width: 64, borderWidth: 1, borderColor: colors.brand, alignItems: "center", justifyContent: "center" },
  introTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 17, textAlign: "center", marginTop: spacing.sm },
  introSub: { color: colors.faint, fontSize: 13, textAlign: "center" },
  suggWrap: { gap: spacing.sm, marginTop: spacing.lg, width: "100%" },
  sugg: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, padding: spacing.md },
  suggText: { color: colors.onSurface2, fontSize: 14 },
  bubbleWrap: { flexDirection: "row", gap: spacing.sm, maxWidth: "100%" },
  userWrap: { justifyContent: "flex-end" },
  aiWrap: { justifyContent: "flex-start" },
  aiIcon: { height: 30, width: 30, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", marginTop: 2 },
  bubble: { padding: spacing.md, maxWidth: "82%" },
  userBubble: { backgroundColor: colors.brand },
  aiBubble: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border },
  bubbleText: { color: colors.onSurface2, fontSize: 14, lineHeight: 20 },
  inputBar: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, padding: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  input: { flex: 1, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, fontSize: 15, paddingHorizontal: spacing.md, paddingTop: spacing.sm, minHeight: 48, maxHeight: 120 },
  sendBtn: { height: 48, width: 48, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" },
});
