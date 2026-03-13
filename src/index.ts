import * as dotenv from 'dotenv';
import { initializeDatabase } from './config/database';
import { createApp } from './app';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const app = createApp();

// Start server
async function start() {
  try {
    // Initialize database
    await initializeDatabase();

    app.listen(PORT, () => {
      console.log(`Job Queue Microservice running on http://localhost:${PORT}`);
      console.log(`API available at http://localhost:${PORT}/api/jobs`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  void start();
}

export { app, start };
export default app;
