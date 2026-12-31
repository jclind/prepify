import React, { FC } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import { ArrowLeftIcon } from 'src/Components/icons'
import './AdminLayout.scss'

// Shell for the admin section. Deliberately separate from the public Layout
// (no marketing navbar/footer) — this is an internal tool. P1 added the queue;
// P2 adds Users; P3 adds the audit trail. Analytics will slot in alongside.
const ADMIN_NAV = [
  { to: '/admin/analytics', label: 'Overview' },
  { to: '/admin/reports', label: 'Reports' },
  { to: '/admin/bug-reports', label: 'Bug reports' },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/ingredients', label: 'Ingredients' },
  { to: '/admin/audit', label: 'Audit log' },
]

const AdminLayout: FC = () => {
  const { pathname } = useLocation()
  // Per-route <title> derived from the nav; longest match wins so /admin alone
  // (redirects to analytics) still resolves to "Overview".
  const active = [...ADMIN_NAV]
    .sort((a, b) => b.to.length - a.to.length)
    .find(item => pathname.startsWith(item.to))
  const pageTitle = `${active?.label ?? 'Admin'} · Admin · Prepify`

  return (
    <div className='admin-layout'>
      {/* Internal tool — never index. One block covers every admin route. */}
      <Helmet>
        <title>{pageTitle}</title>
        <meta name='robots' content='noindex, nofollow' />
      </Helmet>
      <aside className='admin-sidebar'>
        <div className='admin-brand'>
          <NavLink to='/'>Prepify</NavLink>
          <span className='admin-badge'>Admin</span>
        </div>
        <nav className='admin-nav' role='navigation' aria-label='Admin'>
          {ADMIN_NAV.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                isActive ? 'admin-nav-link active' : 'admin-nav-link'
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <Link to='/' className='admin-back'>
          <ArrowLeftIcon /> Back to site
        </Link>
      </aside>
      <main className='admin-content'>
        <Outlet />
      </main>
    </div>
  )
}

export default AdminLayout
