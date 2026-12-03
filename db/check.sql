-- Quick check that the database can store the OLS inputs.
-- A forecast does not read these tables. Saving a project does.
-- n_obs and r_squared appear after the first save, which records the model run.

select
  (select count(*) from information_schema.columns where table_name = 'projects' and column_name = 'community_board') as has_community_board,
  (select n_obs from model_runs where name = 'ols_days_to_permit_v1') as n_obs,
  (select round(r_squared::numeric, 4) from model_runs where name = 'ols_days_to_permit_v1') as r_squared,
  (select count(*) from projects) as saved_projects;
