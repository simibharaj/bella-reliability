-- Live calls per day: answered vs not answered.
SELECT
  toDate(timestamp) AS day,
  uniqIf(properties.conversation_id, toString(properties.connected) = 'true')  AS answered,
  uniqIf(properties.conversation_id, toString(properties.connected) != 'true') AS no_answer
FROM events
WHERE event = 'bella_call_completed'
  AND toString(properties.is_test) = 'false'
GROUP BY day
ORDER BY day
