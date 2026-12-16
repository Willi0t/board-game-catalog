let details: Promise<typeof import('./gameDetails')> | undefined;

/** Loads the description, credits and gallery data once, on first use. */
export default function loadGameDetails() {
  details ??= import('./gameDetails');
  return details;
}
