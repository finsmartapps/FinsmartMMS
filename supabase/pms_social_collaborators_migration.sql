-- Finsmart Projects: collaborators on social media posts (content writer, designer, ...)
-- Paste this whole file into the Supabase SQL editor and run it once. Safe to re-run.
alter table pms_social_posts add column if not exists collaborator_ids uuid[] not null default '{}';
