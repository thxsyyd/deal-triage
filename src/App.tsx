import data from '../data/properties.json';
import type { Property } from './lib/types';
import { DEFAULT_ASSUMPTIONS } from './lib/types';
import { analyzeFlip } from './lib/finance';

const properties = data as Property[];

export default function App() {
  const passing = properties.filter((p) => analyzeFlip(p, DEFAULT_ASSUMPTIONS).passes);
  return (
    <main style={{ fontFamily: 'system-ui', padding: 24 }}>
      <h1>Deal Triage</h1>
      <p>
        {properties.length} listings in, {passing.length} clear the 70% rule.
      </p>
    </main>
  );
}
