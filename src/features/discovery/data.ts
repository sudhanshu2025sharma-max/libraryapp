import { api } from '../../api';

export type DiscoveryResource = {
  id: string;
  koha_id?: number;
  cover_url?: string | null;
  title: string | null;
  authors: string[];
  year: string | null;
  publisher: string | null;
  resource_type: string | null;
  category: 'book' | 'ebook' | 'article' | 'journal' | 'conference' | 'other';
  source_title: string | null;
  isbns: string[];
  issns: string[];
  doi: string | null;
  description: string | null;
  full_text: boolean | null;
  in_holdings: boolean | null;
  holdings_notes: string[];
  availability_id?: string | null;
  availability?: CopyAvailability;
  url: string | null;
  indexed_at?: string;
  source?: string;
};

export type CopyAvailability = {
  status: 'available' | 'unavailable' | 'possibly_available' | 'unknown';
  label: string;
  source: 'koha' | 'summon_catalogue' | null;
  checked_at: string | null;
  stale: boolean;
  cached: boolean;
  reason?: string | null;
  total_copies?: number;
  available_copies?: number;
  truncated?: boolean;
  items: {
    status: string;
    label: string;
    location: string | null;
    call_number: string | null;
    due_date: string | null;
    display: string | null;
    barcode?: string | null;
  }[];
};

export type DiscoveryPage = {
  query: string;
  page: number;
  total: number;
  results: DiscoveryResource[];
  pagination: {
    current_page: number;
    total_pages: number;
    has_next: boolean;
    has_previous: boolean;
  };
  meta: {
    source: string;
    cached: boolean;
    stale: boolean;
    cached_at: string | null;
    cache_expires_at: string | null;
    indexed?: boolean;
    index_complete?: boolean;
    syncing?: boolean;
  };
};

export function getDiscovery(
  query: string,
  page: number,
  signal: AbortSignal,
  token?: string,
) {
  return api<DiscoveryPage>(
    `/discovery/search/?q=${encodeURIComponent(query)}&page=${page}`,
    { signal },
    token,
  );
}

export type KohaBookDetail = DiscoveryResource & {
  details: Record<string, string | number | boolean | string[] | null>;
  catalogue_updated_at: string | null;
};

export function getKohaBook(id: number, signal: AbortSignal, token?: string) {
  return api<KohaBookDetail>(`/discovery/books/${id}/`, { signal }, token);
}

export function getKohaBookAvailability(
  id: number,
  signal: AbortSignal,
  token?: string,
) {
  return api<CopyAvailability>(
    `/discovery/books/${id}/availability/`,
    { signal },
    token,
  );
}

export function getDiscoveryAvailability(
  query: string,
  page: number,
  signal: AbortSignal,
  token?: string,
) {
  return api<{ results: { id: string; availability: CopyAvailability }[] }>(
    `/discovery/availability/?q=${encodeURIComponent(query)}&page=${page}`,
    { signal },
    token,
  );
}
