import { cn } from '@/lib/utils';

interface AdminKpiCardProps {
  label: string;
  value: string | number;
  hint?: string;
  accent?: 'gold' | 'cyan' | 'emerald' | 'crimson';
  className?: string;
}

export function AdminKpiCard({ label, value, hint, className }: AdminKpiCardProps) {
  const formatted =
    value == null
      ? '0'
      : typeof value === 'number'
        ? value.toLocaleString('pt-BR')
        : value;
  return (
    <article className={cn('metric', className)}>
      <small>{label}</small>
      <strong>{formatted}</strong>
      {hint ? <em>{hint}</em> : null}
    </article>
  );
}
