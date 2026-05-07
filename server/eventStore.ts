import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { CommandEvent } from "../src/shared/types";
import { makeId, nowIso } from "./ids";

export class EventStore {
  readonly eventPath: string;
  private events: CommandEvent[] = [];

  constructor(eventPath: string) {
    this.eventPath = eventPath;
  }

  async load(): Promise<CommandEvent[]> {
    try {
      const raw = await readFile(this.eventPath, "utf8");
      this.events = raw
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => JSON.parse(line) as CommandEvent);
    } catch {
      this.events = [];
    }
    return this.all();
  }

  all(): CommandEvent[] {
    return [...this.events];
  }

  async append(type: CommandEvent["type"], payload: Record<string, unknown>): Promise<CommandEvent> {
    const event: CommandEvent = {
      id: makeId("evt"),
      type,
      createdAt: nowIso(),
      payload
    };
    await mkdir(path.dirname(this.eventPath), { recursive: true });
    await writeFile(this.eventPath, `${JSON.stringify(event)}\n`, {
      flag: "a",
      encoding: "utf8"
    });
    this.events.push(event);
    return event;
  }

  async clear(): Promise<void> {
    await mkdir(path.dirname(this.eventPath), { recursive: true });
    await writeFile(this.eventPath, "", { encoding: "utf8" });
    this.events = [];
  }
}
