import { loadEnv } from './config/env.js';
import { createApp } from './app.js';

const env = loadEnv();
const app = createApp();

app.listen(env.PORT, () => {
  console.log(`Real Estate Acquisition OS v4 listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});
