import type { Job, JobState, Request } from "../../shared/contracts";

const FINISHED: readonly JobState[] = ["done", "failed", "cancelled"];

export function isFinished(job: Job): boolean {
  return FINISHED.includes(job.state);
}

/** The fraction done of the job's current step, or null when it is not known. */
export function jobFraction(job: Job): number | null {
  if (job.state === "downloading" && job.total)
    return Math.min(1, job.downloaded / job.total);
  if (job.state === "extracting" && job.extractTotal) {
    return Math.min(1, job.extracted / job.extractTotal);
  }
  if (job.state === "done") return 1;
  return null;
}

/** Whether a job for this file into this folder is already waiting or running. */
export function isQueued(
  jobs: Job[],
  filename: string,
  folder: string,
): boolean {
  return jobs.some(
    (job) =>
      job.filename === filename && job.folder === folder && !isFinished(job),
  );
}

export function repeat(job: Job): Request {
  const {
    key,
    source,
    channel,
    filename,
    folder,
    downloadTool,
    autoExtract,
    deleteArchive,
  } = job;
  return {
    key,
    source,
    channel,
    filename,
    folder,
    downloadTool,
    autoExtract,
    deleteArchive: autoExtract && deleteArchive,
  };
}
