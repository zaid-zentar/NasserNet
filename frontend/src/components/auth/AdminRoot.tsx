import { Outlet } from 'react-router-dom'

import { AuthProvider } from './AuthProvider'

/** Route element for /admin and /admin/login: the only place Firebase is loaded. */
export default function AdminRoot() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  )
}
