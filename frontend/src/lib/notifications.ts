import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { storage } from "@/src/utils/storage";
import { apiGet } from "@/src/lib/api";

const WD_TO_EXPO: Record<string, number> = { sun: 1, mon: 2, tue: 3, wed: 4, thu: 5, fri: 6, sat: 7 };

export type Reminder = {
  id: string;
  title: string;
  body: string;
  hour: number;
  minute: number;
  enabled: boolean;
  scheduleAware?: boolean;   // only fire on weekdays a driver is scheduled
  channelId: string;
};

const EOD_BODY = "Turn in cash, submit paperwork, clean the cab, park & report any issues.";

// Morning truck-check + AAA reminder, plus end-of-shift reminders.
export const DEFAULT_REMINDERS: Reminder[] = [
  {
    id: "morning-truck-checks",
    title: "Truck checks + AAA surveys",
    body: "Do the truck check (fluids, tires, lights, walk-around) and remind drivers to ask AAA members for a 5/5 survey — goal 90%.",
    hour: 7,
    minute: 0,
    enabled: true,
    scheduleAware: true,
    channelId: "reminders",
  },
  { id: "eod-5pm", title: "End-of-shift reminder", body: EOD_BODY, hour: 17, minute: 0, enabled: true, channelId: "reminders" },
  { id: "eod-7pm", title: "End-of-shift reminder", body: EOD_BODY, hour: 19, minute: 0, enabled: true, channelId: "reminders" },
  { id: "eod-9pm", title: "End-of-shift reminder", body: EOD_BODY, hour: 21, minute: 0, enabled: true, channelId: "reminders" },
  { id: "eod-1am", title: "End-of-shift reminder", body: EOD_BODY, hour: 1, minute: 0, enabled: true, channelId: "reminders" },
];

const CONFIG_KEY = "reminders_config";

export async function loadReminders(): Promise<Reminder[]> {
  const saved = await storage.getItem(CONFIG_KEY, null as any);
  if (Array.isArray(saved) && saved.length) return saved as Reminder[];
  return DEFAULT_REMINDERS.map((r) => ({ ...r }));
}

export async function saveReminders(reminders: Reminder[]): Promise<void> {
  await storage.setItem(CONFIG_KEY, reminders as any);
}

export function newReminderId(): string {
  return `rem-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

// Show alerts even when the app is in the foreground.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function ensureNotificationPermission(): Promise<{ granted: boolean; canAskAgain: boolean }> {
  if (Platform.OS === "web") return { granted: false, canAskAgain: false };
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return { granted: true, canAskAgain: current.canAskAgain };
  if (!current.canAskAgain) return { granted: false, canAskAgain: false };
  const req = await Notifications.requestPermissionsAsync();
  return { granted: req.granted, canAskAgain: req.canAskAgain };
}

export async function getPermissionStatus(): Promise<{ granted: boolean; canAskAgain: boolean }> {
  if (Platform.OS === "web") return { granted: false, canAskAgain: false };
  const c = await Notifications.getPermissionsAsync();
  return { granted: c.granted, canAskAgain: c.canAskAgain };
}

async function setupChannel() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync("reminders", {
    name: "Reminders",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
  });
}

// Idempotent: cancels all and re-schedules the enabled reminders.
// Schedule-aware reminders fire only on weekdays a driver is scheduled (WEEKLY triggers).
export async function scheduleDailyReminders(reminders?: Reminder[]): Promise<boolean> {
  if (Platform.OS === "web") return false;
  const perm = await ensureNotificationPermission();
  if (!perm.granted) return false;
  await setupChannel();
  const list = (reminders || (await loadReminders())).filter((r) => r.enabled);

  // active weekdays for schedule-aware reminders (fallback: null = schedule daily)
  let activeWeekdays: string[] | null = null;
  if (list.some((r) => r.scheduleAware)) {
    try {
      const res = await apiGet("/schedule/active-weekdays");
      activeWeekdays = (res.data?.weekdays || []) as string[];
    } catch {
      activeWeekdays = null; // offline / error -> fall back to daily
    }
  }

  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const r of list) {
    const content = { title: r.title, body: r.body, sound: true, data: { reminderId: r.id } };
    const chan = Platform.OS === "android" ? r.channelId : undefined;
    if (r.scheduleAware && activeWeekdays !== null) {
      // one WEEKLY trigger per active weekday (skip entirely if no days scheduled)
      for (const wd of activeWeekdays) {
        const weekday = WD_TO_EXPO[wd];
        if (!weekday) continue;
        await Notifications.scheduleNotificationAsync({
          content,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
            weekday, hour: r.hour, minute: r.minute, channelId: chan,
          },
        });
      }
    } else {
      await Notifications.scheduleNotificationAsync({
        content,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: r.hour, minute: r.minute, channelId: chan,
        },
      });
    }
  }
  return true;
}

export async function cancelAllReminders() {
  if (Platform.OS === "web") return;
  await Notifications.cancelAllScheduledNotificationsAsync();
}

export async function scheduledCount(): Promise<number> {
  if (Platform.OS === "web") return 0;
  const list = await Notifications.getAllScheduledNotificationsAsync();
  return list.length;
}
