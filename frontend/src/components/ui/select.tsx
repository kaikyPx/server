import * as React from 'react';
import { cn } from '@/lib/utils';

export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement>;

const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'flex h-10 w-full rounded-lg border border-[#ae94fb]/30 bg-[#070615]/90 px-3 py-2 text-sm text-[#f5f2ff] transition-colors focus-visible:border-[#c9baff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9e8aff]/35 disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  ),
);
Select.displayName = 'Select';

export { Select };
