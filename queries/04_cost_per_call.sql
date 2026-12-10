-- AI cost per live call (USD), split into language model and voice.
SELECT
  toDate(timestamp) AS day,
  count() AS calls,
  round(avg(toFloat(properties.llm_cost_usd)), 3)       AS llm,
  round(avg(toFloat(properties.voice_cost_usd)), 3)     AS voice,
  round(avg(toFloat(properties.$ai_total_cost_usd)), 3) AS total
FROM events
WHERE event = '$ai_generation'
  AND toString(properties.is_test) = 'false'
GROUP BY day
ORDER BY day DESC
