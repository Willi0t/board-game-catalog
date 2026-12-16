import { useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { Game } from '../../types/game';
import {
  withCoverQr,
  withCoverSlot,
  withCoverText,
  type CoverSettings,
  type CoverSlots,
  type CoverTextField,
} from '../../utils/coverSettings';
import { getCoverSrcSet } from '../../utils/coverLoading';
import { getCoverImage } from '../../utils/gameImages';
import { coverSlotCount, hasBanner } from '../../utils/printCover';
import GameImage from '../GameImage/GameImage';
import Icon from '../Icon/Icon';
import CoverGamePicker from './CoverGamePicker';
import { BackCover, FrontCover } from './PrintCover';
import styles from './CoverEditor.module.css';

export type CoverTexts = Record<CoverTextField, string>;

interface CoverEditorProps {
  games: readonly Game[];
  settings: CoverSettings;
  onChange: (settings: CoverSettings) => void;
  slots: CoverSlots<Game>;
  /** The texts in use, and the defaults they return to. */
  texts: CoverTexts;
  defaults: CoverTexts;
  link?: URL;
  /** The back cover's QR code, when it has one. */
  qrCode: ReactNode;
  qr: {
    shown: boolean;
    /** The address typed is not a valid http(s) address. */
    invalid: boolean;
    tooLong: boolean;
    dense: boolean;
    /** The default address is the collection's share link. */
  };
  /** Says that the finished covers are used until something is changed. */
  staticNote?: string;
  notice?: { text: string; alert: boolean };
  titleId: string;
  titleRef: RefObject<HTMLHeadingElement | null>;
  onBack: () => void;
}

export default function CoverEditor({
  games,
  settings,
  onChange,
  slots,
  texts,
  defaults,
  link,
  qrCode,
  qr,
  staticNote,
  notice,
  titleId,
  titleRef,
  onBack,
}: CoverEditorProps) {
  const { t, language } = useLanguage();
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [picking, setPicking] = useState<number>();
  const [confirming, setConfirming] = useState(false);
  const pickerOpener = useRef<HTMLElement | null>(null);
  const resetButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const field = (name: CoverTextField) => `${id}-${name}`;
  const list = new Intl.ListFormat(language);

  const setText = (name: CoverTextField, value: string) =>
    onChange(withCoverText(settings, name, value, defaults[name]));

  const slotLabel = (index: number) => {
    const { game, image } = slots.slots[index];
    return t(
      image === 'banner' ? 'coverSlotBanner' : 'coverSlotCover',
      index + 1,
      game.title,
    );
  };

  const openPicker = (index: number, opener: HTMLElement) => {
    pickerOpener.current = opener;
    setPicking(index);
  };

  const textField = (
    name: CoverTextField,
    label: string,
    help?: string,
    multiline = false,
  ) => {
    const helpId = help ? `${field(name)}-help` : undefined;
    return (
      <div className={styles.field}>
        <label htmlFor={field(name)}>{label}</label>
        {multiline ? (
          <textarea
            id={field(name)}
            rows={9}
            value={texts[name]}
            aria-describedby={helpId}
            onChange={(event) => setText(name, event.target.value)}
          />
        ) : (
          <input
            id={field(name)}
            type="text"
            value={texts[name]}
            aria-describedby={helpId}
            onChange={(event) => setText(name, event.target.value)}
          />
        )}
        {help && (
          <p className={styles.help} id={helpId}>
            {help}
          </p>
        )}
      </div>
    );
  };

  const sides = ['front', 'back'] as const;
  const preview =
    side === 'front' ? (
      <FrontCover
        className={styles.previewPage}
        slots={slots.slots}
        title={texts.title}
        subtitle={texts.subtitle}
        renderSlot={(index) => (
          <button
            type="button"
            className={styles.hexButton}
            aria-label={slotLabel(index)}
            aria-haspopup="dialog"
            data-active={picking === index || undefined}
            onClick={(event) => openPicker(index, event.currentTarget)}
          />
        )}
      />
    ) : (
      <BackCover
        className={styles.previewPage}
        slots={slots.slots}
        title={texts.backTitle}
        body={texts.backBody}
        link={link}
        nameLine={texts.nameLine}
        qr={qrCode}
      />
    );

  return (
    <div className={styles.editor}>
      <div className={styles.bar}>
        <button type="button" onClick={onBack}>
          <Icon name="arrow" size={16} className={styles.backIcon} />
          <span className={styles.backLabel}>{t('catalogBack')}</span>
        </button>
        <h2 id={titleId} ref={titleRef} tabIndex={-1}>
          {t('coverCustomize')}
        </h2>
        <button
          ref={resetButton}
          type="button"
          aria-expanded={confirming}
          onClick={() => {
            setConfirming(true);
            // Focus the safe choice once the question is shown.
            requestAnimationFrame(() => keepButton.current?.focus());
          }}
        >
          {t('coverResetAll')}
        </button>
      </div>
      {confirming && (
        <div
          className={styles.confirm}
          role="alertdialog"
          aria-labelledby={`${id}-confirm`}
        >
          <p id={`${id}-confirm`}>{t('coverResetConfirm')}</p>
          <div>
            <button
              type="button"
              className={styles.danger}
              onClick={() => {
                onChange({});
                setConfirming(false);
                resetButton.current?.focus();
              }}
            >
              {t('coverResetConfirmButton')}
            </button>
            <button
              ref={keepButton}
              type="button"
              onClick={() => {
                setConfirming(false);
                resetButton.current?.focus();
              }}
            >
              {t('coverKeep')}
            </button>
          </div>
        </div>
      )}
      <div className={styles.layout}>
        <section className={styles.preview} aria-label={t('catalogPreview')}>
          <div
            className={styles.tabs}
            role="tablist"
            aria-label={t('coverPreviewSide')}
          >
            {sides.map((value, index) => (
              <button
                key={value}
                ref={(element) => {
                  tabs.current[index] = element;
                }}
                type="button"
                role="tab"
                id={`${id}-tab-${value}`}
                aria-selected={side === value}
                aria-controls={`${id}-panel`}
                tabIndex={side === value ? 0 : -1}
                onClick={() => setSide(value)}
                onKeyDown={(event) => {
                  if (
                    !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(
                      event.key,
                    )
                  )
                    return;
                  event.preventDefault();
                  const next =
                    event.key === 'Home'
                      ? 0
                      : event.key === 'End'
                        ? sides.length - 1
                        : (index +
                            (event.key === 'ArrowRight' ? 1 : -1) +
                            sides.length) %
                          sides.length;
                  setSide(sides[next]);
                  tabs.current[next]?.focus();
                }}
              >
                {t(value === 'front' ? 'coverFront' : 'coverBack')}
              </button>
            ))}
          </div>
          <div
            id={`${id}-panel`}
            role="tabpanel"
            aria-labelledby={`${id}-tab-${side}`}
            className={styles.previewFrame}
          >
            {preview}
          </div>
        </section>
        <div className={styles.settings}>
          {staticNote && <p className={styles.notice}>{staticNote}</p>}
          {notice && (
            <p
              className={styles.notice}
              role={notice.alert ? 'alert' : 'status'}
            >
              {notice.text}
            </p>
          )}
          <fieldset className={styles.group}>
            <legend>{t('coverFront')}</legend>
            {textField('title', t('coverHeading'))}
            {textField('subtitle', t('coverSubtitleField'))}
            <h3 className={styles.groupHeading}>{t('coverImages')}</h3>
            <p className={styles.help}>{t('coverImagesHelp')}</p>
            {slots.missing.length > 0 && (
              <p className={styles.missing} role="status">
                {t(
                  slots.missing.length === 1
                    ? 'coverMissing'
                    : 'coverMissingMany',
                  list.format(slots.missing.map((index) => String(index + 1))),
                )}
              </p>
            )}
            <ol className={styles.slots}>
              {Array.from({ length: coverSlotCount }, (_, index) => {
                const entry = slots.slots[index];
                if (!entry) return null;
                const { game, image } = entry;
                const banner = hasBanner(game);
                const setting = settings.slots?.[index];
                const kindName = `${id}-kind-${index}`;
                const oneImageId = `${id}-one-${index}`;
                return (
                  <li key={index} className={styles.slot}>
                    <span className={styles.slotNumber}>
                      {t('coverSlot', index + 1)}
                    </span>
                    <button
                      type="button"
                      className={styles.slotGame}
                      aria-label={slotLabel(index)}
                      aria-haspopup="dialog"
                      onClick={(event) =>
                        openPicker(index, event.currentTarget)
                      }
                    >
                      <span className={styles.slotThumb}>
                        <GameImage
                          image={getCoverImage(game, t)}
                          srcSet={getCoverSrcSet(game)}
                          sizes="32px"
                          loading="lazy"
                        />
                      </span>
                      <span className={styles.slotTitle}>{game.title}</span>
                      <span className={styles.slotChange} aria-hidden="true">
                        {t('coverChange')}
                      </span>
                    </button>
                    <fieldset
                      className={styles.kind}
                      disabled={!banner}
                      aria-describedby={banner ? undefined : oneImageId}
                    >
                      <legend className={styles.srOnly}>
                        {t('coverImageFor', index + 1)}
                      </legend>
                      {(['banner', 'cover'] as const).map((value) => (
                        <label key={value}>
                          <input
                            type="radio"
                            name={kindName}
                            checked={image === value}
                            onChange={() =>
                              onChange(
                                withCoverSlot(settings, index, {
                                  ...setting,
                                  image:
                                    value === 'cover' ? 'cover' : undefined,
                                }),
                              )
                            }
                          />
                          {t(
                            value === 'banner'
                              ? 'coverBanner'
                              : 'coverCoverImage',
                          )}
                        </label>
                      ))}
                    </fieldset>
                    {!banner && (
                      <p className={styles.oneImage} id={oneImageId}>
                        {t('coverOneImage')}
                      </p>
                    )}
                    {setting && (
                      <button
                        type="button"
                        className={styles.slotReset}
                        aria-label={t('coverResetSlot', index + 1)}
                        onClick={(event) => {
                          // The button goes away: keep focus in the row.
                          const row = event.currentTarget.closest('li');
                          onChange(withCoverSlot(settings, index, null));
                          row
                            ?.querySelector<HTMLButtonElement>('button')
                            ?.focus();
                        }}
                      >
                        <Icon name="reset" size={14} />
                        {t('coverReset')}
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
          </fieldset>
          <fieldset className={styles.group}>
            <legend>{t('coverBack')}</legend>
            {textField('backTitle', t('coverHeading'))}
            {textField(
              'backBody',
              t('coverBodyField'),
              t('coverBodyHelp'),
              true,
            )}
            <h3 className={styles.groupHeading}>{t('coverQr')}</h3>
            <div className={styles.field}>
              <label htmlFor={field('qrUrl')}>{t('coverQrUrl')}</label>
              <input
                id={field('qrUrl')}
                type="url"
                inputMode="url"
                autoComplete="url"
                spellCheck={false}
                value={texts.qrUrl}
                aria-invalid={qr.invalid}
                aria-describedby={`${field('qrUrl')}-help ${field('qrUrl')}-error`}
                onChange={(event) => setText('qrUrl', event.target.value)}
              />
              <p className={styles.help} id={`${field('qrUrl')}-help`}>
                {t('coverUrlDefaultSite')}
              </p>
              <p
                className={styles.error}
                id={`${field('qrUrl')}-error`}
                role="alert"
              >
                {qr.invalid && t('coverQrUrlInvalid')}
              </p>
            </div>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={qr.shown}
                onChange={(event) =>
                  onChange(withCoverQr(settings, event.target.checked))
                }
              />
              {t('coverQrShow')}
            </label>
            {qr.shown && (qr.tooLong || qr.dense) && (
              <p className={styles.missing} role="status">
                {t(qr.tooLong ? 'coverQrTooLong' : 'coverQrDense')}
              </p>
            )}
            {qr.shown && textField('qrLabel', t('coverQrLabelField'))}
            {textField('nameLine', t('coverNameLineField'))}
            <p className={styles.help}>{t('coverBottomRowNote')}</p>
          </fieldset>
        </div>
      </div>
      {picking !== undefined && slots.slots[picking] && (
        <CoverGamePicker
          slot={picking}
          games={games}
          currentId={slots.slots[picking].game.id}
          openerRef={pickerOpener}
          fallbackRef={titleRef}
          onSelect={(gameId) => {
            onChange(withCoverSlot(settings, picking, { gameId }));
            setPicking(undefined);
          }}
          onClose={() => setPicking(undefined)}
        />
      )}
    </div>
  );
}
