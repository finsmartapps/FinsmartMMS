import { redirect } from 'next/navigation'

// The manual daily log is gone (activity now comes from HubSpot). Telecallers land on Meetings.
export default function TelecallerHome() {
  redirect('/sales/telecaller/meetings')
}
