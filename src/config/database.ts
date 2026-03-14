import { Pool } from 'pg';
import * as dotenv from 'dotenv';
import { Job } from '../types';

dotenv.config();

function getEnvString(name: string, fallback = ''): string {
  const value = process.env[name];
  return typeof value === 'string' ? value : fallback;
}

function getEnvPort(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;

  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

const pool = new Pool({
  user: getEnvString('DATABASE_USER'),
  password: getEnvString('DATABASE_PASSWORD'),
  host: getEnvString('DATABASE_HOST', 'localhost'),
  port: getEnvPort('DATABASE_PORT', 5432),
  database: getEnvString('DATABASE_NAME'),
});

interface JobRow {
  id: string;
  action: string;
  schedule_type: Job['scheduleType'];
  next_run_time: Date | string;
  interval: number | null;
  status: Job['status'];
  last_run_time: Date | string | null;
  last_error: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface NewJobInput {
  id: string;
  action: string;
  scheduleType: Job['scheduleType'];
  nextRunTime: Date;
  interval?: number;
  status: Job['status'];
  createdAt: Date;
  updatedAt: Date;
}

type JobUpdates = Partial<
  Pick<Job, 'nextRunTime' | 'interval' | 'status' | 'lastRunTime' | 'lastError'>
>;

function mapRowToJob(row: JobRow): Job {
  return {
    id: row.id,
    action: row.action,
    scheduleType: row.schedule_type,
    nextRunTime: new Date(row.next_run_time),
    interval: row.interval ?? undefined,
    status: row.status,
    lastRunTime: row.last_run_time ? new Date(row.last_run_time) : undefined,
    lastError: row.last_error ?? undefined,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export async function initializeDatabase() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS jobs (
        id VARCHAR(36) PRIMARY KEY,
        action TEXT NOT NULL,
        schedule_type VARCHAR(20) NOT NULL CHECK (schedule_type IN ('once', 'recurring')),
        next_run_time TIMESTAMP NOT NULL,
        interval INTEGER,
        status VARCHAR(20) NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'cancelled', 'failed')),
        last_run_time TIMESTAMP,
        last_error TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      
      CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
      CREATE INDEX IF NOT EXISTS idx_jobs_next_run_time ON jobs(next_run_time);
    `);
    console.log('Database initialized successfully');
  } finally {
    client.release();
  }
}

export async function getJob(id: string): Promise<Job | undefined> {
  const result = await pool.query('SELECT * FROM jobs WHERE id = $1', [id]);
  return result.rows[0] ? mapRowToJob(result.rows[0] as JobRow) : undefined;
}

export async function getAllJobs(): Promise<Job[]> {
  const result = await pool.query('SELECT * FROM jobs ORDER BY created_at DESC');
  return result.rows.map((row: JobRow) => mapRowToJob(row));
}

export async function createJob(job: NewJobInput): Promise<Job> {
  const result = await pool.query(
    `INSERT INTO jobs (id, action, schedule_type, next_run_time, interval, status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [
      job.id,
      job.action,
      job.scheduleType,
      job.nextRunTime,
      job.interval,
      job.status,
      job.createdAt,
      job.updatedAt,
    ]
  );
  return mapRowToJob(result.rows[0] as JobRow);
}

export async function updateJob(id: string, updates: JobUpdates): Promise<Job | undefined> {
  if (Object.keys(updates).length === 0) {
    return getJob(id);
  }

  const setClauses: string[] = [];
  const values: Array<string | number | Date> = [];
  let paramIndex = 1;

  for (const [key, value] of Object.entries(updates)) {
    const dbKey = key.replace(/([A-Z])/g, '_$1').toLowerCase();
    setClauses.push(`${dbKey} = $${paramIndex}`);
    values.push(value);
    paramIndex++;
  }

  values.push(id);
  setClauses.push(`updated_at = NOW()`);

  const query = `UPDATE jobs SET ${setClauses.join(', ')} WHERE id = $${paramIndex} RETURNING *`;
  const result = await pool.query(query, values);
  return result.rows[0] ? mapRowToJob(result.rows[0] as JobRow) : undefined;
}

export async function deleteJob(id: string) {
  await pool.query('DELETE FROM jobs WHERE id = $1', [id]);
}

export async function getJobsToRun(): Promise<Job[]> {
  const result = await pool.query(
    `SELECT * FROM jobs 
     WHERE status IN ('pending', 'running') 
     AND next_run_time <= NOW()
     ORDER BY next_run_time ASC`
  );
  return result.rows.map((row: JobRow) => mapRowToJob(row));
}

export default pool;
