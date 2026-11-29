import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { api, ApiError } from "@/api/client"
import type { Demo, Tried, TriedMessage, TryOptions } from "@/api/types"
import { demoKeys, messageKeys } from "@/app/query-keys"

/** The live demo, or `null` outside demo mode (the API has no demo routes). */
export function useDemo() {
  return useQuery({
    queryKey: demoKeys.demo(),
    queryFn: async () => {
      try {
        return await api<Demo>("GET", "/api/demo")
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null
        throw error
      }
    },
    staleTime: 30_000,
    // Kept fresh in demo mode (the day's live calls); outside it, asked once.
    refetchInterval: (query) => (query.state.data ? 60_000 : false),
    refetchOnWindowFocus: (query) => query.state.data !== null,
  })
}

/** Logs in to the demo with a demo account's email and the demo password
 *  (K2), then loads the app afresh as that person. The API refuses any
 *  other pair (K9). */
export function useDemoLogin() {
  return useMutation({
    mutationFn: (account: { email: string; password: string }) =>
      api<{ who: "staff" | "patient" }>("POST", "/api/demo/login", account),
    onSuccess: ({ who }) => location.assign(who === "patient" ? "/portal" : "/"),
  })
}

/** Opens the portal of the patient who wrote `messageId` (K8), in place of
 *  the emailed link a visitor can't receive. */
export function useOpenPortal() {
  return useMutation({
    mutationFn: (messageId: string) =>
      api<{ who: "patient" }>("POST", "/api/demo/portal", { messageId }),
    onSuccess: () => location.assign("/portal"),
  })
}

export function useReset() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api<{ ok: true }>("POST", "/api/demo/reset", {}),
    // Everyone is logged out of the old demo: start again at the accounts.
    onSuccess: () => location.assign("/login"),
    // Refused within the cooldown: read when the next reset is possible.
    onError: () => queryClient.invalidateQueries({ queryKey: demoKeys.demo() }),
  })
}

export function useTryOptions(enabled: boolean) {
  return useQuery({
    queryKey: demoKeys.tryOptions(),
    queryFn: () => api<TryOptions>("GET", "/api/demo/try"),
    enabled,
    staleTime: Infinity,
  })
}

export function useTry() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (message: TriedMessage) => api<Tried>("POST", "/api/demo/try", message),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: messageKeys.all() }),
        queryClient.invalidateQueries({ queryKey: demoKeys.demo() }),
      ]),
  })
}
