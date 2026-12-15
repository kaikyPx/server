import * as React from 'react';
import { cn } from '@/lib/utils';

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = 'text', ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      className={cn(
        'flex h-10 w-full rounded-lg border border-[#ae94fb]/30 bg-[#070615]/80 px-3 py-2 text-sm text-[#f5f2ff] placeholder:text-[#8f88a8] transition-colors focus-visible:border-[#c9baff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9e8aff]/35 disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

export { Input };
