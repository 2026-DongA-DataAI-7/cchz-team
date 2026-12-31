-- Apply once to the v4.6 member table before starting MySQL mode.
ALTER TABLE member
 ADD COLUMN phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
 ADD COLUMN phone_verified_at DATETIME(3) NULL,
 ADD COLUMN phone_provider VARCHAR(24) NULL,
 ADD COLUMN phone_masked VARCHAR(20) NULL,
 ADD COLUMN phone_hash CHAR(64) CHARACTER SET ascii NULL,
 ADD COLUMN active_phone_hash CHAR(64) GENERATED ALWAYS AS
 (IF(phone_verified AND account_status IN ('active','pending','review'), phone_hash, NULL)) STORED,
 ADD UNIQUE KEY uq_active_phone (active_phone_hash);
