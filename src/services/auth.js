// Password hashing and credential checks.
import bcrypt from 'bcryptjs';
import * as users from '../models/users.js';
import HttpError from '../utils/http-error.js';

const ROUNDS = process.env.NODE_ENV === 'test' ? 4 : 12;
// Compared against when the email does not exist, so the response time is the
// same either way and attackers cannot find out which emails are registered.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', ROUNDS);

export const hashPassword = (pw) => bcrypt.hash(pw, ROUNDS);

export async function register({ email, displayName, password }) {
  if (await users.findByEmail(email)) throw HttpError.conflict('An account with this email already exists.');
  try {
    return await users.create({ email, displayName, passwordHash: await hashPassword(password) });
  } catch (err) {
    if (err.code === '23505') throw HttpError.conflict('An account with this email already exists.'); // unique violation (race)
    throw err;
  }
}

/** Returns { user } on success, { blocked: true } for a blocked account, or null. */
export async function verifyCredentials(email, password) {
  const user = await users.findAuthByEmail(email);
  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !ok) return null;
  if (user.is_blocked) return { blocked: true };
  delete user.password_hash;
  return { user };
}

export async function checkPassword(userId, password) {
  const u = await users.findAuthById(userId);
  return !!u && bcrypt.compare(password, u.password_hash);
}
