import type { GameSummary } from '../types/game';
import { useRef, useState } from 'react';
import {
  defaultPickerCriteria,
  type PickerCriteria,
} from '../utils/pickerCriteria';

export default function useGamePicker() {
  const [criteria, setCriteria] = useState(defaultPickerCriteria);
  // Applied criteria are an explicit snapshot; editing/cancelling the draft
  // must not silently change the catalog's current results.
  const [result, setResult] = useState<{
    criteria: PickerCriteria;
    games: GameSummary[];
  } | null>(null);
  const appliedCriteria = result?.criteria ?? null;
  const [isOpen, setIsOpen] = useState(false);
  const openerRef = useRef<HTMLElement>(null);

  const open = (
    trigger: HTMLButtonElement,
    changes?: Partial<PickerCriteria>,
  ) => {
    openerRef.current = trigger;
    if (appliedCriteria) setCriteria({ ...appliedCriteria, ...changes });
    setIsOpen(true);
  };
  const apply = (games: GameSummary[]) => {
    setResult({ criteria, games });
    setIsOpen(false);
  };

  return {
    criteria,
    setCriteria,
    appliedCriteria,
    matchedGames: result?.games ?? null,
    clearResults: () => setResult(null),
    isOpen,
    open,
    close: () => setIsOpen(false),
    apply,
    openerRef,
  };
}
