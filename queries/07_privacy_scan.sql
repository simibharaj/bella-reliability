-- Privacy check: any Bella event whose properties look like an email or phone number.
-- Expected result: zero rows. Run after every release of the sync code.
SELECT event, count() AS suspicious
FROM events
WHERE properties.source = 'bella_receiver'
  AND (
    match(toString(properties), '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}')
    OR match(toString(properties), '\\(?\\b[2-9][0-9]{2}\\)?[ .-]?[2-9][0-9]{2}[ .-]?[0-9]{4}\\b')
  )
GROUP BY event
