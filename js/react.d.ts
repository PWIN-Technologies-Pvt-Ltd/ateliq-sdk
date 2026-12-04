// Types for "ateliq/react": a React hook for the Ateliq try-on. https://ateliq.co/docs/try-on/
import type { TryOnHandle, TryOnOptions, TryOnTarget } from './tryon';

export type { TryOnAddItem, TryOnEvent, TryOnOptions, TryOnTarget, TryOnHandle } from './tryon';

export interface UseTryOn {
  /** true once the try-on has loaded on this page. */
  ready: boolean;
  /** Why it did not load (a TryOnError), else null. */
  error: Error | null;
  /** Open on a piece (SKU or Shopify handle), or on the store's pieces. Does nothing until ready. */
  open(target?: TryOnTarget): void;
  close(): void;
  /** Wire [data-ateliq-sku] buttons rendered after the page loaded. */
  scan(root?: ParentNode): void;
  handle: TryOnHandle | null;
}

/**
 * Load the Ateliq try-on in an effect (never during server rendering) and get its controls.
 * Pass onAdd on the first render to use your own cart; the latest onAdd, onEvent and onClose are called.
 */
export declare function useTryOn(options: TryOnOptions): UseTryOn;
