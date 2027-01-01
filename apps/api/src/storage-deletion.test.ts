import assert from "node:assert/strict";
import test from "node:test";
import { processStorageDeletionJobs } from "./retention.js";

function fixture(options: { remove?: () => Promise<void>; attempts?: number } = {}) {
  const calls: string[] = [];
  const job = { id: "job-1", storageKey: "00000000-0000-4000-8000-000000000001", status: "PENDING" as const, leaseUntil: null, attempts: options.attempts ?? 0 };
  let status = "PENDING";
  let lockedBy: string | null = null;
  const prisma = {
    storageDeletionJob: {
      findMany: async (args: unknown) => { calls.push("find"); assert.ok(args); return [job]; },
      updateMany: async ({ where, data }: {
        where: { id: string; lockedBy?: string };
        data: Record<string, unknown>;
      }) => {
        assert.equal(where.id, job.id);
        if (data.status === "PROCESSING") {
          calls.push("claim");
          status = "PROCESSING";
          lockedBy = String(data.lockedBy);
          return { count: 1 };
        }
        if (where.lockedBy !== lockedBy || status !== "PROCESSING") return { count: 0 };
        calls.push(String(data.status));
        status = String(data.status);
        lockedBy = null;
        return { count: 1 };
      },
    },
  };
  const storage = {
    put: async () => ({ key: job.storageKey, checksum: "x", byteSize: 1 }),
    get: async () => Buffer.from("x"),
    remove: async (key: string) => { calls.push("remove"); assert.equal(key, job.storageKey); await options.remove?.(); },
  };
  return { prisma, storage, calls };
}

test("durable storage deletion claims a due job and marks it completed", async () => {
  const { prisma, storage, calls } = fixture();
  const result = await processStorageDeletionJobs(prisma as never, storage, { workerId: "worker-a" });
  assert.deepEqual(result, { completed: 1, retried: 0 });
  assert.deepEqual(calls, ["find", "claim", "remove", "COMPLETED"]);
});

test("storage deletion failure is persisted for a later retry", async () => {
  const { prisma, storage, calls } = fixture({ remove: async () => { throw new Error("temporary storage outage"); }, attempts: 2 });
  const result = await processStorageDeletionJobs(prisma as never, storage, { workerId: "worker-a", now: new Date("2026-12-29T00:00:00.000Z") });
  assert.deepEqual(result, { completed: 0, retried: 1 });
  assert.deepEqual(calls, ["find", "claim", "remove", "FAILED"]);
});

test("storage deletion rejects unsafe batch and lease configuration", async () => {
  const { prisma, storage } = fixture();
  await assert.rejects(processStorageDeletionJobs(prisma as never, storage, { workerId: "worker-a", batchSize: 0 }), /batch size/);
  await assert.rejects(processStorageDeletionJobs(prisma as never, storage, { workerId: "worker-a", leaseMs: 1 }), /lease/);
});
