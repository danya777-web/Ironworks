// Plate calculator maths (no DOM code, so it is also unit-tested in Node).

// Competition plate colours: red 25, blue 20, yellow 15, green 10, white 5.
export const KG_PLATES = [
  { w: 25, fill: 'var(--plate-25)', h: 184, t: 30 }, { w: 20, fill: 'var(--plate-20)', h: 176, t: 26 },
  { w: 15, fill: 'var(--plate-15)', h: 160, t: 22 }, { w: 10, fill: 'var(--plate-10)', h: 144, t: 18 },
  { w: 5, fill: 'var(--plate-5)', h: 108, t: 14, stroke: true }, { w: 2.5, fill: 'var(--plate-25)', h: 86, t: 11 },
  { w: 1.25, fill: 'var(--plate-small)', h: 72, t: 9 },
];
export const LB_PLATES = [
  { w: 45, fill: 'var(--plate-20)', h: 184, t: 28 }, { w: 35, fill: 'var(--plate-15)', h: 168, t: 24 },
  { w: 25, fill: 'var(--plate-10)', h: 150, t: 20 }, { w: 10, fill: 'var(--plate-5)', h: 112, t: 14, stroke: true },
  { w: 5, fill: 'var(--plate-25)', h: 92, t: 11 }, { w: 2.5, fill: 'var(--plate-small)', h: 76, t: 9 },
];

/** Plates per side for a total weight (all values in the user's unit). */
export function computePlates(total, bar, unit = 'kg') {
  const set = unit === 'lb' ? LB_PLATES : KG_PLATES;
  const res = { plates: [], perSide: 0, remainder: 0, belowBar: false };
  if (!(total > 0) || total < bar) {
    res.belowBar = total > 0 && total < bar;
    return res;
  }
  let side = Math.round(((total - bar) / 2) * 1000) / 1000;
  res.perSide = side;
  for (const p of set) {
    while (side + 1e-9 >= p.w) {
      res.plates.push(p);
      side = Math.round((side - p.w) * 1000) / 1000;
    }
  }
  res.remainder = Math.round(side * 2 * 100) / 100; // weight that cannot be loaded with standard plates
  return res;
}

export function describePlates(r, unit) {
  if (r.belowBar) return 'Lighter than the empty bar';
  if (!r.plates.length) return r.remainder ? `Bar only (+${r.remainder} ${unit} can't be loaded)` : 'Empty bar';
  const txt = `Each side: ${r.plates.map((p) => p.w).join(' + ')}`;
  return r.remainder ? `${txt} (+${r.remainder} ${unit} can't be loaded)` : txt;
}

