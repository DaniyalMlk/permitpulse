-- Columns for the OLS forecast inputs. Run after 003_security.sql.
-- Forecasts themselves are scored from ml/ols_model.json, not from model_coefficients.

alter table projects add column if not exists owner_type text;
alter table projects add column if not exists building_code text;
alter table projects add column if not exists community_board integer;
alter table projects add column if not exists special_inspections integer;
alter table projects add column if not exists nycecc boolean;
alter table projects add column if not exists curb_cut boolean;
alter table projects add column if not exists sprinkler boolean;
alter table projects add column if not exists shed boolean;
