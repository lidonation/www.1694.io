/** Run with the OLD BullMQ 5 installation, with all consumers stopped. Dry-run by default. */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export async function migrateSchedulers(
  Queue,
  connection,
  definitions,
  { apply = false, workersStopped = false } = {},
) {
  if (
    typeof Queue.prototype.getRepeatableJobs !== "function" ||
    typeof Queue.prototype.upsertJobScheduler !== "function" ||
    typeof Queue.prototype.getJobScheduler !== "function" ||
    typeof Queue.prototype.removeRepeatableByKey !== "function"
  ) {
    throw new Error(
      "Run this helper against the old BullMQ 5 installation BEFORE upgrading to 6.",
    );
  }
  if (apply && !workersStopped)
    throw new Error(
      "Stop workers first; set SCHEDULER_MIGRATION_ACK=workers-stopped.",
    );
  const plans = [];
  try {
    // Complete every preflight before changing any scheduler.
    for (const definition of definitions) {
      const queue = new Queue(definition.queue, {
        connection: {
          ...connection,
          connectTimeout: 5000,
          maxRetriesPerRequest: 1,
          retryStrategy: () => null,
        },
      });
      const plan = { queue, definition, legacy: [] };
      plans.push(plan);
      if (apply && (await queue.getWorkers()).length)
        throw new Error(`Workers are still connected to ${definition.queue}.`);
      const existing = await queue.getJobScheduler(definition.id);
      if (
        existing &&
        (existing.name !== definition.name ||
          existing.pattern !== definition.pattern)
      )
        throw new Error(
          `Unexpected stable scheduler in ${definition.queue}; inspect manually.`,
        );
      const concat = `${definition.name}:${definition.id}:::${definition.pattern}`;
      const allowed = new Set([
        concat,
        createHash("md5").update(concat).digest("hex"),
      ]);
      plan.legacy = (await queue.getRepeatableJobs()).filter(
        (job) => job.name === definition.name && job.key !== definition.id,
      );
      if (
        plan.legacy.some(
          (job) =>
            !allowed.has(job.key) ||
            job.pattern !== definition.pattern ||
            job.tz ||
            job.endDate,
        )
      ) {
        throw new Error(
          `Unexpected repeat definition in ${definition.queue}; inspect it manually, no changes made.`,
        );
      }
    }
    const results = [];
    for (const { queue, definition: job, legacy } of plans) {
      if (apply) {
        await queue.upsertJobScheduler(
          job.id,
          { pattern: job.pattern },
          { name: job.name, data: job.data, opts: job.opts },
        );
        const scheduler = await queue.getJobScheduler(job.id);
        if (scheduler?.pattern !== job.pattern || scheduler?.name !== job.name)
          throw new Error(
            `Scheduler verification failed for ${job.id}; legacy keys retained.`,
          );
        for (const old of legacy) await queue.removeRepeatableByKey(old.key);
        const remaining = await queue.getRepeatableJobs();
        if (
          legacy.some((old) =>
            remaining.some((current) => current.key === old.key),
          )
        )
          throw new Error(`Legacy removal verification failed for ${job.id}.`);
      }
      results.push({
        queue: job.queue,
        id: job.id,
        legacy: legacy.length,
        applied: apply,
      });
    }
    return results;
  } finally {
    await Promise.all(plans.map(({ queue }) => queue.close()));
  }
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  try {
    const args = process.argv.slice(2);
    if (args.some((arg) => arg !== "--apply"))
      throw new Error("Usage: node migrate-repeat-schedulers.mjs [--apply]");
    if (
      !process.env.REDIS_HOST ||
      !/^[0-9]+$/.test(process.env.REDIS_PORT || "")
    )
      throw new Error("Explicit REDIS_HOST and REDIS_PORT are required.");
    const port = Number(process.env.REDIS_PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw new Error("Invalid explicit REDIS_PORT.");
    const load = createRequire(
      resolve(process.env.BULLMQ_PACKAGE_DIR || process.cwd(), "package.json"),
    );
    const loaded = await import(pathToFileURL(load.resolve("bullmq")).href);
    const definitions = JSON.parse(
      await readFile(
        process.env.SCHEDULER_DEFINITIONS ||
          new URL(
            "../queue-backend/src/scheduler/recurring-jobs.json",
            import.meta.url,
          ),
        "utf8",
      ),
    );
    const queues = [
      "stake-sync",
      "governance-sync",
      "proposals-sync",
      "drep-votes-sync",
      "timeline-watcher",
    ];
    if (
      !Array.isArray(definitions) ||
      definitions.length !== queues.length ||
      new Set(definitions.map((job) => job.queue)).size !== queues.length ||
      definitions.some(
        (job) =>
          !queues.includes(job.queue) ||
          job.id !== `${job.queue}-recurring` ||
          job.name !== `${job.queue}-job` ||
          typeof job.pattern !== "string" ||
          !job.pattern,
      )
    )
      throw new Error(
        "Expected the five canonical project scheduler definitions.",
      );
    const result = await migrateSchedulers(
      loaded.Queue || loaded.default.Queue,
      {
        host: process.env.REDIS_HOST,
        port: Number(process.env.REDIS_PORT),
        password: process.env.REDIS_PASSWORD || undefined,
      },
      definitions,
      {
        apply: args.includes("--apply"),
        workersStopped:
          process.env.SCHEDULER_MIGRATION_ACK === "workers-stopped",
      },
    );
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
