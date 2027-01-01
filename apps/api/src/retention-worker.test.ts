import assert from "node:assert/strict";
import test from "node:test";
import { isRetentionCycleSuccessful, runRetentionLoop } from "./retention-worker.js";
import { processStorageDeletionJobs } from "./retention.js";

function journalTransaction(calls: string[], rows = [{ id: "journal-1", relationshipId: "relationship-1" }]) {
  return async (callback: (tx: unknown) => Promise<unknown>) => callback({
    teacherLessonRecord: {
      findMany: async (args: {
        where: { relationship: { status: { not: "ACTIVE" }; endsAt: { lte: Date } } };
        select: { id: true; relationshipId: true };
      }) => {
        calls.push("journal.findMany");
        assert.equal(args.where.relationship.status.not, "ACTIVE");
        assert.ok(args.where.relationship.endsAt.lte instanceof Date);
        assert.deepEqual(args.select, { id: true, relationshipId: true });
        return rows;
      },
      deleteMany: async () => { calls.push("journal.deleteMany"); return { count: rows.length }; },
    },
    auditEvent: {
      createMany: async ({ data }: { data: { resourceId: string; metadata: { relationshipId: string } }[] }) => {
        calls.push("journal.audit");
        assert.deepEqual(data.map((entry) => entry.resourceId), rows.map((entry) => entry.id));
        assert.deepEqual(data[0]?.metadata, { relationshipId: rows[0]?.relationshipId });
        return { count: data.length };
      },
    },
  });
}

function storage() {
  return {
    put: async () => ({ key: "00000000-0000-4000-8000-000000000000", checksum: "", byteSize: 0 }),
    get: async () => Buffer.alloc(0),
    remove: async () => undefined,
  };
}

test("retention loop runs all cleanup operations immediately", async () => {
  const calls: string[] = [];
  const controller = new AbortController();
  const prisma = {
    storageDeletionJob: { findMany: async () => [], updateMany: async () => ({ count: 0 }), update: async () => undefined, count: async () => 0 },
    audioAsset: {
      findMany: async () => { calls.push("audio.findMany"); return []; },
      deleteMany: async () => { calls.push("audio.deleteMany"); return { count: 2 }; },
    },
    scoreLayer: {
      deleteMany: async () => { calls.push("scoreLayer.deleteMany"); return { count: 3 }; },
    },
    $transaction: journalTransaction(calls),
  };

  await runRetentionLoop({
    prisma: prisma as never,
    storage: storage(),
    teacherJournalRetentionDays: 365,
    intervalMs: 60_000,
    signal: controller.signal,
    onCycleStart: () => calls.push("cycle.start"),
    onCycle: (result) => {
      assert.deepEqual(result, {
        purgedAudioAssets: 2,
        deletedStorageObjects: 0,
        retriedStorageDeletions: 0,
        failedStorageDeletions: 0,
        purgedStudentScoreLayers: 3,
        purgedTeacherJournalEntries: 1,
      });
      controller.abort();
    },
  });

  assert.deepEqual(calls, [
    "cycle.start", "audio.findMany", "audio.deleteMany",
    "scoreLayer.deleteMany", "journal.findMany", "journal.deleteMany", "journal.audit",
  ]);
});

test("audio cleanup failure does not prevent other retention operations", async () => {
  const errors: string[] = [];
  const calls: string[] = [];
  const controller = new AbortController();
  const prisma = {
    storageDeletionJob: { findMany: async () => [], updateMany: async () => ({ count: 0 }), update: async () => undefined, count: async () => 0 },
    audioAsset: {
      findMany: async () => { throw new Error("storage/database failure"); },
      deleteMany: async () => ({ count: 0 }),
    },
    scoreLayer: {
      deleteMany: async () => ({ count: 4 }),
    },
    $transaction: journalTransaction(calls, []),
  };

  await runRetentionLoop({
    prisma: prisma as never,
    storage: storage(),
    teacherJournalRetentionDays: 365,
    intervalMs: 60_000,
    signal: controller.signal,
    onError: (scope) => errors.push(scope),
    onCycle: (result) => {
      assert.deepEqual(result, {
        purgedAudioAssets: null,
        deletedStorageObjects: 0,
        retriedStorageDeletions: 0,
        failedStorageDeletions: 0,
        purgedStudentScoreLayers: 4,
        purgedTeacherJournalEntries: 0,
      });
      controller.abort();
    },
  });

  assert.deepEqual(errors, ["audio"]);
  assert.deepEqual(calls, ["journal.findMany"]);
});

test("retention loop rejects invalid polling intervals and journal retention periods", async () => {
  const controller = new AbortController();
  const prisma = {
    storageDeletionJob: { findMany: async () => [], updateMany: async () => ({ count: 0 }), update: async () => undefined, count: async () => 0 },
    audioAsset: { findMany: async () => [], deleteMany: async () => ({ count: 0 }) },
    scoreLayer: { deleteMany: async () => ({ count: 0 }) },
    $transaction: journalTransaction([]),
  };
  const common = {
    prisma: prisma as never,
    storage: storage(),
    teacherJournalRetentionDays: 365,
    signal: controller.signal,
  };
  await assert.rejects(runRetentionLoop({ ...common, intervalMs: 0 }), /RETENTION_INTERVAL_MS/);
  await assert.rejects(runRetentionLoop({ ...common, intervalMs: 60_000, teacherJournalRetentionDays: 0 }), /TEACHER_JOURNAL_RETENTION_DAYS/);
});

test("retention cycle health requires every cleanup operation to succeed", () => {
  assert.equal(isRetentionCycleSuccessful({
    purgedAudioAssets: 0,
    deletedStorageObjects: 0,
    retriedStorageDeletions: 0,
    failedStorageDeletions: 0,
    purgedStudentScoreLayers: 0,
    purgedTeacherJournalEntries: 0,
  }), true);
  assert.equal(isRetentionCycleSuccessful({
    purgedAudioAssets: 0,
    deletedStorageObjects: 0,
    retriedStorageDeletions: 1,
    failedStorageDeletions: 0,
    purgedStudentScoreLayers: 0,
    purgedTeacherJournalEntries: 0,
  }), false);
  assert.equal(isRetentionCycleSuccessful({
    purgedAudioAssets: 0,
    deletedStorageObjects: 0,
    retriedStorageDeletions: 0,
    failedStorageDeletions: 1,
    purgedStudentScoreLayers: 0,
    purgedTeacherJournalEntries: 0,
  }), false);
  assert.equal(isRetentionCycleSuccessful({
    purgedAudioAssets: 0,
    deletedStorageObjects: 0,
    retriedStorageDeletions: null,
    failedStorageDeletions: 0,
    purgedStudentScoreLayers: 0,
    purgedTeacherJournalEntries: 0,
  }), false);
  assert.equal(isRetentionCycleSuccessful({
    purgedAudioAssets: null,
    deletedStorageObjects: 0,
    retriedStorageDeletions: 0,
    failedStorageDeletions: 0,
    purgedStudentScoreLayers: 0,
    purgedTeacherJournalEntries: 0,
  }), false);
});


test("stale storage deletion worker cannot complete a job reopened by a late upload", async () => {
  const state: { status: string; lockedBy: string | null; attempts: number } = {
    status: "PENDING",
    lockedBy: null,
    attempts: 0,
  };
  const prisma = {
    storageDeletionJob: {
      findMany: async () => [{
        id: "job-1",
        storageKey: "audio-object-1",
        status: "PENDING" as const,
        leaseUntil: null,
        attempts: 0,
      }],
      updateMany: async (args: {
        where: { id: string; lockedBy?: string };
        data: Record<string, unknown>;
      }) => {
        if (args.data.status === "PROCESSING") {
          state.status = "PROCESSING";
          state.lockedBy = String(args.data.lockedBy);
          state.attempts += 1;
          return { count: 1 };
        }
        if (state.status !== "PROCESSING" || state.lockedBy !== args.where.lockedBy) {
          return { count: 0 };
        }
        state.status = String(args.data.status);
        state.lockedBy = args.data.lockedBy === null ? null : state.lockedBy;
        return { count: 1 };
      },
    },
  };
  const storageWithLateUpload = {
    ...storage(),
    remove: async () => {
      // Model account deletion/upload finalization reopening the outbox row
      // after this worker removed the old object but before it records completion.
      state.status = "PENDING";
      state.lockedBy = null;
    },
  };

  const result = await processStorageDeletionJobs(prisma as never, storageWithLateUpload, {
    workerId: "retention-test",
  });

  assert.deepEqual(result, { completed: 0, retried: 0 });
  assert.equal(state.status, "PENDING");
  assert.equal(state.lockedBy, null);
});
