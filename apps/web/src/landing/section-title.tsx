import type { ReactNode } from 'react';

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="max-w-3xl text-3xl leading-tight font-bold tracking-tight md:text-[2.75rem]">
      {children}
    </h2>
  );
}
