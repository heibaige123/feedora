import type { CSSProperties } from "react"
import { Toaster as Sonner, type ToasterProps } from "sonner"

// Theme comes from the preferences store at the call site, not from `next-themes`:
// this app has no provider, and the store is what flips `dark` on the document.
// It is required rather than optional so `exactOptionalPropertyTypes` never sees an
// explicitly-undefined `theme` on its way to sonner.
type ThemedToasterProps = ToasterProps & { theme: NonNullable<ToasterProps["theme"]> }

const Toaster = ({ theme, ...props }: ThemedToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      style={
        {
          "--width": "320px",
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as CSSProperties
      }
      {...props}
      theme={theme}
    />
  )
}

export { Toaster }
