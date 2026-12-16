export type ProjectStatus = 'on_track' | 'at_risk' | 'off_track' | 'on_hold' | 'complete'
export type Priority = 'low' | 'medium' | 'high'

export interface Member { id: string; name: string; email: string }

export interface Project {
  id: string
  name: string
  description: string | null
  color: string
  status: ProjectStatus
  kind?: 'project' | 'social'
  owner_id: string | null
  start_date: string | null
  due_date: string | null
  is_archived: boolean
  created_by: string | null
  created_at: string
}

export interface Section { id: string; project_id: string; name: string; position: number }

export interface Task {
  id: string
  project_id: string | null
  section_id: string | null
  parent_id: string | null
  title: string
  description: string | null
  assignee_id: string | null
  creator_id: string | null
  start_date: string | null
  due_date: string | null
  priority: Priority | null
  completed: boolean
  completed_at: string | null
  position: number
  created_at: string
  updated_at: string
}

export interface Comment { id: string; task_id: string; author_id: string | null; body: string; created_at: string }

export interface Notification {
  id: string
  user_id: string
  actor_id: string | null
  task_id: string | null
  type: 'assigned' | 'comment' | 'mention' | 'due_soon'
  message: string
  is_read: boolean
  created_at: string
}

export const STATUS_META: Record<ProjectStatus, { label: string; color: string; bg: string }> = {
  on_track: { label: 'On track', color: '#047857', bg: '#D1FAE5' },
  at_risk: { label: 'At risk', color: '#B45309', bg: '#FEF3C7' },
  off_track: { label: 'Off track', color: '#B91C1C', bg: '#FEE2E2' },
  on_hold: { label: 'On hold', color: '#475569', bg: '#E2E8F0' },
  complete: { label: 'Complete', color: '#1D4ED8', bg: '#DBEAFE' },
}

export const PRIORITY_META: Record<Priority, { label: string; color: string; bg: string }> = {
  low: { label: 'Low', color: '#0369A1', bg: '#E0F2FE' },
  medium: { label: 'Medium', color: '#B45309', bg: '#FEF3C7' },
  high: { label: 'High', color: '#B91C1C', bg: '#FEE2E2' },
}

export const PROJECT_COLORS = [
  '#DC2626', '#F97316', '#F59E0B', '#16A34A', '#0D9488',
  '#0284C7', '#4F46E5', '#7C3AED', '#C026D3', '#E11D48',
]

export type SocialStatus = 'idea' | 'draft' | 'review' | 'approved' | 'scheduled' | 'posted'
export type SocialType = 'image' | 'carousel' | 'video' | 'text' | 'reel' | 'story'

export interface SocialPost {
  id: string
  project_id: string
  post_date: string
  caption: string
  image_url: string | null
  status: SocialStatus
  post_type: SocialType | null
  owner_id: string | null
  collaborator_ids?: string[] | null
  post_url: string | null
  posted_at: string | null
  created_at: string
}

export const SOCIAL_STATUS: Record<SocialStatus, { label: string; color: string; bg: string }> = {
  idea: { label: 'Idea', color: '#475569', bg: '#E2E8F0' },
  draft: { label: 'Draft', color: '#B45309', bg: '#FEF3C7' },
  review: { label: 'Ready for review', color: '#6D28D9', bg: '#EDE9FE' },
  approved: { label: 'Approved', color: '#1D4ED8', bg: '#DBEAFE' },
  scheduled: { label: 'Scheduled', color: '#0E7490', bg: '#CFFAFE' },
  posted: { label: 'Posted', color: '#047857', bg: '#D1FAE5' },
}
export const SOCIAL_TYPES: { id: SocialType; label: string }[] = [
  { id: 'image', label: 'Image' }, { id: 'carousel', label: 'Carousel' }, { id: 'video', label: 'Video' },
  { id: 'reel', label: 'Reel' }, { id: 'story', label: 'Story' }, { id: 'text', label: 'Text only' },
]
