import { cva, type VariantProps } from "class-variance-authority";
import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Boutons du système : principal plein vert, secondaire contour, tertiaire texte, destructif rouge. */
export const buttonVariants = cva("btn", {
  variants: {
    variant: { primary: "btn-p", secondary: "btn-s", tertiary: "btn-t", danger: "btn-d" },
    size: { md: "", xl: "btn-xl affiche", sm: "min-h-11 text-sm" },
  },
  defaultVariants: { variant: "primary", size: "md" },
});

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, type = "button", ...props }, ref) => (
  <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
));
Button.displayName = "Button";
