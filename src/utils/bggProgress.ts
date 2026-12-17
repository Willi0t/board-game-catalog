/** Import fetches the owned list first; a shared link only fetches details. */
export type BggLoadMode = 'import' | 'shared';

export type BggStep =
  | { phase: 'collection' }
  | {
      phase: 'details';
      /** Games whose details have arrived. */
      done: number;
      total: number;
      /** The group being fetched, counted from 1. */
      first: number;
      last: number;
    };

export type BggProgress = {
  step: BggStep;
  /** Whole percent, 0–100; 100 only once every game is loaded. */
  percent: number;
  /** Seconds left before BGG is asked again, while it queues or throttles. */
  retryIn?: number;
};

export type ReportProgress = (progress: BggProgress) => void;

const collectionShare = 10;

export function bggPercent(mode: BggLoadMode, step: BggStep) {
  if (step.phase === 'collection') return 0;
  if (step.done >= step.total) return 100;
  const start = mode === 'import' ? collectionShare : 0;
  // Rounding down keeps 100 % for the moment everything is done.
  return Math.min(
    99,
    Math.floor(start + ((100 - start) * step.done) / step.total),
  );
}

/** Reports each step with a percentage that never goes back. */
export function createProgress(mode: BggLoadMode, report: ReportProgress) {
  let percent = 0;
  let step: BggStep = { phase: 'collection' };
  return {
    step(next: BggStep) {
      step = next;
      percent = Math.max(percent, bggPercent(mode, next));
      report({ step, percent });
    },
    waiting(retryIn: number) {
      report({ step, percent, retryIn });
    },
    /** Asking BGG again: the countdown is over. */
    resume() {
      report({ step, percent });
    },
  };
}

export type ProgressTracker = ReturnType<typeof createProgress>;
