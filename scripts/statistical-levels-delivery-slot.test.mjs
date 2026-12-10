import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { deliverySlot } from './statistical-levels-delivery-slot.mjs';

const first = '30 8 * * 2-6', second = '17 12 * * 2-6';
const decide = (slot, created, now = created) => deliverySlot('schedule', slot, created, new Date(now)).eligible;

test('run #122 cannot reserve December 10 through either delayed schedule', () => {
  for (const slot of [first, second]) assert.equal(decide(slot, '2026-12-10T03:15:03Z'), false);
});
test('each normal slot is eligible precisely from its scheduled UTC minute', () => {
  assert.equal(decide(first, '2026-12-10T08:29:59Z'), false);
  assert.equal(decide(first, '2026-12-10T08:30:00Z'), true);
  assert.equal(decide(second, '2026-12-10T12:16:59Z'), false);
  assert.equal(decide(second, '2026-12-10T12:17:00Z'), true);
  assert.equal(decide(second, '2026-12-09T23:33:17Z'), true);
});
test('delays and reruns cannot reserve a different UTC day, including after the next valid slot', () => {
  assert.equal(decide(second,'2026-12-09T23:55:00Z','2026-12-10T13:00:00Z'),false);
  assert.equal(decide(first,'2026-12-10T03:15:03Z','2026-12-10T09:00:00Z'),false);
  assert.equal(decide(first,'2026-12-12T08:31:00Z'),true);
  assert.equal(decide(first,'2026-12-13T08:31:00Z'),false);
  assert.equal(decide(first,'2026-12-14T08:31:00Z'),false);
});
test('manual recovery follows the existing daily admission and unknown schedules fail closed', () => {
  assert.deepEqual(deliverySlot('workflow_dispatch', '', '', new Date()), { eligible: true, day: '' });
  assert.throws(() => decide('30 7 * * 2-6', '2026-12-10T08:30:00Z'), /UNKNOWN_DELIVERY_SLOT/);
  assert.throws(() => deliverySlot('schedule', first, '', new Date()), /INVALID_RUN_CREATION_TIME/);
});

test('the delivery gate precedes credentials and guarantees the same UTC day at reservation', () => {
  const workflow = fs.readFileSync(new URL('../.github/workflows/update-statistical-levels.yml', import.meta.url), 'utf8');
  const hosted = fs.readFileSync(new URL('./statistical-levels-hosted.mjs', import.meta.url), 'utf8');
  const steps = workflow.split('      - name: ');
  const gate = steps.findIndex(step => step.startsWith('Check UTC delivery slot'));
  assert.ok(gate > 0);
  for (const name of ['Setup Node','Install locked dependencies','Assume dedicated storage role','Archive, verify, seal']) {
    const index = steps.findIndex(step => step.startsWith(name));
    assert.ok(index > gate);
    assert.ok(steps[index].includes("if: steps.slot.outputs.eligible == 'true'"));
  }
  assert.ok(workflow.includes('STAT_LEVELS_DELIVERY_DAY: ${{ steps.slot.outputs.day }}'));
  const check = hosted.indexOf("requireValue(process.env.STAT_LEVELS_DELIVERY_DAY === now.slice(0, 10)");
  assert.ok(check > 0 && check < hosted.indexOf('const gate = await admitDaily'));
});
