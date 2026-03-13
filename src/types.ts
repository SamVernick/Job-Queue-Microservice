export type ScheduleType = 'once' | 'recurring';
export type JobStatus = 'pending' | 'running' | 'completed' | 'cancelled' | 'failed';

export interface Job {
  id: string;
  action: string;  // URL or command to execute
  scheduleType: ScheduleType;
  nextRunTime: Date;
  interval?: number;  // milliseconds between executions
  status: JobStatus;
  lastRunTime?: Date;
  lastError?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateJobRequest {
  action: string;
  scheduleType: ScheduleType;
  scheduleTime?: string | Date;  // for 'once'
  interval?: number;    // for 'recurring'
}

export interface JobResponse {
  id: string;
  action: string;
  scheduleType: string;
  nextRunTime: string;
  interval?: number;
  status: string;
  lastRunTime?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export function jobToResponse(job: Job): JobResponse {
  return {
    id: job.id,
    action: job.action,
    scheduleType: job.scheduleType,
    nextRunTime: job.nextRunTime.toISOString(),
    interval: job.interval,
    status: job.status,
    lastRunTime: job.lastRunTime?.toISOString(),
    lastError: job.lastError,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
  };
}
