import type { SandboxProvider } from "./types";

type MockSandbox = {
  createdAt: number;
  stopRequestedAt?: number;
};

export class MockProvider implements SandboxProvider {
  kind = "mock" as const;
  private sequence = 0;
  private sandboxes = new Map<string, MockSandbox>();

  constructor(
    private startupMs = 800,
    private stopMs = 1_400,
  ) {}

  async create(): Promise<{ externalId: string }> {
    this.sequence += 1;
    const externalId = `mx_${this.sequence.toString().padStart(4, "0")}`;
    this.sandboxes.set(externalId, { createdAt: Date.now() });
    return { externalId };
  }

  async stop(externalId: string): Promise<void> {
    const sandbox = this.sandboxes.get(externalId);
    if (sandbox && !sandbox.stopRequestedAt) sandbox.stopRequestedAt = Date.now();
  }

  async status(externalId: string): Promise<{ state: string; stop?: { status?: string } }> {
    const sandbox = this.sandboxes.get(externalId);
    if (!sandbox) {
      const error = new Error("mock sandbox absent") as Error & { status?: number };
      error.status = 404;
      throw error;
    }
    const now = Date.now();
    if (sandbox.stopRequestedAt) {
      const elapsed = now - sandbox.stopRequestedAt;
      return {
        state: elapsed >= this.stopMs ? "archived" : "archiving",
        stop: { status: elapsed >= this.stopMs ? "completed" : "pending" },
      };
    }
    return { state: now - sandbox.createdAt >= this.startupMs ? "ready" : "provisioning" };
  }
}
