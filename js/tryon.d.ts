// Types for "ateliq/tryon": Ateliq try-on on any website. https://ateliq.co/docs/try-on/

export type TryOnPlatform = 'shopify' | 'woocommerce' | 'custom';

/** The moments the try-on reports, for your own analytics. */
export type TryOnEventName = 'tryon_open' | 'piece_tried' | 'photo_made' | 'add_to_bag';

/** What the shopper added to the bag from the try-on. */
export interface TryOnAddItem {
  /** The Shopify or WooCommerce variant (or product) id when the catalogue has one, as digits ("44012345678901"). */
  variantId: string | null;
  /** The piece's SKU, when the catalogue has one. */
  sku: string | null;
  /** 1 to 10. */
  quantity: number;
  /** The try-on visit. Keep it on the order as ateliq_session, so your report counts orders that came through try-on. */
  session: string;
}

export interface TryOnEvent {
  name: TryOnEventName;
  sku: string | null;
}

/** A piece by SKU or Shopify handle; a plain string is taken as either. */
export type TryOnTarget = string | { sku: string } | { handle: string };

export interface TryOnOptions {
  /** Your Ateliq address, given when your store is set up: "https://try.example.com" or "try.example.com". */
  host: string;
  /**
   * How add to bag works when you set no onAdd: "shopify" uses /cart/add.js, "woocommerce" uses its AJAX cart,
   * "custom" needs onAdd. Left out, it is found from the page (Shopify, then WooCommerce, else custom).
   */
  platform?: TryOnPlatform;
  /** false: no floating "Try on" button on the home page. Default true. */
  homeButton?: boolean;
  /** false: no automatic button on WooCommerce product pages. Default true. */
  autoButton?: boolean;
  /** A Content-Security-Policy nonce for the script tag. */
  nonce?: string;
  /** How long to wait for embed.js, in ms. Default 15000; 0 waits for ever. */
  timeoutMs?: number;
  /**
   * Your own cart. Called on Add to bag; return a promise. Resolved: "added". Rejected or thrown: "didn't go in the bag".
   * Setting it replaces the Shopify or WooCommerce cart that embed.js uses by default. Keep it for the life of the page.
   */
  onAdd?: (item: TryOnAddItem) => unknown | Promise<unknown>;
  /** Try-on moments for your analytics. */
  onEvent?: (event: TryOnEvent) => void;
  /** The shopper closed the try-on. */
  onClose?: () => void;
}

export interface TryOnHandle {
  /** The Ateliq origin the try-on comes from. */
  readonly origin: string;
  /** Open the try-on on a piece (SKU or Shopify handle), or with none on the store's pieces. */
  open(target?: TryOnTarget): void;
  close(): void;
  /** Wire [data-ateliq-sku] buttons added after the page loaded (after a client-side route change). */
  scan(root?: ParentNode): void;
  /** Listen; returns a function that stops listening. */
  on(name: 'add', fn: (item: TryOnAddItem) => unknown | Promise<unknown>): () => void;
  on(name: 'event', fn: (event: TryOnEvent) => void): () => void;
  on(name: 'close', fn: () => void): () => void;
  /** Stop every listener added through this handle (and its options). The try-on stays on the page. */
  dispose(): void;
}

export type TryOnErrorCode =
  | 'not_browser'
  | 'bad_host'
  | 'bad_platform'
  | 'bad_variant'
  | 'bad_event'
  | 'bad_handler'
  | 'other_host'
  | 'load_failed'
  | 'not_started'
  | 'timeout';

export declare class TryOnError extends Error {
  code: TryOnErrorCode;
}

/**
 * Load the try-on on this page (once) and get a handle. Browser only: call it from an effect, an event handler or a
 * script, never during server rendering. Calling it again returns a new handle on the same try-on.
 */
export declare function loadTryOn(options: TryOnOptions): Promise<TryOnHandle>;

/** https://<host>/embed.js */
export declare function embedUrl(host: string): string;

/** The script tag to put in a page, as HTML, for server templates. */
export declare function embedSnippet(
  host: string,
  options?: { platform?: TryOnPlatform; homeButton?: boolean; autoButton?: boolean; nonce?: string },
): string;

/** The try-on page for an app's web view or a link: https://<host>/w?handle=<sku or handle>, or /w with no piece. */
export declare function tryOnUrl(host: string, target?: TryOnTarget): string;

/** Your Ateliq address as an origin ("https://try.example.com"). Throws TryOnError on a bad address. */
export declare function ateliqOrigin(host: string): string;

/** "123" -> "gid://shopify/ProductVariant/123", for Storefront API cart lines (Hydrogen, headless Shopify). */
export declare function shopifyVariantGid(variantId: string | number): string;

export declare const PLATFORMS: readonly TryOnPlatform[];
export declare const EVENT_NAMES: readonly TryOnEventName[];
export declare const VERSION: string;
