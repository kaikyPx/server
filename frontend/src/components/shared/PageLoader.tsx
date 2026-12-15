export function PageLoader() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[50vh] w-full flex-col items-center justify-center gap-3 px-4 text-center"
    >
      <div className="size-10 animate-spin rounded-full border-2 border-gold/30 border-t-gold" />
      <p className="font-serif text-sm tracking-widest text-gold-bright uppercase">
        Carregando...
      </p>
    </div>
  );
}
