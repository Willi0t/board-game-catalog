import type { Translate } from '../i18n/translations';
import type { ColorsProgress } from './coverThemes';

/**
 * What a BGG load is doing. Groups of details carry no count, as they are
 * fetched twenty at a time; colours are counted per game as they arrive.
 */
export type LoadStep =
  | { phase: 'collection'; retryIn?: number }
  | { phase: 'details'; retryIn?: number }
  | ({ phase: 'colors' } & ColorsProgress);

export type ReportStep = (step: LoadStep) => void;

/**
 * Runs one load at a time: starting another, or stopping, aborts the one
 * before, and an aborted load reports nothing more.
 */
export function createLoadRunner() {
  let current: AbortController | undefined;
  return {
    start<T>(
      task: (signal: AbortSignal, report: ReportStep) => Promise<T>,
      onStep: ReportStep,
    ) {
      current?.abort();
      const controller = new AbortController();
      current = controller;
      return {
        signal: controller.signal,
        result: task(controller.signal, (step) => {
          if (!controller.signal.aborted) onStep(step);
        }),
        /** Stops this load only, not one started after it. */
        stop() {
          controller.abort();
          if (current === controller) current = undefined;
        },
      };
    },
    stop() {
      current?.abort();
      current = undefined;
    },
  };
}

/** What is being fetched right now, with counts only where they are real. */
export function loadingLine(step: LoadStep, t: Translate, language: string) {
  const number = new Intl.NumberFormat(language);
  if (step.phase === 'collection')
    return step.retryIn === undefined
      ? t('bggOwnedLoading')
      : t('bggCollectionQueuedIn', step.retryIn);
  if (step.phase === 'details')
    return step.retryIn === undefined
      ? t('bggLoadingDetails')
      : t('bggDetailsRetryIn', step.retryIn);
  const done = number.format(step.done);
  const total = number.format(step.total);
  return step.title
    ? t('bggLoadingGame', step.title, done, total)
    : t('bggLoadingColors', done, total);
}
