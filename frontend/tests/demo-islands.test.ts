import assert from 'node:assert/strict';
import test from 'node:test';

// The build flag is read when the modules load, so it is set first and this file runs in its own process.
process.env.NEXT_PUBLIC_WEAVE_DEMO = 'true';

test('demo islands keep every building but only link to pages the demo shows', async () => {
  const { regions } = await import('../lib/world.ts');
  const { islandDesigns } = await import('../lib/islands.ts');
  const { hiddenInDemo } = await import('../features/demo/pages.ts');
  for (const region of regions) {
    const linked = islandDesigns[region.id]().props.flatMap(prop => prop.href ?? []);
    assert.deepEqual([...linked].sort(), region.destinations.map(destination => destination.href).sort(), region.id);
    assert.ok(linked.every(href => !hiddenInDemo(href)), region.id);
  }
  const mailbox = islandDesigns.living().props.find(prop => prop.kind === 'mailbox');
  assert.ok(mailbox); assert.equal(mailbox.href, undefined);
});
