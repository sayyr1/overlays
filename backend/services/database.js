import mongoose from 'mongoose';

const serverless = Boolean(process.env.VERCEL);
// Each Vercel instance keeps its own pool, so the cluster total is instances × pool.
export const mongoOptions = {
  maxPoolSize: 5,
  minPoolSize: 0,
  maxIdleTimeMS: 30000,
  serverSelectionTimeoutMS: 5000,
  waitQueueTimeoutMS: 5000,
  appName: serverless ? 'transmisor-vercel' : 'transmisor-local',
  // Checking every index on each cold start opened a burst of connections.
  // On Vercel, indexes are created with `npm run ensure-indexes`.
  autoIndex: !serverless,
  autoCreate: !serverless,
};

const startedAt = Date.now();
// Counts official driver events; connection addresses never leave this module.
export const createPoolMetrics = () => {
  const open = new Set(), busy = new Set();
  const totals = { created: 0, closed: 0, checkOuts: 0, checkOutFailed: 0, peakOpen: 0, peakInUse: 0, peakWaiting: 0 };
  let waiting = 0;
  const key = event => `${event.address}#${event.connectionId}`;
  const opened = event => { open.add(key(event)); totals.peakOpen = Math.max(totals.peakOpen, open.size); };
  return {
    watch(client) {
      client.on('connectionCreated', event => { totals.created += 1; opened(event); });
      client.on('connectionClosed', event => { totals.closed += 1; open.delete(key(event)); busy.delete(key(event)); });
      client.on('connectionCheckOutStarted', () => { waiting += 1; totals.peakWaiting = Math.max(totals.peakWaiting, waiting); });
      client.on('connectionCheckedOut', event => { waiting = Math.max(0, waiting - 1); totals.checkOuts += 1; opened(event); busy.add(key(event)); totals.peakInUse = Math.max(totals.peakInUse, busy.size); });
      client.on('connectionCheckOutFailed', event => { waiting = Math.max(0, waiting - 1); totals.checkOutFailed += 1; console.warn('MongoDB no entregó una conexión:', event.reason); });
      client.on('connectionCheckedIn', event => busy.delete(key(event)));
    },
    view: () => ({ open: open.size, inUse: busy.size, idle: open.size - busy.size, waiting, ...totals }),
  };
};
const metrics = createPoolMetrics();

export const connectDatabase = async uri => {
  await mongoose.connect(uri, mongoOptions);
  metrics.watch(mongoose.connection.getClient());
};

export const databaseDiagnostics = async () => {
  // Cluster totals need a permission the database user may not have.
  const cluster = await mongoose.connection.db?.admin().command({ serverStatus: 1 })
    .then(({ connections }) => ({ current: Number(connections.current), available: Number(connections.available) }))
    .catch(() => null) ?? null;
  const { maxPoolSize, minPoolSize, maxIdleTimeMS, serverSelectionTimeoutMS, waitQueueTimeoutMS } = mongoOptions;
  return {
    runtime: serverless ? 'vercel' : 'node', readyState: mongoose.connection.readyState,
    instanceUptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    options: { maxPoolSize, minPoolSize, maxIdleTimeMS, serverSelectionTimeoutMS, waitQueueTimeoutMS },
    pool: metrics.view(), cluster,
  };
};
