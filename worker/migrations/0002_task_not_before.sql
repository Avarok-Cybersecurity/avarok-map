-- When a source refused a task with a rate limit: the time it named, before
-- which none of that source's tasks run. NULL when the last attempt was not
-- rate limited.
ALTER TABLE tasks ADD COLUMN not_before TEXT;
