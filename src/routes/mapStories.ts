import express from 'express';
import MapStory from '../models/mapStory';
import MapHeadshot from '../models/mapHeadshot';
import mongoose from 'mongoose';
import isOfficer from '../middlewares/isOfficer';
import { syncMapStories } from '../utils/mapSync';
export const mapStoriesRoute = express.Router();

// only the fields the website shows (_id is included by default).
// the Notion headshotUrl is left out because that link expires;
// headshotUrl in the response points to GET /stories/:id/headshot instead.
const PUBLIC_FIELDS =
  'name company jobTitle type gradYear city state story lat long linkedinUrl';

mapStoriesRoute.get('/stories', async (req, res) => {
  try {
    const stories = await MapStory.find({}, `${PUBLIC_FIELDS} notionPageId`)
      .sort({ createdAt: -1 })
      .lean();
    const headshots = await MapHeadshot.find({}, 'notionPageId').lean();
    const headshotIds = new Set(headshots.map((h) => h.notionPageId));
    const response = stories.map(({ notionPageId, ...story }) => ({
      ...story,
      headshotUrl: headshotIds.has(notionPageId)
        ? `/alumni-map/stories/${story._id}/headshot`
        : null
    }));
    res.json(response);
  } catch (error) {
    console.error('Error fetching map stories:', error);
    res.status(500).json({ error: 'Failed to fetch map stories' });
  }
});

mapStoriesRoute.get('/stories/:id/headshot', async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    res.status(400).json({ error: 'Invalid ID format' });
    return;
  }

  try {
    const story = await MapStory.findById(id, 'notionPageId');
    if (!story) {
      res.status(404).json({ error: 'Story not found' });
      return;
    }

    const headshot = await MapHeadshot.findOne(
      { notionPageId: story.notionPageId },
      'contentType data'
    );
    if (!headshot) {
      res.status(404).json({ error: 'Headshot not found' });
      return;
    }
    res.set('Content-Type', headshot.contentType);
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(headshot.data);
  } catch (error) {
    console.error('Error fetching headshot:', error);
    res.status(500).json({ error: 'Failed to fetch headshot' });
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
