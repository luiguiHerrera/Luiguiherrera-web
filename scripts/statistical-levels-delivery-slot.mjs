import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const slots = new Map([['30 8 * * 2-6', 8 * 60 + 30], ['17 12 * * 2-6', 12 * 60 + 17]]);

export function deliverySlot(event, schedule, createdAt, now) {
  if (event === 'workflow_dispatch') return { eligible: true, day: '' };
  if (event !== 'schedule' || !slots.has(schedule)) throw new Error('UNKNOWN_DELIVERY_SLOT');
  const created = new Date(createdAt);
  if (!createdAt || !Number.isFinite(created.getTime()) || created > now) throw new Error('INVALID_RUN_CREATION_TIME');
  const day = created.toISOString().slice(0, 10);
  const weekday = created.getUTCDay();
  const minute = created.getUTCHours() * 60 + created.getUTCMinutes();
  const eligible = day === now.toISOString().slice(0, 10) && weekday >= 2 && weekday <= 6 && minute >= slots.get(schedule);
  return { eligible, day };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { eligible, day } = deliverySlot(process.env.GITHUB_EVENT_NAME, process.env.SLOT_CRON, process.argv[2], new Date());
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `eligible=${eligible}\nday=${day}\n`);
  if (!eligible) console.log('Scheduled delivery outside its UTC slot. No daily selection will be made.');
}
