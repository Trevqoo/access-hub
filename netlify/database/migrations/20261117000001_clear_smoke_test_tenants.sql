-- Remove temporary E2E verification workspaces created on initial launch
DELETE FROM workspaces
WHERE work_email_domain IN ('northstar.test', 'orion.test');
