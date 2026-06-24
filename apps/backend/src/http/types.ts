import type { TokenService } from "../modules/auth/jwt.ts";
import type { AuthService } from "../modules/auth/auth.service.ts";
import type { CameraService } from "../modules/cameras/camera.service.ts";
import type { AlertService } from "../modules/alerts/alert.service.ts";

/** Services available to route handlers, injected once at the composition root. */
export interface Services {
  auth: AuthService;
  cameras: CameraService;
  alerts: AlertService;
  tokens: TokenService;
}

/** Hono environment: app-wide bindings + per-request auth context. */
export interface AppEnv {
  Variables: {
    services: Services;
    auth: { userId: string; username: string };
  };
}
