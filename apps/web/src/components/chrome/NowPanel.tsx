/**
 * NowPanel — the ✦ 「现在能做什么」 button and its card.
 *
 * Three parts, top to bottom: up to three picks (the writer's slips and the lines a present character can be told,
 * `lib/now-model.ts`) that act at once; the layer's whole list (the same `ChoiceRail` that used to live in the
 * message drawer's 「选项」 page, passed in as `children`); and 「问作家」, which sends the writer the one hint request.
 * Nothing here calls a model except that last button.
 *
 * It rides beside the writer's ✎ (`WriterFab` `beside`), so it moves with it when the character column opens.
 */
import React, { useCallback, useEffect, useRef } from 'react';
import { useLocale } from '../../lib/i18n.js';
import type { FocusCoordinator, FocusSurfaceLease } from '../../lib/focus-coordinator.js';
import type { WriterSlip } from '../../lib/option-routing.js';
import type { AskWriterState, NowPick } from '../../lib/now-model.js';
import './now-panel.css';

export interface NowPanelProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  picks: readonly NowPick[];
  /** New picks since the panel was last opened: the ink count on ✦ (0 = none shown). */
  freshCount: number;
  /** What the hint says (a companion's line, or the writer's margin note). */
  note?: { by: string; text: string } | null;
  faces?: Readonly<Record<string, { name: string; avatar?: string | null }>>;
  onSlip(slip: WriterSlip): void;
  onLine(to: string, line: { key: string; say: string }): void;
  ask: AskWriterState;
  onAsk(): void;
  focus?: FocusCoordinator;
  /** The layer's full list (ChoiceRail). */
  children?: React.ReactNode;
}

const ASK_REASON: Record<Exclude<AskWriterState, 'available'>, string> = {
  writing: 'The writer is already working.',
  'no-world': 'Load a world and wait for the scene to appear before asking for a hint.',
  frozen: 'The world is paused',
};

export function NowPanel({ open, onOpenChange, picks, freshCount, note, faces, onSlip, onLine, ask, onAsk, focus, children }: NowPanelProps): React.ReactElement {
  const { t } = useLocale();
  const root = useRef<HTMLDivElement | null>(null);
  const card = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const leaseRef = useRef<FocusSurfaceLease | null>(null);
  const openChange = useRef(onOpenChange);
  openChange.current = onOpenChange;
  const close = useCallback(() => {
    leaseRef.current?.markClosing();
    openChange.current(false);
  }, []);

  // Escape closes it like every other surface.
  useEffect(() => {
    if (!open || !focus) return;
    const lease = focus.registerSurface({
      key: 'now-panel',
      owner: 'workspace',
      // Above the writer's sheet (290), below every dialog (bag item 340, declared action 350…).
      priority: 295,
      root: card.current,
      close: () => openChange.current(false),
    });
    leaseRef.current = lease;
    return () => {
      if (leaseRef.current === lease) leaseRef.current = null;
      lease.unregister();
    };
  }, [open, focus]);

  // A press outside closes it — but not one inside a dialog a choice in the list opened (its dice, its confirm).
  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target || root.current?.contains(target)) return;
      if (target.closest?.('[role="dialog"], [role="alertdialog"]')) return;
      close();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open, close]);

  // `?` (outside a text field) toggles it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '?' || event.metaKey || event.ctrlKey || event.altKey) return;
      const el = event.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      event.preventDefault();
      openChange.current(!open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const faceOf = (id: string) => faces?.[id];
  const noteBy = note && note.by !== 'writer' ? faceOf(note.by) : undefined;

  return (
    <div ref={root} className="now-fab" data-open={open ? 'true' : undefined}>
      {open && (
        <div ref={card} className="now-card" role="dialog" aria-modal="false" aria-label={t('What can I do now?')} data-testid="now-card">
          <div className="now-card__head">
            <b><span aria-hidden="true">✦ </span>{t('What can I do now?')}</b>
            <button type="button" className="now-card__close" aria-label={t('Close')} title={t('Close')} onClick={close}>×</button>
          </div>

          <section className="now-card__section" aria-label={t('Suggested')}>
            <h3 className="now-card__title">{t('Suggested')}</h3>
            {note && note.text && (
              <p className="now-card__note" data-testid="now-note" data-by={note.by}>
                <span className="now-card__note-mark" aria-hidden="true">{noteBy ? '◔' : '✎'}</span>
                {noteBy ? <><b className="now-card__note-by">{noteBy.name}</b> </> : null}
                {note.text}
              </p>
            )}
            {picks.length > 0 ? (
              <ul className="now-card__picks" data-testid="now-picks">
                {picks.map((pick) => pick.kind === 'slip' ? (
                  <li key={pick.key}>
                    <button
                      type="button"
                      className="now-pick now-pick--slip"
                      data-pick={pick.key}
                      data-used={pick.slip.used ? 'true' : undefined}
                      onClick={() => { onSlip(pick.slip); close(); }}
                    >
                      <span className="now-pick__glyph" aria-hidden="true">{pick.slip.glyph}</span>
                      <span className="now-pick__label">{pick.slip.label}</span>
                      <span className="now-pick__who">{pick.slip.by && faceOf(pick.slip.by) ? `◔ ${faceOf(pick.slip.by)!.name}` : t('✎ Writer')}</span>
                    </button>
                  </li>
                ) : (
                  <li key={pick.key}>
                    <button
                      type="button"
                      className="now-pick now-pick--line"
                      data-pick={pick.key}
                      onClick={() => { onLine(pick.to, pick.line); close(); }}
                    >
                      <span className="now-pick__glyph" aria-hidden="true">“</span>
                      <span className="now-pick__label">{pick.line.say}</span>
                      <span className="now-pick__who">→ {faceOf(pick.to)?.name ?? pick.to}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              !note?.text && <p className="now-card__empty" data-testid="now-empty">{t('Nothing suggested right now — the list below has everything on this layer.')}</p>
            )}
          </section>

          {children && (
            <section className="now-card__section now-card__list" aria-label={t('Everything here')}>
              <h3 className="now-card__title">{t('Everything here')}</h3>
              {children}
            </section>
          )}

          <div className="now-card__ask">
            <button type="button" className="now-card__ask-button" data-testid="now-ask" disabled={ask !== 'available'} onClick={() => { onAsk(); close(); }}>
              {t('Still stuck? Ask the writer for a hint')} <span aria-hidden="true">✎</span>
            </button>
            <small>{ask === 'available' ? t('The writer leaves one hint note; it counts as a writer turn.') : t(ASK_REASON[ask])}</small>
          </div>
        </div>
      )}

      <button
        ref={button}
        type="button"
        className="now-fab__button"
        data-testid="now-button"
        data-guide-target="now"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t('What can I do now?')}
        title={`${t('What can I do now?')} (?)`}
        onClick={() => onOpenChange(!open)}
      >
        <span aria-hidden="true">✦</span>
        {!open && freshCount > 0 && <span className="now-fab__count" data-testid="now-count">{freshCount}</span>}
      </button>
    </div>
  );
}
