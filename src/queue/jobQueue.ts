import Queue, { Job as BullJob } from 'bull';
import * as dotenv from 'dotenv';
import * as db from '../config/database';
import { log, checkHealth } from '../logger';

dotenv.config();

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

// Create the job queue
export const jobQueue = new Queue('jobs', redisUrl);

// Set up job processing
jobQueue.process(async (job: BullJob) => {
  console.log(`Processing job: ${job.data.id}`);

  try {
    // Update job status to running
    await db.updateJob(job.data.id, { status: 'running', lastRunTime: new Date() });

    // Execute the job by calling the action URL
    const response = await fetch(job.data.action, { method: 'POST' });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    // If it's a recurring job, schedule the next execution
    if (job.data.scheduleType === 'recurring' && job.data.interval) {
      const nextRunTime = new Date(Date.now() + job.data.interval);
      await db.updateJob(job.data.id, { nextRunTime, status: 'pending' });

      // Schedule next job
      await jobQueue.add(
        { ...job.data, nextRunTime },
        { delay: job.data.interval }
      );
    } else {
      // Mark as completed for one-time jobs
      await db.updateJob(job.data.id, { status: 'completed' });
    }

    void log.info(`Job ${job.data.id} completed (action: ${job.data.action})`);
    void checkHealth();
    return { success: true };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error(`Job ${job.data.id} failed:`, errorMessage);

    // Update job with error
    await db.updateJob(job.data.id, { status: 'failed', lastError: errorMessage });

    const isFetchFailure = errorMessage.startsWith('HTTP ');
    void (isFetchFailure
      ? log.error(`Job ${job.data.id} fetch failed — ${errorMessage} (action: ${job.data.action})`)
      : log.critical(`Job ${job.data.id} did not complete — ${errorMessage}`));
    void checkHealth();

    throw error;
  }
});

jobQueue.on('completed', (job) => {
  console.log(`Job ${job.data.id} completed successfully`);
});

jobQueue.on('failed', (job, err) => {
  console.log(`Job ${job.data.id} failed: ${err.message}`);
});

export async function scheduleJob(jobData: any) {
  const delay = Math.max(0, new Date(jobData.nextRunTime).getTime() - Date.now());

  // Add to Bull queue
  const bullJob = await jobQueue.add(jobData, {
    delay,
    jobId: jobData.id,
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 2000,
    },
  });

  console.log(`Job ${jobData.id} scheduled (delay: ${delay}ms)`);
  return bullJob;
}

export async function cancelJob(jobId: string) {
  const bullJob = await jobQueue.getJob(jobId);
  if (bullJob) {
    await bullJob.remove();
  }
}

export default jobQueue;
