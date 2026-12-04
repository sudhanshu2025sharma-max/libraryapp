// Reach the development API directly over the campus network, without adb reverse.
export const API_BASE = 'http://10.17.9.161:8787/api';
export type AcademicTerm = {
  id: string;
  label: string;
  kind: 'subject' | 'topic' | 'area';
  display_label?: string;
  match?: { label: string; term: string; source: 'title' | 'keyword' };
  subject_id: string | null;
  description: string;
  keywords: string[];
  suggested?: boolean;
  resource_count?: number | null;
  coverage_updated_at?: string | null;
};
export type Personalization = {
  onboarding_status: 'pending' | 'completed' | 'skipped';
  subjects: AcademicTerm[];
  topics: AcademicTerm[];
  alerts_enabled: boolean;
  history_enabled: boolean;
  alert_frequency: 'instant';
};
export type LibraryUser = {
  personalization?: Personalization;
  id: number;
  profile?: Record<string, string | boolean>;
  photo_version?: string;
  name: string;
  email: string;
  directory?: Record<string, string>;
  registration?: Record<string, string>;
  membership_status?: string;
  valid_till?: string;
  borrowing_allowed?: boolean;
  comment?: string;
  files?: string[];
  koha_status?: string;
};
export type AuthResult = { token: string; user: LibraryUser };

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryAfter?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function api<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        ...(options.body instanceof FormData
          ? {}
          : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Token ${token}` } : {}),
        ...options.headers,
      },
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new Error(
      'We couldn’t connect to the library. Check your internet connection and try again.',
    );
  }
  let data: { detail?: string };
  try {
    data = await response.json();
  } catch {
    throw new ApiError(
      'The library service is temporarily unavailable. Please try again shortly.',
      response.status,
    );
  }
  if (response.status >= 500)
    throw new ApiError(
      'The library service is temporarily unavailable. Please try again shortly.',
      response.status,
    );
  if (!response.ok)
    throw new ApiError(
      data.detail || 'Something went wrong. Please try again.',
      response.status,
      response.headers.get('Retry-After') || undefined,
    );
  return data as T;
}
