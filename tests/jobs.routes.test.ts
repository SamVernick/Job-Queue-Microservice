import request from 'supertest';

jest.mock('../src/config/database', () => ({
  getAllJobs: jest.fn(),
  getJob: jest.fn(),
  createJob: jest.fn(),
  updateJob: jest.fn(),
}));

jest.mock('../src/queue/jobQueue', () => ({
  scheduleJob: jest.fn(),
  cancelJob: jest.fn(),
}));

jest.mock('uuid', () => ({
  v4: () => 'job-test-id',
}));

import * as db from '../src/config/database';
import { cancelJob, scheduleJob } from '../src/queue/jobQueue';
import { createApp } from '../src/app';

const app = createApp();
const mockedDb = db as jest.Mocked<typeof db>;
const mockedScheduleJob = scheduleJob as jest.MockedFunction<typeof scheduleJob>;
const mockedCancelJob = cancelJob as jest.MockedFunction<typeof cancelJob>;

const baseJob = {
  id: 'job-1',
  action: 'https://example.com/webhook',
  scheduleType: 'once' as const,
  nextRunTime: new Date('2030-01-01T00:00:00.000Z'),
  status: 'pending' as const,
  createdAt: new Date('2029-12-31T00:00:00.000Z'),
  updatedAt: new Date('2029-12-31T00:00:00.000Z'),
};

describe('Job routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns health status', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('healthy');
    expect(response.body.timestamp).toBeDefined();
  });

  it('creates a one-time job', async () => {
    mockedDb.createJob.mockResolvedValue({ ...baseJob, id: 'job-test-id' });
    mockedScheduleJob.mockResolvedValue({} as never);

    const response = await request(app)
      .post('/api/jobs')
      .send({
        action: 'https://example.com/webhook',
        scheduleType: 'once',
        scheduleTime: '2030-02-01T10:00:00.000Z',
      });

    expect(response.status).toBe(201);
    expect(response.body.id).toBe('job-test-id');
    expect(response.body.action).toBe('https://example.com/webhook');
    expect(mockedDb.createJob).toHaveBeenCalledTimes(1);
    expect(mockedScheduleJob).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid action URLs', async () => {
    const response = await request(app)
      .post('/api/jobs')
      .send({
        action: 'not-a-url',
        scheduleType: 'once',
        scheduleTime: '2030-02-01T10:00:00.000Z',
      });

    expect(response.status).toBe(400);
    expect(response.body.error).toContain('valid HTTP/HTTPS URL');
  });

  it('lists jobs', async () => {
    mockedDb.getAllJobs.mockResolvedValue([baseJob]);

    const response = await request(app).get('/api/jobs');

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].id).toBe('job-1');
    expect(response.body[0].nextRunTime).toBe('2030-01-01T00:00:00.000Z');
  });

  it('updates interval on recurring jobs', async () => {
    const recurring = {
      ...baseJob,
      scheduleType: 'recurring' as const,
      interval: 60000,
    };

    mockedDb.getJob.mockResolvedValue(recurring);
    mockedDb.updateJob.mockResolvedValue({ ...recurring, interval: 120000 });

    const response = await request(app)
      .put('/api/jobs/job-1')
      .send({ interval: 120000 });

    expect(response.status).toBe(200);
    expect(response.body.interval).toBe(120000);
    expect(mockedDb.updateJob).toHaveBeenCalledWith('job-1', { interval: 120000 });
  });

  it('cancels a job', async () => {
    mockedDb.getJob.mockResolvedValue(baseJob);
    mockedDb.updateJob.mockResolvedValue({ ...baseJob, status: 'cancelled' });
    mockedCancelJob.mockResolvedValue(undefined);

    const response = await request(app).delete('/api/jobs/job-1');

    expect(response.status).toBe(200);
    expect(response.body.message).toBe('Job cancelled successfully');
    expect(mockedCancelJob).toHaveBeenCalledWith('job-1');
    expect(mockedDb.updateJob).toHaveBeenCalledWith('job-1', { status: 'cancelled' });
  });
});
