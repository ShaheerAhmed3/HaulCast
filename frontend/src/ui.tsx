import { cva } from "class-variance-authority"
import type { ComponentProps } from "react"
import { twMerge } from "tailwind-merge"

// shadcn/ui’s owned-component pattern, with HaulCast variants.
const buttonVariants = cva("action", {
  variants: { variant: { default: "action-primary", outline: "action-outline" } },
  defaultVariants: { variant: "default" },
})

export function Button({ className, variant, ...props }: ComponentProps<"button"> & {
  variant?: "default" | "outline"
}) {
  return <button className={twMerge(buttonVariants({ variant }), className)} {...props} />
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={twMerge("field", className)} {...props} />
}
