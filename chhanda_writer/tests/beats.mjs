import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { beats } from '../pipeline/beats.mjs';

test('the waves on the site are drawn from the guides and metres as they are now', () => {
  const written = JSON.parse(readFileSync(new URL('../../assets/chhanda/beats.json', import.meta.url)));
  assert.deepEqual(written.beats, beats(), 'run: node chhanda_writer/pipeline/beats.mjs');
});
