# Job Queue Microservice

A scalable job queue and scheduler microservice built with **Express**, **Bull**, and **PostgreSQL**. Performs one-time jobs and multiple recurring jobs with modifiable timing intervals.


## Architecture

```
React Frontend
     ↓
   REST API (Express)
     ↓
Bull Queue (Redis)  ←→  Database (PostgreSQL)
     ↓
Job Executor (Webhook)
```

## Setup

### Prerequisites
- Node.js 16+
- PostgreSQL 12+
- Redis 4+

### Installation

1. **Clone the repository**
```bash
git clone https://github.com/SamVernick/Job-Queue-Microservice.git
```

2. **Install dependencies**
```bash
npm install
```

3. **Configure environment variables**
```bash
touch .env
# Edit .env with your database and Redis connection details
```

4. **Start PostgreSQL and Redis**
```bash
# PostgreSQL (macOS with Homebrew)
brew services start postgresql

# Redis (macOS with Homebrew)
brew services start redis
```

Or use one command that bootstraps local PostgreSQL/Redis for this project and then starts the API:

```bash
npm run dev:up
```

5. **Run the server**
```bash
npm run dev
```

The server will start on `http://localhost:3000`

## Frontend Integration Contract

Your frontend can talk to this service through:

- `GET /api/jobs` to list reminders/jobs
- `GET /api/jobs/:id` to fetch one reminder/job
- `POST /api/jobs` to create a reminder/job
- `PUT /api/jobs/:id` to update recurring interval (milliseconds)
- `DELETE /api/jobs/:id` to cancel a reminder/job
- `GET /api/health` (or `GET /health`) for service health

Set your frontend env in `frontend/.env`:

```bash
VITE_API_BASE_URL=http://localhost:3000/api
```

The microservice now enforces configurable CORS origins. Set in backend `.env`:

```bash
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

`action` in `POST /api/jobs` must be a valid `http`/`https` URL.

Example create request:

```json
{
   "action": "https://example.com/webhook",
   "scheduleType": "once",
   "scheduleTime": "2030-02-01T10:00:00.000Z"
}
```

For recurring jobs:

```json
{
   "action": "https://example.com/webhook",
   "scheduleType": "recurring",
   "interval": 60000
}
```

## Testing

Run microservice functional tests:

```bash
npm test
```

These tests validate route behavior (create/list/update/cancel and health) using mocked queue/database dependencies, so they run without live PostgreSQL/Redis.

## Verify Functionality Locally

1. Start infrastructure (PostgreSQL + Redis)
2. Start API server:

```bash
npm run dev
```

For fresh local deployments, prefer:

```bash
npm run dev:up
```

3. Verify health:

```bash
curl http://localhost:3000/health
curl http://localhost:3000/api/health
```

4. Create a job:

```bash
curl -X POST http://localhost:3000/api/jobs \
   -H "Content-Type: application/json" \
   -d '{
      "action": "https://example.com/webhook",
      "scheduleType": "recurring",
      "interval": 60000
   }'
```

5. List jobs:

```bash
curl http://localhost:3000/api/jobs
```

6. Build check:

```bash
npm run build
```


## How It Works

### Job Lifecycle

1. **Creation**: Client sends `POST /api/jobs` request
2. **Storage**: Job saved to PostgreSQL with initial status `pending`
3. **Queueing**: Bull adds job to Redis queue with calculated delay
4. **Execution**: When time arrives, Bull processes the job:
   - Job status changes to `running`
   - HTTP POST request sent to the `action` URL
5. **Completion**:
   - For one-time jobs: Status changes to `completed`
   - For recurring jobs: Next execution scheduled, status returns to `pending`
6. **Cancellation**: If user deletes job, Bull removes it from queue and status changes to `cancelled`


## License

MIT
