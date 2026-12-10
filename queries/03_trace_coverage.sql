-- Every live call traced end to end: the three numbers should always match.
-- A gap means a call happened without an AI trace or a cost record.
SELECT
  uniqIf(properties.conversation_id, event = 'bella_call_completed') AS live_calls,
  uniqIf(properties.$ai_trace_id, event = '$ai_generation')          AS ai_traces,
  uniqIf(properties.$ai_trace_id, event = 'bella_call_cost')         AS cost_records
FROM events
WHERE event IN ('bella_call_completed', '$ai_generation', 'bella_call_cost')
  AND toString(properties.is_test) = 'false'
