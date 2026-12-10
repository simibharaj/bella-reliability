-- Test calls first, then live calls (weekly).
-- Tests and live calls are tagged at the source, so test calls never count as results.
SELECT
  toStartOfWeek(timestamp) AS week,
  uniqIf(properties.conversation_id, toString(properties.is_test) = 'true')  AS test_calls,
  uniqIf(properties.conversation_id, toString(properties.is_test) = 'false') AS live_calls
FROM events
WHERE event = 'bella_call_completed'
GROUP BY week
ORDER BY week
