import MapHeadshot from '../models/mapHeadshot';

async function saveHeadshot(
  notionPageId: string,
  url: string | null | undefined,
  notionEditedAt: Date
): Promise<boolean> {
  // returns false if url is invalid
  if (!url) {
    return false;
  }

  // download headshot image
  try {
    const response = await fetch(url);

    // returns false if download failed
    if (!response.ok) {
      console.warn(
        `Failed to download headshot for ${notionPageId}: HTTP ${response.status}`
      );
      return false;
    }

    // returns false if invalid content type
    const contentType = response.headers.get('content-type');
    if (!contentType || !contentType.startsWith('image/')) {
      console.warn(
        `Invalid headshot content type for ${notionPageId}: ${contentType}`
      );
      return false;
    }

    // returns false if image is over 2 MB
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength >= 2 * 1024 * 1024) {
      console.warn(`Headshot too large for ${notionPageId}`);
      return false;
    }

    // converts image into buffer
    const data = Buffer.from(arrayBuffer);

    // save headshot to MongoDB
    await MapHeadshot.findOneAndUpdate(
      { notionPageId },
      { notionPageId, contentType, data, notionEditedAt },
      { upsert: true, runValidators: true }
    );

    return true;
  } catch (error) {
    console.warn(`Failed to save headshot for ${notionPageId}:`, error);
    return false;
  }
}

export default saveHeadshot;
