import { ConflictError, UnauthorizedError } from "../../lib/errors.ts";
import type { UserRepository } from "../users/user.repository.ts";
import type { TokenService } from "./jwt.ts";
import type { PasswordHasher } from "./password.ts";

export interface AuthResult {
  token: string;
  user: { id: string; username: string };
}

/**
 * Auth use-cases. Depends only on abstractions (repository, hasher, tokens) —
 * easy to unit-test with fakes, and the single place auth policy lives (SRP).
 */
export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async signup(username: string, password: string): Promise<AuthResult> {
    const existing = await this.users.findByUsername(username);
    if (existing) throw new ConflictError("Username already taken");

    const passwordHash = await this.hasher.hash(password);
    const user = await this.users.create({ username, passwordHash });
    return this.toResult(user.id, user.username);
  }

  async login(username: string, password: string): Promise<AuthResult> {
    const user = await this.users.findByUsername(username);
    // Constant-ish work even when the user is missing avoids trivial user enumeration.
    const hash = user?.passwordHash ?? "$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinv";
    const ok = await this.hasher.verify(password, hash);
    if (!user || !ok) throw new UnauthorizedError("Invalid credentials");

    return this.toResult(user.id, user.username);
  }

  private async toResult(id: string, username: string): Promise<AuthResult> {
    const token = await this.tokens.issue({ sub: id, username });
    return { token, user: { id, username } };
  }
}
