import { lazy, Suspense, useState, type ReactNode } from 'react';
import { isPartyDay } from './partyDays';

/** Only fetched on the days it shows. */
const DybeckGreeting = lazy(() => import('./dybeck/DybeckGreeting'));

/** The greeting with the two photos, around the QR code if there is one. On other days only the QR code. */
export function Greeting({ children, silent }: { children?: ReactNode; silent?: boolean }) {
  const [party] = useState(() => isPartyDay());
  if (!party) return children;
  return (
    <Suspense fallback={children}>
      <DybeckGreeting silent={silent}>{children}</DybeckGreeting>
    </Suspense>
  );
}
