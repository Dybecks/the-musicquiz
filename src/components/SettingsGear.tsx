import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '../i18n';

/** The gear in the header, which opens the game's settings in a small box on top of the game. */
export function SettingsGear({ children }: { children: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const gear = useRef<HTMLButtonElement>(null);

  // A tap anywhere else closes it, and so does Escape.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      gear.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="settings" ref={wrap}>
      <button ref={gear} className={`settings-gear ${open ? 'selected' : ''}`} aria-expanded={open} aria-controls="game-settings" aria-label={t.settings.title} title={t.settings.title} onClick={() => setOpen((v) => !v)}>
        <span aria-hidden>⚙️</span>
      </button>
      {open && (
        <section id="game-settings" className="settings-box" aria-label={t.settings.title}>
          <h2>{t.settings.title}</h2>
          {children}
        </section>
      )}
    </div>
  );
}
