// Keep concurrent votes on the same result from creating duplicate feedback.
CREATE CONSTRAINT search_feedback_unique IF NOT EXISTS
FOR (f:SearchFeedback) REQUIRE (f.browserId, f.query, f.type, f.targetId) IS UNIQUE;
