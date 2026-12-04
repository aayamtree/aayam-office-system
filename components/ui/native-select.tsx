import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * NativeSelect (D.10, 23 Nov 2026) — the browser's own drop-down, styled exactly like <Input>.
 * Use it where a form already works with <option> and onChange (no behaviour change);
 * use the richer <Select> for new forms.
 */
const NativeSelect = React.forwardRef<HTMLSelectElement, React.ComponentProps<"select">>(
  ({ className, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        "flex min-h-9 w-full rounded-md border border-input bg-transparent px-3 py-1.5 text-base text-foreground transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        className
      )}
      {...props}
    />
  )
)
NativeSelect.displayName = "NativeSelect"

export { NativeSelect }
