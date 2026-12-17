import type { GameSummary } from '../types/game';
import { useEffect, useRef, useState } from 'react';
import {
  defaultPickerCriteria,
  type PickerCriteria,
} from '../utils/pickerCriteria';
import type { PickerMode } from '../utils/gamePicker';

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
  // The picker opens on its start page unless a link asks for a mode.
  const [initialMode, setInitialMode] = useState<PickerMode | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const openerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    // Earlier versions remembered the mode; remove only that entry.
    try {
      localStorage.removeItem('spelhyllan-picker-mode');
    } catch {
      // Nothing to clean up when browser storage is unavailable.
    }
  }, []);

  const open = (
    trigger: HTMLButtonElement,
    changes?: Partial<PickerCriteria>,
    mode?: PickerMode,
  ) => {
    openerRef.current = trigger;
    if (appliedCriteria) setCriteria({ ...appliedCriteria, ...changes });
    setInitialMode(mode ?? null);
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
    isOpen,
    open,
    close: () => setIsOpen(false),
    apply,
    openerRef,
  };
}
