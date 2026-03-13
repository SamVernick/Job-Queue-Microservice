import * as dotenv from 'dotenv';

dotenv.config();

const LOG_URL = process.env.LOG_SERVICE_URL || 'http://localhost:5050';
const SOURCE = 'job-queue';

type LogLevel = 'DEBUG' | 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL';

async function sendLog(level: LogLevel, message: string): Promise<void> {
  try {
    await fetch(`${LOG_URL}/logs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: SOURCE, level, message }),
    });
  } catch {
    // Logging failures must not crash the job queue
    console.error(`[logger] Could not reach logging service: ${message}`);
  }
}

export async function checkHealth(): Promise<void> {
  try {
    const res = await fetch(`${LOG_URL}/health`);
    if (!res.ok) return;
    const data = await res.json() as { status: string; alert?: { message: string } };
    if (data.status === 'CRITICAL' && data.alert) {
      console.error(`[health] CRITICAL alert from logging service: ${data.alert.message}`);
    }
  } catch {
    // Health check failures are non-fatal
  }
}

export const log = {
  info:     (msg: string) => sendLog('INFO', msg),
  warning:  (msg: string) => sendLog('WARNING', msg),
  error:    (msg: string) => sendLog('ERROR', msg),
  critical: (msg: string) => sendLog('CRITICAL', msg),
};
