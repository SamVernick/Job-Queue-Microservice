import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import * as db from '../config/database';
import { scheduleJob, cancelJob } from '../queue/jobQueue';
import { CreateJobRequest, ScheduleType, jobToResponse } from '../types';

const router = express.Router();
const VALID_SCHEDULE_TYPES = new Set<ScheduleType>(['once', 'recurring']);

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

// GET /api/jobs - List all jobs
router.get('/jobs', async (req, res) => {
  try {
    const jobs = await db.getAllJobs();
    res.json(jobs.map(jobToResponse));
  } catch (error) {
    console.error('Error fetching jobs:', error);
    res.status(500).json({ error: 'Failed to fetch jobs' });
  }
});

// GET /api/jobs/:id - Get specific job
router.get('/jobs/:id', async (req, res) => {
  try {
    const job = await db.getJob(req.params.id);
    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }
    res.json(jobToResponse(job));
  } catch (error) {
    console.error('Error fetching job:', error);
    res.status(500).json({ error: 'Failed to fetch job' });
  }
});

// POST /api/jobs - Create a new job
router.post('/jobs', async (req, res) => {
  try {
    const { action, scheduleType, scheduleTime, interval } = req.body as CreateJobRequest;

    // Validation
    if (typeof action !== 'string' || typeof scheduleType !== 'string') {
      return res.status(400).json({ error: 'Missing required fields: action, scheduleType' });
    }

    if (!VALID_SCHEDULE_TYPES.has(scheduleType as ScheduleType)) {
      return res.status(400).json({ error: 'scheduleType must be one of: once, recurring' });
    }

    if (!isValidHttpUrl(action)) {
      return res.status(400).json({ error: 'action must be a valid HTTP/HTTPS URL' });
    }

    let nextRunTime: Date;
    let normalizedInterval: number | undefined;

    if (scheduleType === 'once' && !scheduleTime) {
      return res.status(400).json({ error: 'scheduleTime required for one-time jobs' });
    }

    if (scheduleType === 'once') {
      const parsedTime = new Date(scheduleTime as string | Date);
      if (Number.isNaN(parsedTime.getTime())) {
        return res.status(400).json({ error: 'scheduleTime must be a valid ISO date/time' });
      }

      if (parsedTime.getTime() < Date.now()) {
        return res.status(400).json({ error: 'scheduleTime must be in the future' });
      }

      nextRunTime = parsedTime;
    } else {
      if (typeof interval !== 'number' || !Number.isInteger(interval) || interval <= 0) {
        return res.status(400).json({ error: 'interval required for recurring jobs and must be a positive integer (ms)' });
      }

      normalizedInterval = interval;
      nextRunTime = new Date(Date.now() + normalizedInterval);
    }

    // Create job object
    const jobId = uuidv4();
    const now = new Date();

    const newJob: db.NewJobInput = {
      id: jobId,
      action,
      scheduleType: scheduleType as ScheduleType,
      nextRunTime,
      interval: normalizedInterval,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };

    // Save to database
    const savedJob = await db.createJob(newJob);

    // Schedule in Bull queue
    await scheduleJob(newJob);

    res.status(201).json(jobToResponse(savedJob));
  } catch (error) {
    console.error('Error creating job:', error);
    res.status(500).json({ error: 'Failed to create job' });
  }
});

// PUT /api/jobs/:id - Update job (modify interval)
router.put('/jobs/:id', async (req, res) => {
  try {
    const { interval } = req.body;

    if (typeof interval !== 'number' || !Number.isInteger(interval) || interval <= 0) {
      return res.status(400).json({ error: 'interval required for updating recurring jobs and must be a positive integer (ms)' });
    }

    const job = await db.getJob(req.params.id);
    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    if (job.scheduleType !== 'recurring') {
      return res.status(400).json({ error: 'Can only update interval on recurring jobs' });
    }

    // Update the job interval
    const updatedJob = await db.updateJob(req.params.id, { interval });
    if (!updatedJob) {
      return res.status(404).json({ error: 'Job not found' });
    }

    res.json(jobToResponse(updatedJob));
  } catch (error) {
    console.error('Error updating job:', error);
    res.status(500).json({ error: 'Failed to update job' });
  }
});

// DELETE /api/jobs/:id - Cancel/delete job
router.delete('/jobs/:id', async (req, res) => {
  try {
    const job = await db.getJob(req.params.id);
    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    // Cancel in Bull queue
    await cancelJob(req.params.id);

    // Update status in database
    const cancelledJob = await db.updateJob(req.params.id, { status: 'cancelled' });
    if (!cancelledJob) {
      return res.status(404).json({ error: 'Job not found' });
    }

    res.json({ message: 'Job cancelled successfully' });
  } catch (error) {
    console.error('Error cancelling job:', error);
    res.status(500).json({ error: 'Failed to cancel job' });
  }
});

export default router;
