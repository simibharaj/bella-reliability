-- Every event carries the version of the sync code that sent it,
-- so a change in the numbers can be tied to a release.
SELECT
  toString(properties.ph_version) AS release,
  count() AS events_sent
FROM events
WHERE event LIKE 'bella_%'
  AND properties.ph_version IS NOT NULL
GROUP BY release
ORDER BY release
