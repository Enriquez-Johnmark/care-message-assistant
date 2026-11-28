import type { ReactNode } from "react"

import { Logo } from "@/components/logo"
import { DemoBanner } from "@/features/demo/demo-banner"

/** A centred column on the slate-blue of the rail, under the logo: the login
 *  pages. */
export function CenteredLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col bg-sidebar">
      <DemoBanner />
      <div className="flex flex-1 flex-col items-center justify-center gap-6 p-4 text-sidebar-foreground">
        <Logo inverse className="text-lg" />
        <div className="w-full max-w-sm text-foreground">{children}</div>
      </div>
    </div>
  )
}
