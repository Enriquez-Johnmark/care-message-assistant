import type { ReactNode } from "react"

type PageHeaderProps = {
  title: string
  description?: ReactNode
  /** Buttons shown beside the title. */
  children?: ReactNode
}

/** The title row at the top of every page. */
export function PageHeader({ title, description, children }: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="flex max-w-[70ch] flex-col gap-1">
        <h1 className="text-title font-semibold tracking-[-0.01em]">{title}</h1>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap gap-2">{children}</div> : null}
    </div>
  )
}
