'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { track } from '@/lib/activity-app'

// Records which page the signed-in person opened. Renders nothing.
export function ActivityBeacon() {
  const pathname = usePathname()
  useEffect(() => { track('visit', pathname) }, [pathname])
  return null
}
