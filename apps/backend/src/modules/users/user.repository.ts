import { eq } from "drizzle-orm";
import type { Database } from "../../db/client.ts";
import { users, type UserRow } from "../../db/schema.ts";

export interface NewUser {
  username: string;
  passwordHash: string;
}

/**
 * Abstraction over user persistence (DIP): services depend on this interface,
 * never on Drizzle directly, so the store can be swapped or mocked in tests.
 */
export interface UserRepository {
  findByUsername(username: string): Promise<UserRow | null>;
  findById(id: string): Promise<UserRow | null>;
  create(user: NewUser): Promise<UserRow>;
}

export class DrizzleUserRepository implements UserRepository {
  constructor(private readonly db: Database) {}

  async findByUsername(username: string): Promise<UserRow | null> {
    const [row] = await this.db.select().from(users).where(eq(users.username, username)).limit(1);
    return row ?? null;
  }

  async findById(id: string): Promise<UserRow | null> {
    const [row] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return row ?? null;
  }

  async create(user: NewUser): Promise<UserRow> {
    const [row] = await this.db
      .insert(users)
      .values({ username: user.username, passwordHash: user.passwordHash })
      .returning();
    return row!;
  }
}
