-- ============================================================================
-- Migration 002: Commite App v2.2 Sync Cleanup (commiteapp schema ONLY)
-- 1. Remove redundant Portal SSO org branding keys from commiteapp.app_settings
-- 2. Seed enabledEmploymentTypes = '[]' for Phase 2 Personnel API filter
-- ============================================================================

DELETE FROM commiteapp.app_settings
WHERE key IN ('orgName', 'orgSub', 'logoUrl', 'logoBma');

INSERT INTO commiteapp.app_settings (key, value)
VALUES ('enabledEmploymentTypes', '[]')
ON CONFLICT (key) DO NOTHING;
