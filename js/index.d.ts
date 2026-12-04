export declare const VERSION: string;
export declare const LIVE_URL: string;
export declare const SANDBOX_URL: string;

export interface AteliqOptions {
  /** Defaults to https://ateliq.co/api/v1, or the sandbox when `sandbox` is true. */
  baseUrl?: string;
  /** Use https://ateliq.co/api/sandbox/v1: demo requests are checked but nothing is kept or sent. */
  sandbox?: boolean;
  fetch?: typeof fetch;
  userAgent?: string;
  /** Default 30000. 0 turns the timeout off. */
  timeoutMs?: number;
}

export interface Pagination {
  next_cursor: string | null;
  has_more: boolean;
  limit: number;
  total?: number;
}

export interface List<T> {
  object: 'list';
  data: T[];
  pagination: Pagination;
  [k: string]: unknown;
}

export interface ListOptions { limit?: number; cursor?: string }

export interface PageSummary {
  path: string;
  url: string;
  title: string;
  description?: string;
  section?: string;
  updated?: string;
  words?: number;
  [k: string]: unknown;
}

export interface SearchHit extends PageSummary { snippet?: string }

export interface DemoRequestInput {
  name: string;
  email: string;
  brand: string;
  role?: 'Founder or CEO' | 'Head of retail' | 'Marketing' | 'Digital or CX' | 'Other';
  sells?: 'Jewellery' | 'Fashion' | 'Both';
  stores?: 'Online only' | '1 to 4' | '5 to 20' | '21 to 100' | 'More than 100';
  message?: string;
}

/** Any object the API answers with; see https://ateliq.co/openapi.json for every field. */
export type ApiObject = Record<string, unknown>;

export declare class AteliqError extends Error {
  status: number;
  code: string | null;
  title: string | null;
  detail: string | null;
  errors: unknown;
  retryAfter: number | null;
  problem: unknown;
}

export declare class Ateliq {
  constructor(opts?: AteliqOptions);
  baseUrl: string;
  request<T = unknown>(method: string, path: string, opts?: { body?: unknown; headers?: Record<string, string> }): Promise<T>;
  index(): Promise<ApiObject>;
  search(q: string, opts?: ListOptions & { section?: string }): Promise<List<SearchHit>>;
  listPages(opts?: ListOptions & { section?: string }): Promise<List<PageSummary>>;
  getPage(path: string): Promise<ApiObject>;
  listSections(): Promise<List<ApiObject>>;
  listProducts(opts?: ListOptions): Promise<List<ApiObject>>;
  getProduct(id: string): Promise<ApiObject>;
  getPricing(): Promise<ApiObject>;
  listAgents(opts?: ListOptions): Promise<List<ApiObject>>;
  getAgent(id: string): Promise<ApiObject>;
  getGoldPrice(): Promise<ApiObject>;
  createDemoRequest(input: DemoRequestInput, opts?: { idempotencyKey?: string }): Promise<ApiObject>;
  getDemoRequest(id: string): Promise<ApiObject>;
  paginate<T>(list: (opts: ListOptions) => Promise<List<T>>, opts?: ListOptions): AsyncGenerator<T>;
}

export default Ateliq;
