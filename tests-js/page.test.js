import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('every script from another site has an integrity hash and crossorigin', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const external = html.match(/<script[^>]+src="https?:[^>]*>/g);
  assert.ok(external && external.length);
  for (const tag of external) assert.match(tag, /integrity="sha(256|384|512)-[^"]+"[^>]*crossorigin="anonymous"/);
});
