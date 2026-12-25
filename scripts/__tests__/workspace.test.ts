import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('workspace scaffold', () => {
  it('enforces zero runtime dependencies on packages/engine', () => {
    const pkgPath = resolve(import.meta.dirname, '../../packages/engine/package.json');
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { dependencies?: Record<string, string> };
    expect(pkg.dependencies).toEqual({});
  });
});
