-- Removes the old Sales "Contacts" module (contacts, LinkedIn lists and templates, call notes, tasks) and Callbacks.
-- PERMANENT: this deletes the saved records. The app code for these screens has already been removed.
drop table if exists public.linkedin_list_contacts cascade;
drop table if exists public.linkedin_lists cascade;
drop table if exists public.linkedin_contact_activity cascade;
drop table if exists public.linkedin_message_templates cascade;
drop table if exists public.contact_calls cascade;
drop table if exists public.contact_tasks cascade;
drop table if exists public.follow_ups cascade;
drop table if exists public.linkedin_contacts cascade;

-- the manual meeting log keeps working; it just no longer points at a contact record
alter table public.meetings drop column if exists contact_id;

delete from public.settings where key like 'linkedin%';
delete from public.role_permissions where module in ('contacts', 'callbacks', 'reports', 'linkedin');
