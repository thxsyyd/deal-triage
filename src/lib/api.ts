import type { Assumptions, AssumptionKey, Property, Strategy } from './types';
import { getClientId } from './clientId';

export interface ShortlistItem {
  property_id: string;
  strategy: Strategy;
  note: string;
  created_at: string;
}

export interface SavedAssumptions {
  assumptions: Assumptions;
  /** A row exists for this browser. */
  saved: boolean;
  /** Stored fields that were out of range and fell back to default. */
  reset: AssumptionKey[];
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>) {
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
  if (!res.ok) throw new ApiError(res.status, body.error ?? `request failed (${res.status})`, body.fields);
  return body as T;
}

export const api = {
  properties: () => call<Property[]>('/api/properties'),
  getAssumptions: () => call<SavedAssumptions>('/api/assumptions'),
  /** Full replace: always send every field. */
  putAssumptions: (a: Assumptions, opts: { keepalive?: boolean } = {}) =>
    call<SavedAssumptions>('/api/assumptions', { method: 'PUT', body: JSON.stringify(a), keepalive: opts.keepalive }),
  shortlist: () => call<ShortlistItem[]>('/api/shortlist'),
  addToShortlist: (propertyId: string, strategy: Strategy, note = '', opts: { keepalive?: boolean } = {}) =>
    call<{ ok: true }>('/api/shortlist', { method: 'POST', body: JSON.stringify({ propertyId, strategy, note }), keepalive: opts.keepalive }),
  dismissed: () => call<string[]>('/api/dismissed'),
  dismiss: (propertyId: string) => call<{ ok: true }>('/api/dismissed', { method: 'POST', body: JSON.stringify({ propertyId }) }),
  undismiss: (propertyId: string) =>
    call<void>(`/api/dismissed?propertyId=${encodeURIComponent(propertyId)}`, { method: 'DELETE' }),
  removeFromShortlist: (propertyId: string) =>
    call<void>(`/api/shortlist?propertyId=${encodeURIComponent(propertyId)}`, { method: 'DELETE' }),
};
