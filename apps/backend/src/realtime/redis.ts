import { Redis } from "ioredis";
import { CHANNELS, type CameraCommand, type DetectionEvent, type StatsMessage } from "@vms/shared";
import type { CommandBus, WorkerEventHandler } from "./ports.ts";

/** Publishes camera commands to the worker over Redis pub/sub. */
export class RedisCommandBus implements CommandBus {
  constructor(private readonly pub: Redis) {}

  async publishCommand(command: CameraCommand): Promise<void> {
    await this.pub.publish(CHANNELS.commands, JSON.stringify(command));
  }
}

type WorkerMessage = DetectionEvent | StatsMessage;

/**
 * Subscribes to worker → API events and dispatches them to the handler.
 * Uses its own connection (ioredis connections in subscribe mode can't issue
 * other commands).
 */
export class RedisEventConsumer {
  constructor(
    private readonly sub: Redis,
    private readonly handler: WorkerEventHandler,
  ) {}

  async start(): Promise<void> {
    await this.sub.subscribe(CHANNELS.events);
    this.sub.on("message", (_channel, raw) => {
      void this.dispatch(raw);
    });
  }

  private async dispatch(raw: string): Promise<void> {
    let msg: WorkerMessage;
    try {
      msg = JSON.parse(raw) as WorkerMessage;
    } catch {
      console.error("[events] dropping malformed message");
      return;
    }
    try {
      if (msg.type === "person_detected") await this.handler.onDetection(msg);
      else if (msg.type === "stats") this.handler.onStats(msg);
    } catch (err) {
      console.error("[events] handler error", err);
    }
  }
}
