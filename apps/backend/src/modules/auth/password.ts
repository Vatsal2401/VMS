/** Password hashing, isolated behind an interface so the algorithm is swappable. */
export interface PasswordHasher {
  hash(plain: string): Promise<string>;
  verify(plain: string, hash: string): Promise<boolean>;
}

/** Bun's built-in bcrypt — no extra dependency. */
export class BunPasswordHasher implements PasswordHasher {
  hash(plain: string): Promise<string> {
    return Bun.password.hash(plain, { algorithm: "bcrypt", cost: 10 });
  }
  async verify(plain: string, hash: string): Promise<boolean> {
    // A malformed/dummy hash (used to avoid user-enumeration timing) must yield
    // false, not throw.
    try {
      return await Bun.password.verify(plain, hash);
    } catch {
      return false;
    }
  }
}
