import { isPickerMode, type PickerMode } from './gamePicker';

const storageKey = 'spelhyllan-picker-mode';

/** The simple or advanced mode chosen last, so returning visitors skip the choice. */
export function readPickerMode(): PickerMode | null {
  try {
    const value = localStorage.getItem(storageKey);
    return isPickerMode(value) ? value : null;
  } catch {
    return null;
  }
}

export function savePickerMode(mode: PickerMode) {
  try {
    localStorage.setItem(storageKey, mode);
  } catch {
    // Keep the choice in memory when browser storage is unavailable or full.
  }
}
