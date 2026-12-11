import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { existsSync } from "node:fs";
import type { FleetPersistedState, FleetPersistenceAdapter } from "./persistence";
import { validatePersistedState } from "./persistence";

export class FileFleetPersistence implements FleetPersistenceAdapter {
  constructor(private readonly filePath: string) {}

  load(): FleetPersistedState | undefined {
    if (!existsSync(this.filePath)) return undefined;
    try {
      return validatePersistedState(JSON.parse(readFileSync(this.filePath, "utf8")));
    } catch (error) {
      const reason = error instanceof Error ? error.message : "unknown parse error";
      throw new Error(`Fleet recovery state at ${this.filePath} is unreadable or corrupt: ${reason}`);
    }
  }

  save(state: FleetPersistedState): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    const temporaryPath = join(dirname(this.filePath), `.${Date.now()}-${process.pid}.tmp`);
    writeFileSync(temporaryPath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
    renameSync(temporaryPath, this.filePath);
  }
}
