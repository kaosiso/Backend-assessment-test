CREATE TABLE IF NOT EXISTS briefings (
    id          SERIAL PRIMARY KEY,
    company_name        VARCHAR(255) NOT NULL,
    ticker              VARCHAR(20)  NOT NULL,
    sector              VARCHAR(255) NOT NULL,
    analyst_name        VARCHAR(255) NOT NULL,
    summary             TEXT         NOT NULL,
    recommendation      TEXT         NOT NULL,
    is_generated        BOOLEAN      NOT NULL DEFAULT FALSE,
    generated_at        TIMESTAMPTZ,
    html_content        TEXT,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_briefings_ticker ON briefings (ticker);

CREATE TABLE IF NOT EXISTS briefing_points (
    id              SERIAL PRIMARY KEY,
    briefing_id     INTEGER      NOT NULL REFERENCES briefings (id) ON DELETE CASCADE,
    point_type      VARCHAR(20)  NOT NULL CHECK (point_type IN ('key_point', 'risk')),
    content         TEXT         NOT NULL,
    display_order   INTEGER      NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS ix_briefing_points_briefing_id ON briefing_points (briefing_id);

CREATE TABLE IF NOT EXISTS briefing_metrics (
    id              SERIAL PRIMARY KEY,
    briefing_id     INTEGER      NOT NULL REFERENCES briefings (id) ON DELETE CASCADE,
    name            VARCHAR(255) NOT NULL,
    value           VARCHAR(255) NOT NULL,
    display_order   INTEGER      NOT NULL DEFAULT 0,
    CONSTRAINT uq_briefing_metric_name UNIQUE (briefing_id, name)
);

CREATE INDEX IF NOT EXISTS ix_briefing_metrics_briefing_id ON briefing_metrics (briefing_id);
