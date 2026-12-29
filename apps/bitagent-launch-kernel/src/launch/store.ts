import fs from "node:fs/promises";
import path from "node:path";
import type { BitAgentWorkflowState, WorkflowStore } from "./types.js";

function clone<T>(value: T): T {
  return structuredClone(value);
}

export class InMemoryWorkflowStore implements WorkflowStore {
  private readonly states = new Map<string, BitAgentWorkflowState>();

  async get(id: string) {
    const state = this.states.get(id);
    return state ? clone(state) : null;
  }

  async save(state: BitAgentWorkflowState) {
    this.states.set(state.id, clone(state));
  }

  async list() {
    return [...this.states.values()].map(clone);
  }
}

const FORBIDDEN_IDS = new Set(["__proto__", "prototype", "constructor"]);

export class FileWorkflowStore implements WorkflowStore {
  private operation: Promise<unknown> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  private async readAll(): Promise<Record<string, BitAgentWorkflowState>> {
    try {
      const parsed = JSON.parse(await fs.readFile(this.filePath, "utf8")) as Record<string, BitAgentWorkflowState>;
      const safe = Object.create(null) as Record<string, BitAgentWorkflowState>;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [key, value] of Object.entries(parsed)) {
          if (!FORBIDDEN_IDS.has(key)) safe[key] = value;
        }
      }
      return safe;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return Object.create(null) as Record<string, BitAgentWorkflowState>;
      }
      throw error;
    }
  }

  async get(id: string) {
    if (FORBIDDEN_IDS.has(id)) return null;
    await this.operation;
    const all = await this.readAll();
    const state = Object.hasOwn(all, id) ? all[id] : undefined;
    return state ? clone(state) : null;
  }

  async save(state: BitAgentWorkflowState) {
    if (FORBIDDEN_IDS.has(state.id)) {
      throw new Error("Invalid workflow identifier");
    }
    const next = this.operation.then(async () => {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      const all = await this.readAll();
      all[state.id] = clone(state);
      const temporary = `${this.filePath}.${process.pid}.tmp`;
      await fs.writeFile(temporary, `${JSON.stringify(all, null, 2)}\n`, "utf8");
      await fs.rename(temporary, this.filePath);
    });
    this.operation = next.catch(() => undefined);
    await next;
  }

  async list() {
    await this.operation;
    return Object.values(await this.readAll()).map(clone);
  }
}
