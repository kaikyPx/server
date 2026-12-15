import { Outlet } from 'react-router';

export function AuthLayout() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-8">
      <div className="mb-6 flex items-center gap-3">
        <img
          src="/assets/metaduel-logo.svg"
          alt="MetaDuel"
          className="h-12 w-auto object-contain"
        />
      </div>
      <main className="w-full max-w-md">
        <Outlet />
      </main>
    </div>
  );
}
