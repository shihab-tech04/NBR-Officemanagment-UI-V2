-- Apply the ordered source migration in disposable acceptance.
\set ON_ERROR_STOP on
\ir ../../supabase/migrations/20261204130000_office_direct_super_admin_correction.sql
