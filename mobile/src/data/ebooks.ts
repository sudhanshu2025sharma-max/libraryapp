import {api} from '../api';

export type Ebook = {
  id: number;
  title: string;
  author: string;
  publisher: string;
  subject: string;
  year: string;
  isbn: string;
  cover_url: string | null;
};

export type EbookDetail = Ebook & {volume_edition: string; url: string};
export type EbookPage = {results: Ebook[]; next_cursor: string | null; has_more: boolean};
export type EbookOverview = {total: number; subjects: {name: string; book_count: number}[]};
export type EbookMode = 'az' | 'keyword' | 'subject';

const responses = new Map<string, {expires: number; value: unknown}>();
const pending = new Map<string, Promise<unknown>>();

function cached<T>(key: string, fetcher: () => Promise<T>, ttl = 120000, force = false): Promise<T> {
  if (force) responses.delete(key);
  const entry = responses.get(key);
  if (entry && entry.expires > Date.now()) return Promise.resolve(entry.value as T);
  const existing = pending.get(key);
  if (existing) return existing as Promise<T>;
  const request = fetcher().then(value => {responses.set(key, {expires: Date.now() + ttl, value}); return value;}).finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}

export function getEbookOverview() {
  return cached<EbookOverview>('ebook-overview', () => api('/ebooks/overview/'), 10 * 60 * 1000);
}

export function getEbooks(mode: EbookMode, query = '', letter = 'A', cursor = '', force = false) {
  const params = `mode=${mode}&q=${encodeURIComponent(query.trim())}&letter=${encodeURIComponent(letter)}&limit=12&cursor=${encodeURIComponent(cursor)}`;
  return cached<EbookPage>(`ebooks:${params}`, () => api(`/ebooks/?${params}`), 2 * 60 * 1000, force);
}

export function getEbookDetail(id: number) {
  return cached<EbookDetail>(`ebook:${id}`, () => api(`/ebooks/${id}/`), 10 * 60 * 1000);
}
