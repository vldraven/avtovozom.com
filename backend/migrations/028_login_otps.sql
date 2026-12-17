CREATE TABLE IF NOT EXISTS email_login_otps (
    email_hash VARCHAR(64) PRIMARY KEY,
    code_hash VARCHAR(64),
    sent_at TIMESTAMP NOT NULL,
    attempts_left INTEGER NOT NULL,
    window_start TIMESTAMP NOT NULL,
    sent_count INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_email_login_otps_sent_at ON email_login_otps(sent_at);

CREATE TABLE IF NOT EXISTS otp_registrations (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    terms_version VARCHAR(32) NOT NULL,
    terms_accepted_at TIMESTAMP NOT NULL,
    setup_hash VARCHAR(64) UNIQUE,
    setup_expires_at TIMESTAMP,
    consent_version VARCHAR(32),
    consent_at TIMESTAMP
);
