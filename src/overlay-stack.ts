// Open-overlay order for the reader: word details panel, English translation
// drawer, Lexicon drawer. Escape closes only the most recently opened (or
// reopened) layer instead of every global listener firing at once.
export type OverlayId = "panel" | "translation" | "lexicon";

const openOrder: OverlayId[] = [];

/** Mark a layer open / bring it to the top of the Escape stack. */
export function markLayerOpen(id: OverlayId): void {
  const i = openOrder.indexOf(id);
  if (i >= 0) openOrder.splice(i, 1);
  openOrder.push(id);
}

/** Remove a closed layer from the stack. */
export function markLayerClosed(id: OverlayId): void {
  const i = openOrder.indexOf(id);
  if (i >= 0) openOrder.splice(i, 1);
}

/** Most recently opened layer still on the stack, or null. */
export function topOpenLayer(): OverlayId | null {
  return openOrder.length ? openOrder[openOrder.length - 1] : null;
}
