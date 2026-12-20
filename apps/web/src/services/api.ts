import { QueryClient, useQuery } from "@tanstack/react-query";
import { create } from "zustand";
export const cache = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 15000, refetchOnWindowFocus: true },
  },
});
export const useToast = create<{ message: string; bad: boolean }>(() => ({
  message: "",
  bad: false,
}));
let timer: number;
export function toast(message: string, bad = false) {
  useToast.setState({ message, bad });
  clearTimeout(timer);
  timer = window.setTimeout(() => useToast.setState({ message: "" }), 4000);
}
// A late 401 from a socket refresh must not replace an intentional logout redirect.
let leaving = false;
export async function logout() {
  if (leaving) return;
  leaving = true;
  try {
    await cache.cancelQueries();
    await api("/auth/logout", {});
    cache.clear();
    location.replace("/");
  } catch {
    leaving = false;
    toast("Could not sign out. Please retry.", true);
    await cache.invalidateQueries();
  }
}
export async function api(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
  key?: string,
  signal?: AbortSignal,
) {
  const response = await fetch("/api/v1" + path, {
    method,
    signal,
    headers: {
      "Content-Type": "application/json",
      "X-TradeX": "1",
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    body: method === "GET" ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => {
    throw Error("Service unavailable. Please retry.");
  });
  if (!response.ok) {
    if (
      !leaving &&
      response.status === 401 &&
      location.pathname.startsWith("/app")
    ) {
      leaving = true;
      cache.clear();
      location.replace("/login");
    }
    throw Error(data.error || "Request failed");
  }
  return data;
}
export function useData(path: string, enabled = true) {
  return useQuery({
    queryKey: [path],
    queryFn: ({ signal }) => api(path, undefined, "GET", undefined, signal),
    enabled: enabled && !leaving,
  });
}
export async function action(
  path: string,
  body: unknown = {},
  message = "Saved",
  method = "POST",
  key?: string,
) {
  try {
    const result = await api(path, body, method, key);
    await cache.invalidateQueries();
    if (message) toast(message);
    return result;
  } catch (e) {
    toast((e as Error).message, true);
    return null;
  }
}
export function exportCSV(filename: string, rows: (string | number)[][]) {
  const data = rows
    .map((row) =>
      row
        .map(
          (val) =>
            '"' +
            (typeof val === "string" && /^[=+@\-\t\r]/.test(val) ? "'" : "") +
            String(val).replaceAll('"', '""') +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.download = filename + ".csv";
  a.href = URL.createObjectURL(new Blob([data], { type: "text/csv" }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
