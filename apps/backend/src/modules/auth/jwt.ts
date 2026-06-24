import { sign, verify } from "hono/jwt";
import { UnauthorizedError } from "../../lib/errors.ts";

export interface TokenPayload {
  sub: string; // user id
  username: string;
}

/** Token issuing/verification behind an interface (DIP / testability). */
export interface TokenService {
  issue(payload: TokenPayload): Promise<string>;
  verify(token: string): Promise<TokenPayload>;
}

export class JwtTokenService implements TokenService {
  constructor(
    private readonly secret: string,
    private readonly expiresInSeconds: number,
  ) {}

  async issue(payload: TokenPayload): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    return sign({ ...payload, iat: now, exp: now + this.expiresInSeconds }, this.secret, "HS256");
  }

  async verify(token: string): Promise<TokenPayload> {
    try {
      const decoded = (await verify(token, this.secret, "HS256")) as unknown as TokenPayload;
      return { sub: decoded.sub, username: decoded.username };
    } catch {
      throw new UnauthorizedError("Invalid or expired token");
    }
  }
}
