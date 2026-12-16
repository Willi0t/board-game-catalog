import type { GameSummary } from '../types/game';
import { useRef, useState } from 'react';
import {
  defaultPickerCriteria,
  type PickerCriteria,
} from '../utils/pickerCriteria';
import { toSimplePickerCriteria, type PickerMode } from '../utils/gamePicker';
import { readPickerMode, savePickerMode } from '../utils/pickerMode';

export default function useGamePicker() {
  const [criteria, setCriteria] = useState(defaultPickerCriteria);
  // Applied criteria are an explicit snapshot; editing/cancelling the draft
  // must not silently change the catalog's current results.
  const [result, setResult] = useState<{
    criteria: PickerCriteria;
    games: GameSummary[];
    mode: PickerMode;
  } | null>(null);
  const appliedCriteria = result?.criteria ?? null;
  const [savedMode, setSavedMode] = useState(readPickerMode);
  // The mode the dialog opens in; null shows the choice of modes.
  const [initialMode, setInitialMode] = useState<PickerMode | null>(null);
  // Whether opening in simple mode cleared choices it does not show.
  const [clearedOnOpen, setClearedOnOpen] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const openerRef = useRef<HTMLElement>(null);

  const chooseMode = (mode: PickerMode) => {
    setSavedMode(mode);
    savePickerMode(mode);
  };
  const open = (
    trigger: HTMLButtonElement,
    changes?: Partial<PickerCriteria>,
    mode?: PickerMode,
  ) => {
    openerRef.current = trigger;
    if (mode) chooseMode(mode);
    // An applied result reopens in the mode that produced it.
    const nextMode = mode ?? result?.mode ?? savedMode;
    const draft = appliedCriteria
      ? { ...appliedCriteria, ...changes }
      : criteria;
    const simple = nextMode === 'simple' ? toSimplePickerCriteria(draft) : null;
    setCriteria(simple?.criteria ?? draft);
    setClearedOnOpen(!!simple?.cleared);
    setInitialMode(nextMode);
    setIsOpen(true);
  };
  const apply = (games: GameSummary[], mode: PickerMode) => {
    setResult({ criteria, games, mode });
    setIsOpen(false);
  };

  return {
    criteria,
    setCriteria,
    appliedCriteria,
    appliedMode: result?.mode ?? null,
    matchedGames: result?.games ?? null,
    clearResults: () => setResult(null),
    initialMode,
    clearedOnOpen,
    chooseMode,
    isOpen,
    open,
    close: () => setIsOpen(false),
    apply,
    openerRef,
  };
}
