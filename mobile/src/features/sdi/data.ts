import { api } from '../../api';
export type PersonalizedResource = {
  id: string;
  kind: 'koha' | 'ebook' | 'arrival';
  source_id: number;
  title: string;
  author: string;
  description: string;
  url: string;
  reason: string;
  fallback: boolean;
  cover_url?: string | null;
  match?: {
    term_id: string;
    term_label: string;
    method: string;
    evidence: string;
  } | null;
  saved: boolean;
  preference: 'neutral' | 'more' | 'irrelevant' | 'hidden';
};
export type FeedPage = {
  results: PersonalizedResource[];
  has_interests: boolean;
  indexing: boolean;
  unread_count: number;
  next_offset?: number | null;
};
export type Notice = {
  id: number;
  count: number;
  read: boolean;
  titles: string[];
  created_at: string;
  updated_at: string;
};
export function getFeed(
  token: string,
  saved = false,
  signal?: AbortSignal,
  offset = 0,
) {
  return api<FeedPage>(
    `/sdi/feed/?view=${saved ? 'saved' : 'recommended'}&offset=${offset}`,
    { signal },
    token,
  );
}
export function updateFeedback(
  token: string,
  resource: PersonalizedResource,
  change: { saved?: boolean; preference?: PersonalizedResource['preference'] },
) {
  return api<PersonalizedResource>(
    `/sdi/resources/${encodeURIComponent(resource.id)}/feedback/`,
    { method: 'PUT', body: JSON.stringify(change) },
    token,
  );
}
