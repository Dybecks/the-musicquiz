import { useEffect, useState } from 'react';
import { useT } from '../i18n';
import { useCodeHidden } from './RoomCode';
import { joinLink } from './joinLink';

/**
 * A QR code that opens this game on a phone: point the camera at the screen instead of typing the
 * address and the code. Hidden together with the code (RoomCode.tsx). Its maker loads when needed.
 */
export function JoinQr({ code, className = '' }: { code: string; className?: string }) {
  const t = useT().share;
  const [hidden] = useCodeHidden();
  const [drawn, setDrawn] = useState<{ size: number; path: string } | null>(null);
  const link = joinLink(code);
  useEffect(() => {
    let live = true;
    import('./qr').then(
      ({ qrPath }) => live && setDrawn(qrPath(link)),
      () => {}, // Offline, or an old page after an update: the code is there to type.
    );
    return () => {
      live = false;
    };
  }, [link]);
  if (hidden || !drawn) return null;
  return (
    <svg className={`join-qr ${className}`} viewBox={`0 0 ${drawn.size} ${drawn.size}`} role="img" aria-label={t.qrLabel} shapeRendering="crispEdges">
      <rect width={drawn.size} height={drawn.size} fill="#fff" />
      <path d={drawn.path} fill="#14121f" />
    </svg>
  );
}
