import type { ReactNode } from "react"

import { Logo } from "@/components/logo"

/** A centred column on the slate-blue of the rail, under the logo: the login
 *  pages. */
export function CenteredLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-sidebar p-4 text-sidebar-foreground">
      <Logo inverse className="text-lg" />
      <div className="w-full max-w-sm text-foreground">{children}</div>
    </div>
  )
}
