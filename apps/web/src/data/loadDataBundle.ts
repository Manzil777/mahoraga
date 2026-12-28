import type { DataBundle } from '@mahoraga/data/types';
import { createSyntheticWebBundle } from './fixtures/synthetic_web_bundle.ts';

export function isSyntheticBundle(bundle: DataBundle): boolean {
  return bundle.patch.startsWith('synthetic-');
}

export function loadDataBundle(): DataBundle {
  // Track B runs strictly on synthetic fixtures until Track C supplies real Patch 2.2.38 JSON.
  return createSyntheticWebBundle();
}
