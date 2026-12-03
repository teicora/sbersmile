CREATE DATABASE IF NOT EXISTS analytics;

CREATE TABLE IF NOT EXISTS analytics.payments
(
    event_id String,
    user_id Int64,
    method LowCardinality(String),
    amount Float64,
    luchiki_earned Int64,
    charity_rub Float64,
    occurred_at DateTime
)
ENGINE = ReplacingMergeTree
ORDER BY event_id;

CREATE TABLE IF NOT EXISTS analytics.events
(
    event_id String,
    session_id String,
    type LowCardinality(String),
    page Nullable(String),
    user_id Nullable(Int64),
    payload String,
    occurred_at DateTime
)
ENGINE = ReplacingMergeTree
ORDER BY event_id;
