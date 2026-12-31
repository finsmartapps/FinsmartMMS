import { redirect } from 'next/navigation'

// The old second copy of Users & Access. Kept so saved links still work.
export default function SettingsPage() { redirect('/admin/users') }
