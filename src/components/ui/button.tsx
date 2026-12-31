import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-display font-bold select-none",
    "transition-[transform,background-color,box-shadow,border-color,color] duration-150 ease-out",
    "active:enabled:scale-[0.96] motion-reduce:active:enabled:scale-100",
    "[a&]:active:scale-[0.96] motion-reduce:[a&]:active:scale-100",
    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    "disabled:pointer-events-none disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='_h-'])]:size-4",
  ],
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-[inset_0_-3px_0_oklch(0_0_0/0.2),inset_0_1px_0_oklch(1_0_0/0.25)] hover:brightness-105 active:enabled:shadow-[inset_0_-1px_0_oklch(0_0_0/0.2)]",
        highlight:
          "bg-highlight text-highlight-foreground shadow-[inset_0_-3px_0_oklch(0_0_0/0.2),inset_0_1px_0_oklch(1_0_0/0.25)] hover:brightness-105 active:enabled:shadow-[inset_0_-1px_0_oklch(0_0_0/0.2)]",
        destructive:
          "bg-destructive text-destructive-foreground shadow-[inset_0_-3px_0_oklch(0_0_0/0.2),inset_0_1px_0_oklch(1_0_0/0.25)] hover:brightness-105 active:enabled:shadow-[inset_0_-1px_0_oklch(0_0_0/0.2)]",
        secondary:
          "bg-secondary text-secondary-foreground shadow-[inset_0_-3px_0_oklch(0_0_0/0.1),inset_0_1px_0_oklch(1_0_0/0.1)] hover:bg-accent active:enabled:shadow-[inset_0_-1px_0_oklch(0_0_0/0.1)]",
        outline:
          "border border-input bg-card text-card-foreground hover:bg-accent hover:text-accent-foreground",
        ghost: "text-foreground hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "min-h-11 px-4 py-2 text-base",
        sm: "min-h-9 px-3 py-1.5 text-sm",
        lg: "min-h-12 px-6 py-2 text-base",
        xl: "min-h-14 px-8 py-3 text-lg",
        icon: "h-11 w-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
