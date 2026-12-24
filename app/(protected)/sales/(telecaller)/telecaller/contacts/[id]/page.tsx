import { redirect } from 'next/navigation'

// The Contacts module is switched off for now (to be redesigned). Old links land on the dashboard.
export default function Page() {
  redirect('/sales/telecaller')
}
