import { useMutation } from "@tanstack/react-query"
import { BookTextIcon, HistoryIcon, InboxIcon, type LucideIcon } from "lucide-react"
import { Navigate, NavLink, Outlet, useLocation } from "react-router"

import { api, ApiError } from "@/api/client"
import { useMe } from "@/app/queries"
import { Logo } from "@/components/logo"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { DemoBanner } from "@/features/demo/demo-banner"

type NavItem = { to: string; label: string; icon: LucideIcon }

const inbox: NavItem = { to: "/", label: "Inbox", icon: InboxIcon }
const guidance: NavItem = { to: "/guidance", label: "Guidance", icon: BookTextIcon }
const activity: NavItem = { to: "/activity", label: "Activity", icon: HistoryIcon }

/** The care team's frame: a slate-blue rail down the left (the product, the
 *  places, then the clinic and who is logged in), the work to its right. On a
 *  phone the rail becomes a bar across the top. A patient who lands here is
 *  taken to their portal. */
export function AppShell() {
  const me = useMe()
  // Only an ended session means logging in again; anything else (a deploy, a
  // dropped connection) is retried while the person stays where they are.
  if (me.error instanceof ApiError && me.error.isNotLoggedIn)
    return <Navigate to="/login" replace />
  if (me.data?.who === "patient") return <Navigate to="/portal" replace />
  const items =
    me.data?.who === "staff" && me.data.role === "administrator"
      ? [inbox, guidance, activity]
      : [inbox, guidance]
  return (
    <div className="flex min-h-svh flex-col">
      <DemoBanner />
      <div className="flex-1 lg:grid lg:grid-cols-[13.5rem_minmax(0,1fr)]">
        <header className="bg-sidebar text-sidebar-foreground">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-3 pt-2.5 [grid-template-areas:'logo_account'_'nav_nav'] lg:sticky lg:top-0 lg:flex lg:h-svh lg:flex-col lg:items-stretch lg:px-3 lg:pt-5 lg:pb-4">
            <Logo inverse className="px-1 [grid-area:logo] lg:px-2" />
            <nav aria-label="Places" className="[grid-area:nav] lg:mt-7 lg:flex-1">
              <ul className="flex gap-1 overflow-x-auto py-2 lg:flex-col lg:gap-0.5 lg:py-0">
                {items.map((item) => (
                  <NavItemLink key={item.to} item={item} />
                ))}
              </ul>
            </nav>
            <Account
              who={me.data?.who === "staff" ? me.data.name : undefined}
              rail
              className="[grid-area:account] lg:border-t lg:border-sidebar-border lg:px-2 lg:pt-4"
            />
          </div>
        </header>
        <main className="mx-auto flex w-full max-w-[84rem] min-w-0 flex-col gap-5 px-4 py-5 md:px-6 lg:px-8 lg:py-7">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

function NavItemLink({ item }: { item: NavItem }) {
  const { pathname } = useLocation()
  // A message belongs to the inbox it was opened from.
  const isActive =
    item.to === "/"
      ? pathname === "/" || pathname.startsWith("/messages")
      : pathname.startsWith(item.to)
  const Icon = item.icon
  return (
    <li>
      <NavLink
        to={item.to}
        aria-current={isActive ? "page" : undefined}
        className={cn(
          "flex h-8 items-center gap-2.5 rounded-md px-2.5 text-sm whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-foreground/70",
          isActive
            ? "bg-sidebar-accent font-medium text-sidebar-foreground"
            : "text-sidebar-muted hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
        )}
      >
        <Icon aria-hidden className="size-4 shrink-0" />
        {item.label}
      </NavLink>
    </li>
  )
}

/** The clinic, who is logged in and the way out, on the slate-blue rail or
 *  bar. On a phone only the button shows. */
export function Account({
  who,
  rail,
  className,
}: {
  who?: string
  /** In the care team's rail, which stacks it on wide screens. */
  rail?: boolean
  className?: string
}) {
  const logOut = useMutation({
    mutationFn: () => api("POST", "/api/logout"),
    onSettled: () => location.assign("/login"),
  })
  return (
    <div
      className={cn("flex items-center gap-3", rail && "lg:flex-col lg:items-stretch", className)}
    >
      <div
        className={cn(
          "hidden min-w-0 flex-col gap-0.5 text-sm leading-tight sm:flex sm:items-end",
          rail && "lg:items-start"
        )}
      >
        <span className="font-medium">Example Community Clinic (made up)</span>
        {who ? (
          <span className="truncate text-xs text-sidebar-muted">{who}</span>
        ) : (
          <Skeleton className="h-3 w-24 bg-sidebar-accent" />
        )}
      </div>
      <Button
        variant="outline"
        size="sm"
        className={cn(
          "border-sidebar-border bg-transparent text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:border-sidebar-foreground focus-visible:ring-sidebar-foreground/40",
          rail && "lg:self-start"
        )}
        onClick={() => logOut.mutate()}
        disabled={logOut.isPending}
      >
        Log out
      </Button>
    </div>
  )
}
