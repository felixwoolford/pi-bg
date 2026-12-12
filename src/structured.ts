/**
 * The machine-readable half of a result.
 *
 * pi 0.99's bash declares an `outputSchema` and returns `structuredContent`:
 * the model still sees the text, but programmatic callers — codemode scripts,
 * tools calling `ctx.executeTool("bash", …)` — receive the structured value
 * (up to 1 MiB of output, not the model-facing tail). This package replaces
 * that tool, so it has to speak the same shape or every script that reads
 * `result.exit_code` breaks the moment it is installed. The fields pi's bash
 * has are kept with the same names and meanings. `status` distinguishes
 * running jobs from finished jobs with no recorded exit; `job_id` identifies a
 * background job and `kill_reason` explains stops initiated by this extension.
 */
import { Type, type Static } from "typebox";
import type { Execution } from "./types.ts";
import type { FullOutput } from "./tail.ts";

export const STRUCTURED_OUTPUT_MAX_BYTES = 1024 * 1024;

export const bashOutputSchema = Type.Object({
  output: Type.String({
    description: "Combined stdout and stderr, up to 1 MiB. Longer output keeps its first and last 512 KiB around an omission marker.",
  }),
  truncated: Type.Boolean({ description: "Whether `output` omits part of the command output" }),
  full_output_path: Type.Optional(Type.String({ description: "The log file with the complete output, when truncated" })),
  exit_code: Type.Optional(Type.Number({ description: "Absent while running or when no exit status is available" })),
  wall_time_seconds: Type.Number(),
  status: Type.Union([
    Type.Literal("running"),
    Type.Literal("done"),
    Type.Literal("failed"),
    Type.Literal("killed"),
    Type.Literal("orphaned"),
    Type.Literal("unknown", { description: "The process is gone but its exit status was not recorded" }),
  ]),
  kill_reason: Type.Optional(Type.Union([
    Type.Literal("timeout"),
    Type.Literal("aborted"),
    Type.Literal("agent"),
    Type.Literal("user"),
    Type.Literal("shutdown"),
  ], { description: "Why shell-background stopped the command; absent for outside signals" })),
  job_id: Type.Optional(Type.String({ description: "Present only after backgrounding; pass to shell_status to collect or check the job" })),
});

export type BashStructured = Static<typeof bashOutputSchema>;

/** Build the structured value for a job from its full log; `now` only matters while it runs. */
export function buildStructured(job: Execution, full: FullOutput, now: number = Date.now()): BashStructured {
  const end = job.endedAt ?? now;
  return {
    output: full.content,
    truncated: full.truncated,
    ...(full.truncated ? { full_output_path: job.logPath } : {}),
    ...(job.status !== "running" && typeof job.exitCode === "number" ? { exit_code: job.exitCode } : {}),
    wall_time_seconds: Math.round(Math.max(0, end - job.startedAt) / 100) / 10,
    status: job.status,
    ...(job.status === "killed" && job.killReason ? { kill_reason: job.killReason } : {}),
    ...(job.id ? { job_id: job.id } : {}),
  };
}
