/**
 * 「现在可以做」 — the writer sheet's own suggestions (the design notes;merged the ✦ button into
 * the ✎: 「作家里面的提示，和提示按钮作用有点重复，就是尽量合成一个」).
 *
 * Two parts, drawn by `WriterFab` around its input:
 *  - `NowPicks` (above the input): one hint line (a companion's line, the writer's margin note, or a plain sentence)
 *    and up to three picks — the writer's slips and the lines a present character can be told (`lib/now-model.ts`)
 *    — that act at once.
 *  - `NowMore` (under the input): 「全部选项 · N」, which unfolds the layer's whole list (the same `ChoiceRail` the ✦ card
 *    carried, passed in as `children`), and 「↻ 换一批」, which sends the writer the one hint request (a fresh hint
 *    note, so fresh picks). Nothing here calls a model except that last button.
 */
import React from 'react';
import { useLocale } from '../../lib/i18n.js';
import type { WriterSlip } from '../../lib/option-routing.js';
import type { AskWriterState, NowPick } from '../../lib/now-model.js';
import './now-panel.css';

type Faces = Readonly<Record<string, { name: string; avatar?: string | null }>>;

export interface NowPicksProps {
  picks: readonly NowPick[];
  /** What the hint says (a companion's line, or the writer's margin note). */
  note?: { by: string; text: string } | null;
  faces?: Faces;
  onSlip(slip: WriterSlip): void;
  onLine(to: string, line: { key: string; say: string }): void;
}

export function NowPicks({ picks, note, faces, onSlip, onLine }: NowPicksProps): React.ReactElement {
  const { t } = useLocale();
  const faceOf = (id: string) => faces?.[id];
  const noteBy = note && note.by !== 'writer' ? faceOf(note.by) : undefined;
  return (
    <section className="now-picks" aria-label={t('You can do now')} data-testid="now-section">
      {note && note.text ? (
        <p className="now-card__note" data-testid="now-note" data-by={note.by}>
          <span className="now-card__note-mark" aria-hidden="true">{noteBy ? '◔' : '✎'}</span>
          {noteBy ? <><b className="now-card__note-by">{noteBy.name}</b> </> : null}
          {note.text}
        </p>
      ) : (
        <p className="now-picks__hint" data-testid="now-hint">
          {picks.length > 0 ? t('Tell the writer what you do, or pick one below.') : t('Tell the writer what you do next.')}
        </p>
      )}
      {picks.length > 0 && (
        <>
          <h3 className="now-card__title">{t('You can do now')}</h3>
          {/* The forced tutorial's 「pick one of the options here」 points at this list (lib/forced-tutorial.ts). */}
          <ul className="now-card__picks writer-now__picks" data-testid="now-picks">
            {picks.map((pick) => pick.kind === 'slip' ? (
              <li key={pick.key}>
                <button
                  type="button"
                  className="now-pick now-pick--slip"
                  data-pick={pick.key}
                  data-used={pick.slip.used ? 'true' : undefined}
                  onClick={() => onSlip(pick.slip)}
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
                  onClick={() => onLine(pick.to, pick.line)}
                >
                  <span className="now-pick__glyph" aria-hidden="true">“</span>
                  <span className="now-pick__label">{pick.line.say}</span>
                  <span className="now-pick__who">→ {faceOf(pick.to)?.name ?? pick.to}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

const ASK_REASON: Record<Exclude<AskWriterState, 'available'>, string> = {
  writing: 'The writer is already working.',
  'no-world': 'Load a world and wait for the scene to appear before asking for a hint.',
  frozen: 'The world is paused',
};

export interface NowMoreProps {
  /** The full list is unfolded. */
  open: boolean;
  onOpenChange(open: boolean): void;
  /** How many things the full list holds (the N of 「全部选项 · N」). */
  count: number;
  ask: AskWriterState;
  onAsk(): void;
  /** The layer's full list (ChoiceRail, after any slips the picks did not show). */
  children?: React.ReactNode;
}

export function NowMore({ open, onOpenChange, count, ask, onAsk, children }: NowMoreProps): React.ReactElement {
  const { t } = useLocale();
  const askNote = ask === 'available' ? t('The writer leaves one hint note; it counts as a writer turn.') : t(ASK_REASON[ask]);
  return (
    <div className="now-more" data-open={open ? 'true' : undefined}>
      <div className="now-more__row">
        {children ? (
          <button
            type="button"
            className="now-more__link"
            data-testid="now-all"
            aria-expanded={open}
            onClick={() => onOpenChange(!open)}
          >
            {t('All options · {count}', { count })} <span aria-hidden="true">{open ? '▴' : '▾'}</span>
          </button>
        ) : <span />}
        <button
          type="button"
          className="now-more__ask"
          data-testid="now-ask"
          disabled={ask !== 'available'}
          title={askNote}
          onClick={onAsk}
        >
          <span aria-hidden="true">↻ </span>{t('New suggestions')}
        </button>
      </div>
      {ask !== 'available' && <small className="now-more__reason" data-testid="now-ask-reason">{askNote}</small>}
      {open && children && (
        <section className="now-card__list" aria-label={t('Everything here')} data-testid="now-list">
          {children}
        </section>
      )}
    </div>
  );
}
