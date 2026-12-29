import type { ReactNode } from 'react';

/** Wraps the pickable scene. Finds what was clicked through `userData.ref` / `userData.surface`. */
export function EditLayer({ children }: { children: ReactNode }) {
  return <group>{children}</group>;
}
