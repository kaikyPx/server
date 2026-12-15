import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all duration-200 cursor-pointer disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*="size-"])]:size-4 shrink-0 [&_svg]:shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring hover:brightness-110 active:translate-y-0',
  {
    variants: {
      variant: {
        default:
          'bg-gradient-to-r from-[#b3a0ff] via-[#8872fa] to-[#645ce3] text-white font-bold border border-[#c5b5ff]/55 shadow-[0_12px_28px_rgba(98,74,219,0.28),inset_0_1px_0_rgba(255,255,255,0.26)] hover:-translate-y-0.5',
        silver:
          'bg-gradient-to-r from-[#f8f9fc] via-[#cad2dc] to-[#929faf] text-[#12171f] font-extrabold border border-white/70 shadow-[0_10px_25px_rgba(160,185,214,0.2),inset_0_1px_0_rgba(255,255,255,0.85)] hover:-translate-y-0.5',
        gold:
          'bg-gradient-to-b from-[#f0cf84] to-[#b88635] text-[#090712] font-bold border border-[#ffedb6]/50 shadow-[0_10px_24px_rgba(216,169,79,0.22)] hover:-translate-y-0.5',
        secondary:
          'bg-[#1e1938]/90 text-[#ebe7ff] border border-[#ae99f5]/30 hover:bg-[#2a2252] hover:border-[#c9baff]/55',
        outline:
          'border border-[#ae99f5]/35 bg-[#18152b]/85 text-[#ebe7ff] hover:bg-[#261f47] hover:border-[#c9baff]/65',
        cyan:
          'bg-[#62bdff]/15 text-[#c9e9ff] border border-[#62bdff]/45 hover:bg-[#62bdff]/25 hover:border-[#7ecbff]/80',
        ghost: 'text-[#d7d1ef] hover:bg-[#2c2356]/60 hover:text-white',
        destructive:
          'bg-destructive text-destructive-foreground border border-crimson-egypt/60 hover:bg-destructive/90',
        link: 'text-[#b3a0ff] underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-8 rounded-lg px-3 text-xs',
        lg: 'h-12 rounded-xl px-6 text-sm tracking-wide',
        icon: 'size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
