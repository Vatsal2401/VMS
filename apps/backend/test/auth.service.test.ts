import { describe, expect, it } from "bun:test";
import { AuthService } from "../src/modules/auth/auth.service.ts";
import { JwtTokenService } from "../src/modules/auth/jwt.ts";
import { BunPasswordHasher } from "../src/modules/auth/password.ts";
import { ConflictError, UnauthorizedError } from "../src/lib/errors.ts";
import { InMemoryUserRepository } from "./fakes.ts";

function makeService() {
  const users = new InMemoryUserRepository();
  const tokens = new JwtTokenService("test-secret-test-secret", 3600);
  return { service: new AuthService(users, new BunPasswordHasher(), tokens), users, tokens };
}

describe("AuthService", () => {
  it("signs up a new user and issues a verifiable token", async () => {
    const { service, tokens } = makeService();
    const result = await service.signup("darshan", "secret123");
    expect(result.user.username).toBe("darshan");
    const payload = await tokens.verify(result.token);
    expect(payload.username).toBe("darshan");
    expect(payload.sub).toBe(result.user.id);
  });

  it("rejects duplicate usernames", async () => {
    const { service } = makeService();
    await service.signup("darshan", "secret123");
    await expect(service.signup("darshan", "another1")).rejects.toBeInstanceOf(ConflictError);
  });

  it("logs in with correct credentials", async () => {
    const { service } = makeService();
    await service.signup("darshan", "secret123");
    const result = await service.login("darshan", "secret123");
    expect(result.user.username).toBe("darshan");
  });

  it("rejects wrong password and unknown user identically", async () => {
    const { service } = makeService();
    await service.signup("darshan", "secret123");
    await expect(service.login("darshan", "wrongpass")).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(service.login("ghost", "secret123")).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
