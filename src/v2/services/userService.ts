import { randomBytes } from 'crypto';
import { Acounter, Draft, Edit, RefreshToken, User, UserLike } from '../models';
import type { IUser } from '../models/user';

const MAX_CREATE_ATTEMPTS = 3;
const MAX_USERNAME_BASE_LENGTH = 78;

// Escapes text for use inside a regular expression
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Finds a user by email, ignoring case
async function findUserByEmail(email: string): Promise<IUser | null> {
  return User.findOne({ email: new RegExp(`^${escapeRegex(email)}$`, 'i') });
}

// Builds a unique-looking username from the email name part
function makeUsername(email: string): string {
  const base = email
    .split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '_')
    .slice(0, MAX_USERNAME_BASE_LENGTH);
  return `${base || 'song_user'}_${randomBytes(3).toString('hex')}`;
}

// Creates a user, tolerating duplicate-key races
async function createUser(email: string): Promise<IUser> {
  for (let attempt = 0; attempt < MAX_CREATE_ATTEMPTS; attempt++) {
    const counter = await Acounter.findOneAndUpdate(
      { _id: 'users' },
      { $inc: { seq: 1 } },
      { new: true, upsert: true },
    );
    try {
      return await User.create({
        userId: counter!.seq,
        username: makeUsername(email),
        email,
        role: 'user',
        name: '',
        photoUrl: '',
        lastseen: new Date(),
      });
    } catch (error: any) {
      if (error.code !== 11000) throw error;
      const existing = await findUserByEmail(email);
      if (existing) return existing;
    }
  }
  throw new Error('Could not create the user');
}

// Returns the user for a verified email, creating the account on first sign-in
export async function findOrCreateUserByEmail(email: string): Promise<IUser> {
  const existing = await findUserByEmail(email);
  if (!existing) return createUser(email);
  existing.lastseen = new Date();
  return existing.save();
}

// Removes sensitive and internal fields before sending a user to a client
export function toPublicUser(user: IUser): Record<string, unknown> {
  const publicUser = user.toObject() as Record<string, unknown>;
  delete publicUser._id;
  delete publicUser.__v;
  delete publicUser.keycloakSubject;
  delete publicUser.googleId;
  return publicUser;
}

// Deletes the account and all data tied to it
export async function deleteUserAccount(user: IUser): Promise<void> {
  const { userId } = user;
  await Promise.all([
    Draft.deleteMany({ userId }),
    Edit.deleteMany({ userId }),
    UserLike.deleteMany({ userId }),
    RefreshToken.deleteMany({ userId }),
  ]);
  await User.deleteOne({ _id: user._id });
}
