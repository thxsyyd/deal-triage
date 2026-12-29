import { describe, it, expect } from 'vitest';
import { clientIdFrom } from './_db.js';

describe('clientIdFrom', () => {
  const id = '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b';
  it('accepts a UUID', () => expect(clientIdFrom(id)).toBe(id));
  it('lower-cases it so one browser maps to one row', () =>
    expect(clientIdFrom(id.toUpperCase())).toBe(id));
  it('takes the first value of a repeated header', () =>
    expect(clientIdFrom([id, 'junk'])).toBe(id));
  it('rejects anything that is not a UUID', () => {
    expect(clientIdFrom('drop table shortlist')).toBeNull();
    expect(clientIdFrom('')).toBeNull();
    expect(clientIdFrom(undefined)).toBeNull();
  });
});
