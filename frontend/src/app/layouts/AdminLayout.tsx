import { Outlet } from 'react-router';
import { Shield } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export function AdminLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-gold/30 bg-obsidian/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1680px] items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/assets/metaduel-emblem.svg"
              alt="MetaDuel"
              className="size-8 object-contain"
            />
            <span className="font-serif text-base font-semibold tracking-wider text-gold-bright">
              Console Pegasus
            </span>
          </div>
          <Badge variant="default" className="gap-1.5">
            <Shield className="size-3.5" />
            Administração
          </Badge>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1680px] flex-1 flex-col px-3 py-4 sm:px-6 sm:py-6">
        <Outlet />
      </main>
    </div>
  );
}
