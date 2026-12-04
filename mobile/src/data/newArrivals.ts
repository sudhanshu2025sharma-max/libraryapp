import {api} from '../api';

export type Arrival = {
  id: number;
  title: string;
  author: string;
  publisher: string;
  publication_year: number | null;
  category: string;
  arrival_date: string | null;
  cover_url: string | null;
};

export type ArrivalDetail = Arrival & {
  isbn: string;
  call_number: string;
  barcode: string;
  edition: string;
  location: string;
  physical_description: string;
  place_of_publication: string;
  series: string;
  subjects: string;
  general_note: string;
  index_info: string;
  opac_url: string;
  publisher_url: string;
};

export type ArrivalPage = {results: Arrival[]; page: number; has_next: boolean; total: number};

const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, {expires: number; value: unknown}>();
const pending = new Map<string, Promise<unknown>>();

async function cached<T>(key: string, loader: () => Promise<T>, force = false): Promise<T> {
  if (force) cache.delete(key);
  const entry = cache.get(key);
  if (entry && entry.expires > Date.now()) return entry.value as T;
  const existing = pending.get(key);
  if (existing) return existing as Promise<T>;
  const promise = loader().then(value => {
    cache.set(key, {expires: Date.now() + TTL_MS, value});
    return value;
  }).finally(() => pending.delete(key));
  pending.set(key, promise);
  return promise;
}

export function getArrivals(page = 1, query = '', force = false) {
  const q = query.trim();
  const key = `arrivals:${page}:${q.toLocaleLowerCase()}`;
  return cached<ArrivalPage>(key, () => api<ArrivalPage>(`/new-arrivals/?page=${page}&q=${encodeURIComponent(q)}`), force);
}

export function getArrivalDetail(id: number) {
  return cached<ArrivalDetail>(`arrival:${id}`, () => api<ArrivalDetail>(`/new-arrivals/${id}/`));
}
