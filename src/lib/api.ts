import type { Assumptions, Property, Strategy } from './types';
import { getClientId } from './clientId';

export interface ShortlistItem {
  property_id: string;
  strategy: Strategy;
  note: string;
  created_at: string;
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: string[]) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'x-client-id': getClientId(), ...(init.body ? { 'content-type': 'application/json' } : {}), ...init.headers },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body.error ?? `request failed (${res.status})`, body.details);
  return body as T;
}

export const api = {
  properties: () => call<Property[]>('/api/properties'),
  getAssumptions: () => call<{ assumptions: Assumptions; saved: boolean }>('/api/assumptions'),
  putAssumptions: (a: Assumptions) =>
    call<{ assumptions: Assumptions; saved: boolean }>('/api/assumptions', { method: 'PUT', body: JSON.stringify(a) }),
  shortlist: () => call<ShortlistItem[]>('/api/shortlist'),
  addToShortlist: (propertyId: string, strategy: Strategy, note = '') =>
    call<{ ok: true }>('/api/shortlist', { method: 'POST', body: JSON.stringify({ propertyId, strategy, note }) }),
  removeFromShortlist: (propertyId: string) =>
    call<void>(`/api/shortlist?propertyId=${encodeURIComponent(propertyId)}`, { method: 'DELETE' }),
};
