// Training calculations shared by the server (the browser mirrors e1rm() in public/js/lib.js).

/** Estimated one-rep max (Epley formula): weight × (1 + reps / 30). */
export function e1rm(weightKg, reps) {
  if (!(weightKg > 0) || !(reps > 0)) return 0;
  return reps === 1 ? weightKg : Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

export const KG_PER_LB = 0.45359237;
export const toKg = (value, unit) => (unit === 'lb' ? Math.round((value * KG_PER_LB) * 100) / 100 : value);
export const fromKg = (kg, unit) => (unit === 'lb' ? Math.round((kg / KG_PER_LB) * 10) / 10 : Math.round(kg * 100) / 100);
