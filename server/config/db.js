const mongoose = require('mongoose');
const config = require('./env');

let memoryServer = null;

/**
 * Connects Mongoose to MongoDB.
 * In development, if MONGO_URI='memory' or the local MongoDB daemon is unreachable
 * while USE_MEMORY_FALLBACK=true, spins up mongodb-memory-server for local execution.
 */
async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    return { mode: memoryServer ? 'memory' : 'external' };
  }

  if (config.mongoUri === 'memory') {
    return startMemoryDB();
  }

  try {
    await mongoose.connect(config.mongoUri, {
      serverSelectionTimeoutMS: 3000,
    });
    console.log(`[db] Connected to MongoDB: ${mongoose.connection.host}`);
    return { mode: 'external' };
  } catch (err) {
    if (config.nodeEnv !== 'production' && config.useMemoryFallback) {
      console.warn(
        `[db] Could not reach ${config.mongoUri} (${err.message}). Starting local in-memory MongoDB for development...`
      );
      return startMemoryDB();
    }
    throw err;
  }
}

async function startMemoryDB() {
  const { MongoMemoryServer } = require('mongodb-memory-server');
  if (!memoryServer) {
    memoryServer = await MongoMemoryServer.create();
  }
  const uri = memoryServer.getUri();
  await mongoose.connect(uri);
  console.log(`[db] Connected to in-memory MongoDB (${uri})`);
  return { mode: 'memory' };
}

async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

module.exports = { connectDB, disconnectDB };
