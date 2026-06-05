import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { logout } from '../api/client'
import MiloChatBot from './milo/MiloChatBot'

const NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: '⊞' },
  { to: '/hospitals', label: 'Hospitals',  icon: '🏥' },
  { to: '/contracts', label: 'Contracts',  icon: '📄' },
]

export default function Layout() {
  const navigate = useNavigate()

  function handleLogout() {
    logout()
    navigate('/login')
  }

  return (
    <div className="flex h-screen overflow-hidden">
      {/* Sidebar */}
      <aside className="flex flex-col w-56 flex-shrink-0 bg-care-sidebar text-white">
        {/* Logo */}
        <div className="flex items-center gap-3 px-4 py-4 border-b border-care-sidebar-hover">
          <div className="w-9 h-9 rounded flex items-center justify-center bg-care-yellow flex-shrink-0">
            <span className="font-bold text-xs text-care-text">care</span>
          </div>
          <span className="text-xs font-semibold tracking-widest uppercase text-white leading-tight">
            Health<br />Insurance
          </span>
        </div>

        {/* Nav links */}
        <nav className="flex-1 py-4 space-y-0.5 px-2">
          {NAV.map(({ to, label, icon }) => (
            <NavItem key={label} to={to} icon={icon} label={label} />
          ))}
        </nav>

        {/* Sign out */}
        <div className="px-2 pb-4">
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-slate-400 hover:bg-care-sidebar-hover hover:text-white transition-colors"
          >
            <span className="text-base leading-none">↩</span>
            Sign out
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex flex-col flex-1 overflow-hidden">
        {/* Top bar — 2px yellow bottom border */}
        <header className="flex items-center justify-between h-14 px-6 bg-white border-b-2 border-care-yellow flex-shrink-0">
          <PageTitle />
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-care-blue-light flex items-center justify-center text-care-blue font-semibold text-sm select-none">
              A
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto bg-care-bg p-6">
          <Outlet />
        </main>
      </div>

      <MiloChatBot />
    </div>
  )
}

function NavItem({ to, icon, label }: { to: string; icon: string; label: string }) {
  return (
    <NavLink
      to={to}
      end
      className={({ isActive }) =>
        `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
          isActive
            ? 'bg-care-blue text-white font-medium'
            : 'text-slate-300 hover:bg-care-sidebar-hover hover:text-white'
        }`
      }
    >
      <span className="text-base leading-none">{icon}</span>
      {label}
    </NavLink>
  )
}

function PageTitle() {
  const location = useLocation()
  const segment = location.pathname.split('/').filter(Boolean)[0] ?? 'dashboard'
  const titles: Record<string, string> = {
    dashboard: 'Dashboard',
    hospitals: 'Hospitals',
    contracts: 'Expiring Contracts',
  }
  return <h1 className="text-base font-semibold text-care-text">{titles[segment] ?? segment}</h1>
}
