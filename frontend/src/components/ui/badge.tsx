import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide transition-colors',
  {
    variants: {
      variant: {
        default: 'border-[#b3a0ff]/45 bg-[#6f54e1]/20 text-[#e8dfff]',
        gold: 'border-[#f0c77b]/45 bg-[#f0c77b]/15 text-[#ffdb96]',
        secondary: 'border-[#ae99f5]/25 bg-[#1e1938]/90 text-[#d7d1ef]',
        cyan: 'border-[#62bdff]/45 bg-[#62bdff]/15 text-[#c7e9ff]',
        success: 'border-emerald-400/45 bg-emerald-500/15 text-[#a7f3d0]',
        warning: 'border-amber-400/45 bg-amber-500/15 text-amber-200',
        destructive: 'border-crimson-egypt/55 bg-crimson-egypt/15 text-red-200',
        outline: 'border-[#ae99f5]/35 bg-[#0e0b1f]/60 text-[#d7d1ef]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
