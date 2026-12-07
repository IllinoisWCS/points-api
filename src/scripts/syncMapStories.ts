import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { syncMapStories } from '../utils/mapSync';

// run with: yarn sync:map
dotenv.config();

const { MONGODB_URI } = process.env;
if (!MONGODB_URI) {
  console.error('syncMapStories: MONGODB_URI must be set in .env');
  process.exit(1);
}

async function main() {
  // ensures mongo connects before continuing
  await mongoose.connect(MONGODB_URI);
  console.log('Connected to MongoDB');

  // ensures sync process finishes before main finishes
  try {
    const { synced, skipped, removed, geocoded, headshots } =
      await syncMapStories();
    console.log(
      `Sync complete: synced ${synced}, skipped ${skipped}, removed ${removed}, geocoded ${geocoded}, headshots ${headshots}`
    );
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB');
  }
}

// handle sync errors
main().catch((error) => {
  console.error('Sync failed:', error);
  // non-zero exit code so whatever runs this (e.g. a cron job) can tell it failed
  process.exitCode = 1;
});
