// ESM entry for "ateliq/tryon". The code lives in tryon.cjs, so a page that loads both entries shares one copy.
import tryon from './tryon.cjs';

export const {
  loadTryOn,
  embedUrl,
  embedSnippet,
  tryOnUrl,
  ateliqOrigin,
  shopifyVariantGid,
  TryOnError,
  PLATFORMS,
  EVENT_NAMES,
  VERSION,
} = tryon;
