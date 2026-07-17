// Westtown Towing API client with offline read-cache + write-queue.
// - Reuses the existing production backend as-is (Bearer token auth).
// - GETs are cached; served from cache when the network is unreachable.
// - Mutations are attempted live; when offline they are queued and replayed
//   on reconnect. Created entries use a temp local id that is remapped to the
//   real server id during replay so follow-up patches resolve correctly.

import { storage } from "@/src/utils/storage";
import { genId } from "@/src/lib/format";

export const API_BASE = `${process.env.EXPO_PUBLIC_BACKEND_URL}/api`;

const TOKEN_KEY = "wt_access_token";
const QUEUE_KEY = "wt_sync_queue";

let authToken: string | null = null;

export async function loadToken(): Promise<string | null> {
  authToken = (await storage.secureGet(TOKEN_KEY, "")) || null;
  return authToken;
}
export async function setToken(t: string) {
  authToken = t;
  await storage.secureSet(TOKEN_KEY, t);
}
export async function clearToken() {
  authToken = null;
  await storage.secureRemove(TOKEN_KEY);
}
export function getToken() {
  return authToken;
}

export type ApiError = { status: number; data: any };
function isNetworkError(e: any): boolean {
  return !(e && typeof e.status === "number");
}
export function errorMessage(e: any): string {
  const detail = e?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail))
    return detail.map((x) => x?.msg || "").filter(Boolean).join(" ") || "Request failed";
  if (detail?.msg) return detail.msg;
  return "Something went wrong. Please try again.";
}

function qs(params?: Record<string, any>): string {
  if (!params) return "";
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

async function raw(method: string, path: string, opts: { params?: any; body?: any } = {}) {
  const url = API_BASE + path + qs(opts.params);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const res = await fetch(url, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) throw { status: res.status, data } as ApiError;
  return data;
}

// ---- offline read cache -------------------------------------------------
function cacheKey(path: string, params?: any) {
  return `wt_cache:${path}${qs(params)}`;
}

export async function apiGet<T = any>(
  path: string,
  params?: any
): Promise<{ data: T; offline: boolean }> {
  try {
    const data = await raw("GET", path, { params });
    await storage.setItem(cacheKey(path, params), data as any);
    return { data, offline: false };
  } catch (e) {
    if (isNetworkError(e)) {
      const cached = await storage.getItem(cacheKey(path, params), null as any);
      if (cached !== null) return { data: cached as T, offline: true };
    }
    throw e;
  }
}

export async function readCache<T = any>(path: string, params?: any): Promise<T | null> {
  return (await storage.getItem(cacheKey(path, params), null as any)) as T | null;
}
export async function writeCache(path: string, params: any, data: any) {
  await storage.setItem(cacheKey(path, params), data as any);
}

// ---- write queue --------------------------------------------------------
export type QueueItem = {
  id: string;
  method: "POST" | "PATCH" | "DELETE";
  path: string; // may embed a temp local id, remapped on flush
  body?: any;
  localRef?: string; // temp id this request creates
};

async function getQueue(): Promise<QueueItem[]> {
  return ((await storage.getItem(QUEUE_KEY, null as any)) as QueueItem[] | null) || [];
}
async function setQueue(q: QueueItem[]) {
  await storage.setItem(QUEUE_KEY, q as any);
}
async function enqueue(item: QueueItem) {
  const q = await getQueue();
  q.push(item);
  await setQueue(q);
}
export async function queueLength(): Promise<number> {
  return (await getQueue()).length;
}

// Attempts a mutation live; queues it when offline.
export async function mutate(
  method: "POST" | "PATCH" | "DELETE",
  path: string,
  body?: any,
  opts: { localRef?: string } = {}
): Promise<{ data: any; queued: boolean }> {
  try {
    const data = await raw(method, path, { body });
    return { data, queued: false };
  } catch (e) {
    if (isNetworkError(e)) {
      await enqueue({ id: genId(), method, path, body, localRef: opts.localRef });
      return { data: null, queued: true };
    }
    throw e;
  }
}

type SyncListener = () => void;
const listeners = new Set<SyncListener>();
export function subscribeSync(cb: SyncListener) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function emitSync() {
  listeners.forEach((cb) => cb());
}

let flushing = false;
export async function flushQueue(): Promise<boolean> {
  if (flushing) return false;
  flushing = true;
  let processed = 0;
  try {
    let queue = await getQueue();
    const idMap: Record<string, string> = {};
    while (queue.length) {
      const item = queue[0];
      let path = item.path;
      for (const [tmp, real] of Object.entries(idMap)) path = path.split(tmp).join(real);
      try {
        const res = await raw(item.method, path, { body: item.body });
        if (item.localRef && res && res.id) idMap[item.localRef] = res.id;
        processed++;
      } catch (e: any) {
        if (isNetworkError(e)) break; // still offline — stop, keep queue
        // Non-network (server) error: drop this item so the queue can drain.
        processed++;
      }
      queue = queue.slice(1);
      await setQueue(queue);
    }
  } finally {
    flushing = false;
  }
  if (processed > 0) emitSync();
  return processed > 0;
}
