import express from 'express';
import MapStory from '../models/mapStory';
import isOfficer from '../middlewares/isOfficer';
import { syncMapStories } from '../utils/mapSync';
export const mapStoriesRoute = express.Router();

// only the fields the website shows (_id is included by default).
// headshotUrl is left out because the Notion link expires; headshots get
// their own route later.
const PUBLIC_FIELDS =
  'name company jobTitle type gradYear city state story lat long linkedinUrl';

mapStoriesRoute.get('/stories', async (req, res) => {
  try {
    const stories = await MapStory.find({}, PUBLIC_FIELDS).sort({
      createdAt: -1
    });
    res.json(stories);
  } catch (error) {
    console.error('Error fetching map stories:', error);
    res.status(500).json({ error: 'Failed to fetch map stories' });
  }
});

// only one sync at a time, since Nominatim allows 1 request per second
let syncRunning = false;

mapStoriesRoute.post('/sync', isOfficer, async (req, res) => {
  if (syncRunning) {
    res.status(409).json({ error: 'A sync is already running' });
    return;
  }

  syncRunning = true;
  try {
    const counts = await syncMapStories();
    res.json(counts);
  } catch (error) {
    console.error('Error syncing map stories:', error);
    res.status(500).json({ error: 'Failed to sync map stories' });
  } finally {
    syncRunning = false;
  }
});
