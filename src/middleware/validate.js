// Input validation with zod: every body and query is checked before it reaches
// the database. Invalid input gets a 400 response with a message per field.
import { z } from 'zod';
import HttpError from '../utils/http-error.js';

const text = (min, max, label) =>
  z.string({ error: `${label} is required.` })
    .trim()
    .min(min, min <= 1 ? `${label} is required.` : `${label} must be at least ${min} characters.`)
    .max(max, `${label} must be at most ${max} characters.`);

export const email = z.string({ error: 'Email is required.' }).trim().toLowerCase().max(254, 'Email is too long.').pipe(z.email('Enter a valid email address.'));
export const password = z
  .string({ error: 'Password is required.' })
  .min(8, 'Password must be at least 8 characters.')
  .max(72, 'Password must be at most 72 characters.')
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Password must contain at least one letter and one number.');

const id = z.coerce.number().int().positive();
const displayName = text(2, 50, 'Name');

// ---- Account ----
export const registerSchema = z
  .object({ displayName, email, password, confirmPassword: z.string() })
  .refine((d) => d.password === d.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match.' });

export const loginSchema = z.object({ email, password: z.string().min(1, 'Password is required.').max(200), remember: z.any().optional() });

const optionalNumber = (min, max, label) =>
  z.union([z.literal('').transform(() => null), z.coerce.number({ error: `${label} must be a number.` }).min(min, `${label} must be at least ${min}.`).max(max, `${label} must be at most ${max}.`)]).nullable().optional();

export const profileSchema = z.object({
  displayName,
  unit: z.enum(['kg', 'lb']),
  barWeight: z.coerce.number({ error: 'Bar weight must be a number.' }).min(0, 'Bar weight cannot be negative.').max(110, 'Bar weight is too high.'),
  bodyweight: optionalNumber(20, 880, 'Bodyweight'),
});

export const passwordChangeSchema = z
  .object({ currentPassword: z.string().min(1, 'Enter your current password.'), newPassword: password, confirmPassword: z.string() })
  .refine((d) => d.newPassword === d.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match.' });

// ---- Exercises ----
export const exerciseQuery = z.object({
  q: z.string().trim().max(60).optional().default(''),
  muscle: z.string().trim().max(60).optional().default(''),
  equipment: z.string().trim().max(60).optional().default(''),
  category: z.string().trim().max(60).optional().default(''),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
});
export const customExerciseSchema = z.object({ name: text(2, 120, 'Name'), category: z.string().trim().max(60).optional(), description: z.string().trim().max(2000).optional() });

// ---- Routines ----
export const routineSchema = z.object({
  title: text(2, 80, 'Title'),
  description: z.string().trim().max(1000, 'Description must be at most 1000 characters.').optional(),
  isPublic: z.boolean().optional(),
});
export const routineUpdateSchema = routineSchema.partial().refine((d) => Object.keys(d).length > 0, 'Nothing to update.');

const itemFields = {
  targetSets: z.coerce.number().int().min(1, 'At least 1 set.').max(20, 'At most 20 sets.'),
  repsMin: z.coerce.number().int().min(1).max(100),
  repsMax: z.coerce.number().int().min(1).max(100),
  restSeconds: z.coerce.number().int().min(0).max(900, 'Rest can be at most 15 minutes.'),
  notes: z.string().trim().max(300),
};
const repsOrdered = (d) => d.repsMin === undefined || d.repsMax === undefined || d.repsMax >= d.repsMin;
export const routineItemSchema = z.object({ exerciseId: id, ...Object.fromEntries(Object.entries(itemFields).map(([k, v]) => [k, v.optional()])) })
  .refine(repsOrdered, { path: ['repsMax'], message: 'Maximum reps must be at least the minimum.' });
export const routineItemUpdateSchema = z.object(Object.fromEntries(Object.entries(itemFields).map(([k, v]) => [k, v.optional()])))
  .refine(repsOrdered, { path: ['repsMax'], message: 'Maximum reps must be at least the minimum.' });
export const reorderSchema = z.object({ ids: z.array(id).max(100) });

// ---- Workouts ----
export const startWorkoutSchema = z.object({ routineId: id.optional().nullable(), title: z.string().trim().min(2).max(80).optional() });
export const workoutUpdateSchema = z.object({ title: text(2, 80, 'Title').optional(), notes: z.string().trim().max(1000).optional() });
export const addExerciseSchema = z.object({ exerciseId: id });
// The API always works in kilograms; the browser converts pounds before sending.
export const setSchema = z.object({
  weightKg: z.coerce.number({ error: 'Weight must be a number.' }).min(0, 'Weight cannot be negative.').max(1000, 'Weight is too high.'),
  reps: z.coerce.number({ error: 'Reps must be a number.' }).int('Reps must be a whole number.').min(1, 'At least 1 rep.').max(100, 'At most 100 reps.'),
  rpe: z.union([z.null(), z.coerce.number().min(5, 'RPE is between 5 and 10.').max(10, 'RPE is between 5 and 10.').multipleOf(0.5, 'RPE goes in steps of 0.5.')]).optional(),
  isWarmup: z.boolean().optional(),
});
export const setUpdateSchema = setSchema.partial();
export const historyQuery = z.object({
  q: z.string().trim().max(60).optional().default(''),
  from: z.iso.date().optional().or(z.literal('').transform(() => undefined)),
  to: z.iso.date().optional().or(z.literal('').transform(() => undefined)),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
});

// ---- Goals ----
export const goalSchema = z.object({
  exerciseId: id,
  targetKg: z.coerce.number({ error: 'Target must be a number.' }).min(1, 'Target must be at least 1.').max(1000, 'Target is too high.'),
  targetDate: z.iso.date('Choose a valid date.').optional().nullable().or(z.literal('').transform(() => null)),
});

// ---- Admin ----
export const adminUserUpdate = z.object({ isBlocked: z.boolean() });

// ---- Helpers ----
export function fieldErrors(zodError) {
  const out = {};
  for (const issue of zodError.issues) {
    const key = issue.path.join('.') || '_form';
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export function parse(schema, data) {
  const r = schema.safeParse(data ?? {});
  if (!r.success) {
    const errors = fieldErrors(r.error);
    throw HttpError.badRequest(Object.values(errors)[0] || 'Invalid input.', errors);
  }
  return r.data;
}

export function parseId(value, label = 'Item') {
  const r = id.safeParse(value);
  if (!r.success) throw HttpError.notFound(`${label} not found.`);
  return r.data;
}
