const http = require('http');
const config = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { initSocket } = require('./sockets/socketHandler');
const { seedDatabase } = require('./seed/seedData');
const app = require('./app');

const server = http.createServer(app);
initSocket(server);

async function start() {
  try {
    await connectDB();

    if (config.autoSeedDemo) {
      const seedRes = await seedDatabase({ force: false });
      if (!seedRes.skipped) {
        console.log('[seed] Populated initial demo lots, slots, and users:', seedRes.counts);
      }
    }

    server.listen(config.port, () => {
      console.log(`[server] ParkEasy API + Socket.IO listening on http://localhost:${config.port}`);
    });
  } catch (err) {
    console.error('[server] Startup failed:', err);
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(`[server] Received ${signal}, shutting down...`);
  server.close(async () => {
    await disconnectDB();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start();
