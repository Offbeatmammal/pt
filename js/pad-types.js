// The user's pads: [{ id, name, dryG, removed }]. This list is the only place a pad's name and dry weight are kept.
// Pad changes refer to a pad by id (`on` and `off`), so correcting a pad corrects every entry that used it.
// A pad deleted from the list is only marked as removed, so past entries still know what it was.

import { setting, saveSetting } from './settings.js';
import { allEntries, importData, newId } from './db.js';

const allPads = () => setting('padTypes') || [];

export const listedPads = () => allPads().filter((p) => !p.removed);

export const padById = (id) => (id ? allPads().find((p) => p.id === id) || null : null);

export async function addPad({ name, dryG }) {
  const pad = { id: newId(), name, dryG };
  await saveSetting('padTypes', [...allPads(), pad]);
  return pad;
}

export async function updatePad(id, changes) {
  await saveSetting('padTypes', allPads().map((p) => (p.id === id ? { ...p, ...changes } : p)));
}

export const removePad = (id) => updatePad(id, { removed: true });

// Weight gained by the pad that came off at a pad change (about 1 ml of urine per gram), or null if it wasn't weighed
// or its dry weight isn't known.
export function padLeakG(entry) {
  if (entry.type !== 'pad' || !(entry.offG > 0)) return null;
  const dryG = padById(entry.off)?.dryG;
  return dryG > 0 ? Math.max(0, Math.round((entry.offG - dryG) * 10) / 10) : null;
}

// Pads from a backup being merged in. Where both have a pad, the one on this device wins.
export async function mergePads(pads) {
  if (!Array.isArray(pads)) return;
  const added = pads.filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && !padById(p.id));
  if (added.length) await saveSetting('padTypes', [...allPads(), ...added]);
}

// Version 0.6.0 copied the pad's name and dry weight into each entry. Swap those copies for the pad's id: the pad with
// the same details, or the only pad listed (its details were edited since), or else a removed pad made from the copy.
export async function linkPads() {
  const pads = [...allPads()];
  const listed = listedPads();
  const isCopy = (value) => value !== null && typeof value === 'object';
  const link = (value) => {
    if (!isCopy(value)) return value;
    const dryG = value.dryG ?? null;
    let pad = pads.find((p) => p.name === value.name && (p.dryG ?? null) === dryG);
    if (!pad && listed.length === 1) [pad] = listed;
    if (!pad) {
      pad = { id: newId(), name: String(value.name), dryG, removed: true };
      pads.push(pad);
    }
    return pad.id;
  };
  const entries = (await allEntries())
    .filter((e) => e.type === 'pad' && (isCopy(e.on) || isCopy(e.off)))
    .map((e) => ({ ...e, on: link(e.on), off: link(e.off) }));
  if (pads.length > allPads().length) await saveSetting('padTypes', pads);
  if (entries.length) await importData({ entries }, 'merge');
  if (!setting('padsLinked')) await saveSetting('padsLinked', true);
}
