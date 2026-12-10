-- Errors caught in the call pipeline, as fixed codes (never raw error text).
SELECT
  toDate(timestamp) AS day,
  toString(properties.errors) AS error_code,
  count() AS times
FROM events
WHERE event = 'bella_pipeline_error'
  AND toString(properties.is_test) != 'true'
GROUP BY day, error_code
ORDER BY day DESC
