import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";

const STALE_AFTER_MS = 15_000;
const HEARTBEAT_MS = 5_000;

type LockContents = {
  pid: number;
  token: string;
  runId: string;
  createdAt: number;
  heartbeatAt: number;
};

function processAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readLock(filePath: string): LockContents | undefined {
  try {
    const value = JSON.parse(readFileSync(filePath, "utf8")) as Partial<LockContents>;
    if (!Number.isInteger(value.pid) || typeof value.token !== "string" || typeof value.runId !== "string") return undefined;
    return {
      pid: value.pid as number,
      token: value.token,
      runId: value.runId,
      createdAt: typeof value.createdAt === "number" ? value.createdAt : 0,
      heartbeatAt: typeof value.heartbeatAt === "number" ? value.heartbeatAt : 0,
    };
  } catch {
    return undefined;
  }
}

export class FleetProcessLock {
  private readonly token = randomUUID();
  private heartbeat: NodeJS.Timeout | undefined;
  private released = false;

  private constructor(private readonly filePath: string, private readonly runId: string) {}

  static acquire(filePath: string, runId: string): FleetProcessLock {
    mkdirSync(dirname(filePath), { recursive: true });
    const lock = new FleetProcessLock(filePath, runId);

    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const descriptor = openSync(filePath, "wx");
        writeFileSync(descriptor, `${JSON.stringify(lock.contents())}\n`, "utf8");
        closeSync(descriptor);
        lock.startHeartbeat();
        process.once("exit", () => lock.release());
        return lock;
      } catch (error) {
        if (!(typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "EEXIST")) throw error;
        const existing = readLock(filePath);
        const fresh = existing && Date.now() - existing.heartbeatAt < STALE_AFTER_MS;
        if (existing?.pid === process.pid) {
          lock.startHeartbeat();
          return lock;
        }
        if (existing && fresh && processAlive(existing.pid)) {
          throw new Error(`Another FleetGuard real-provider process already owns ${filePath} (pid ${existing.pid}). Refusing multi-instance real operation.`);
        }
        const stalePath = `${filePath}.stale.${Date.now()}.${process.pid}`;
        renameSync(filePath, stalePath);
      }
    }
    throw new Error(`Could not acquire FleetGuard process lock at ${filePath}.`);
  }

  private contents(): LockContents {
    const now = Date.now();
    return { pid: process.pid, token: this.token, runId: this.runId, createdAt: now, heartbeatAt: now };
  }

  private startHeartbeat() {
    if (this.heartbeat) return;
    this.heartbeat = setInterval(() => {
      if (this.released || !existsSync(this.filePath)) return;
      const existing = readLock(this.filePath);
      if (existing?.pid !== process.pid) return;
      writeFileSync(this.filePath, `${JSON.stringify({ ...existing, heartbeatAt: Date.now() })}\n`, "utf8");
    }, HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  release() {
    if (this.released) return;
    this.released = true;
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (!existsSync(this.filePath)) return;
    const existing = readLock(this.filePath);
    if (existing?.token !== this.token && existing?.pid !== process.pid) return;
    try {
      renameSync(this.filePath, `${this.filePath}.released.${Date.now()}.${process.pid}`);
    } catch {
    }
  }
}
