import express from 'express';
import User from '../models/user';
import Event from '../models/event';
import Badge from '../models/badge';

export const wrappedRoute = express.Router();

// the event categories from enum
const CATEGORIES = (
  Event.schema.path('category') as unknown as { enumValues: EventCategory[] }
).enumValues;

// school year is from august 24 to may 5th for UIUC, so that's included
function getCurrentPeriod(now = new Date()) {
  // 0 = Jan
  const year = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  return {
    label: `${year}–${year + 1}`,
    startDate: `${year}-08-24`,
    endDate: `${year + 1}-05-05`,
    start: new Date(`${year}-08-24T00:00:00-05:00`),
    endExclusive: new Date(`${year + 1}-05-05T00:00:00-05:00`)
  };
}

// YYYY-MM of a date in Chicago time (so a 11pm Oct 31 event counts as October)
const chicagoMonthFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Chicago',
  year: 'numeric',
  month: '2-digit'
});
function toChicagoMonth(date: Date): string {
  const parts = chicagoMonthFormat.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  return `${year}-${month}`;
}

// month with most event starts, earlier month is the tiebreaker
export function getBusiestMonth(starts: Date[]): WrappedStats['busiestMonth'] {
  const counts = new Map<string, number>();
  for (const start of starts) {
    const month = toChicagoMonth(new Date(start));
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  let busiest: WrappedStats['busiestMonth'] = null;
  for (const [month, count] of counts) {
    if (
      !busiest ||
      count > busiest.count ||
      (count === busiest.count && month < busiest.month)
    ) {
      busiest = { month, count };
    }
  }
  return busiest;
}

// featured badge rule: highest tier first (untiered badges count as tier 0),
// then most recently earned. User.badges has no earned date, but badges are
// later index = more recent
export function pickFeaturedBadge(
  earnedNames: string[],
  badges: Badge[]
): WrappedStats['featuredBadge'] {
  const recency = new Map<string, number>();
  earnedNames.forEach((name, i) => recency.set(name, i));

  const owned = badges.filter((b) => recency.has(b.name));
  if (owned.length === 0) return null;

  const [top] = owned.sort(
    (a, b) =>
      (b.tier ?? 0) - (a.tier ?? 0) ||
      (recency.get(b.name) ?? -1) - (recency.get(a.name) ?? -1)
  );
  return {
    name: top.name,
    description: top.description,
    image: top.image,
    shape: top.shape,
    tier: top.tier ?? null
  };
}

// GET /wrapped from session
wrappedRoute.get('/', async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).lean();
    if (!user) return res.sendStatus(404);

    const period = getCurrentPeriod();

    // events
    const events = await Event.find({
      _id: { $in: user.events ?? [] },
      isSystem: { $ne: true },
      start: { $gte: period.start, $lt: period.endExclusive }
    }).lean();

    // number of events
    const eventCountsByType = Object.fromEntries(
      CATEGORIES.map((category) => [category, 0])
    ) as Record<EventCategory, number>;

    let totalPoints = 0;
    for (const event of events) {
      eventCountsByType[event.category] += 1;
      totalPoints += event.points;
    }

    //most attended event by alphabetics
    let mostAttendedType: WrappedStats['mostAttendedType'] = null;
    if (events.length > 0) {
      const top = [...CATEGORIES].sort(
        (a, b) =>
          eventCountsByType[b] - eventCountsByType[a] || a.localeCompare(b)
      )[0];
      mostAttendedType = { type: top, count: eventCountsByType[top] };
    }

    const earnedBadgeNames = user.badges ?? [];
    const earnedBadges = earnedBadgeNames.length
      ? await Badge.find({ name: { $in: earnedBadgeNames } }).lean()
      : [];

    const stats: WrappedStats = {
      period: {
        label: period.label,
        startDate: period.startDate,
        endDate: period.endDate
      },
      displayName: (user.name ?? '').trim().split(/\s+/)[0],
      totalEvents: events.length,
      totalPoints: Math.round(totalPoints * 10) / 10,
      eventCountsByType,
      mostAttendedType,

      busiestMonth: getBusiestMonth(events.map((e) => e.start)),
      featuredBadge: pickFeaturedBadge(earnedBadgeNames, earnedBadges),

      // mock: needs a real per-event duration (see wrapped.d.ts)
      totalHours: 21.5,
      badgesEarned: user.badges?.length ?? 0
    };

    return res.status(200).send(stats);
  } catch (err) {
    return next(err);
  }
});
