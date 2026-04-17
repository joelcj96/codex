import { createClient } from 'redis';

const r = createClient({ url: process.env['REDIS_URL'] ?? 'redis://localhost:6379' });
await r.connect();
const keys = await r.keys('search:cache:*');
if (keys.length) {
  await r.del(keys);
  console.log(`Deleted ${keys.length} search cache keys`);
} else {
  console.log('No search cache keys found');
}
await r.quit();
