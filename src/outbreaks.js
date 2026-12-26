const { query } = require("./db");

// Anonymous "what is being reported near you" signal.
// Only other people's cases count, only from people who have not opted out, and a pattern is shown
// only when at least `minPeople` different people reported it, so one person's farm cannot be singled out.
async function nearbyOutbreaks(userId, lat, lon, { radiusKm = 40, days = 21, minPeople = 2 } = {}) {
  if (lat == null || lon == null) return [];
  const dLat = radiusKm / 111;
  const dLon = radiusKm / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));

  const rows = await query(
    `SELECT regexp_replace(lower(d.condition_name), '\\s*\\(.*\\)\\s*', '', 'g') AS condition,
            lower(c.name) AS crop, f.user_id, f.id AS farm_id, d.created_at,
            6371 * acos(least(1, cos(radians($1)) * cos(radians(f.latitude)) * cos(radians(f.longitude) - radians($2))
                              + sin(radians($1)) * sin(radians(f.latitude)))) AS km
     FROM diagnoses d
     JOIN crops c ON c.id = d.crop_id
     JOIN farms f ON f.id = c.farm_id
     JOIN users u ON u.id = f.user_id
     WHERE f.user_id <> $3 AND u.share_signals
       AND f.latitude BETWEEN $4 AND $5 AND f.longitude BETWEEN $6 AND $7
       AND d.created_at > now() - make_interval(days => $8::int)
       AND d.severity IN ('mild', 'moderate', 'severe')
       AND d.condition_name IS NOT NULL AND lower(d.condition_name) NOT LIKE 'healthy%'`,
    [lat, lon, userId, lat - dLat, lat + dLat, lon - dLon, lon + dLon, days]
  );

  const groups = new Map();
  for (const r of rows) {
    if (r.km > radiusKm) continue;
    const key = r.condition + "|" + r.crop;
    const g = groups.get(key) || { condition: r.condition, crop: r.crop, people: new Set(), farms: new Set(), km: Infinity, last: 0 };
    g.people.add(r.user_id);
    g.farms.add(r.farm_id);
    g.km = Math.min(g.km, r.km);
    g.last = Math.max(g.last, new Date(r.created_at).getTime());
    groups.set(key, g);
  }

  // What this person has already reported themselves, to mark matching cases.
  const mine = await query(
    `SELECT DISTINCT regexp_replace(lower(d.condition_name), '\\s*\\(.*\\)\\s*', '', 'g') AS condition
     FROM diagnoses d JOIN crops c ON c.id = d.crop_id JOIN farms f ON f.id = c.farm_id
     WHERE f.user_id = $1 AND d.created_at > now() - make_interval(days => $2::int) AND d.severity <> 'none'`,
    [userId, days]
  );
  const mineSet = new Set(mine.map((m) => m.condition));
  const bucket = (km) => [10, 25, 40].find((b) => km <= b) || radiusKm;

  return [...groups.values()]
    .filter((g) => g.people.size >= minPeople)
    .map((g) => ({
      condition: g.condition.replace(/\b\w/g, (c) => c.toUpperCase()),
      crop: g.crop.replace(/\b\w/g, (c) => c.toUpperCase()),
      farms: g.farms.size,
      within_km: bucket(g.km),
      last_seen: new Date(g.last).toISOString(),
      matches_yours: mineSet.has(g.condition),
    }))
    .sort((a, b) => b.farms - a.farms || (a.within_km - b.within_km))
    .slice(0, 6);
}

module.exports = { nearbyOutbreaks };
