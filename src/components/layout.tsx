import * as React from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell,
  Calculator,
  ClipboardCheck,
  Compass,
  FolderOpen,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  User,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useStore } from '@/store'
import { CoverNovaLogo } from '@/components/Visual3D'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/overlay'

const CUSTOMER_NAV = [
  { to: '/explore', label: 'Explore Plans', icon: Compass },
  { to: '/advisor', label: 'Guided Buyer Advisor', icon: MessageSquare },
  { to: '/illustrations', label: 'Illustrations', icon: Calculator },
]

const STUDIO_NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/products', label: 'Product Catalogue', icon: Search },
  { to: '/workflow', label: 'Config Studio', icon: SlidersHorizontal },
  { to: '/documents', label: 'Document Vault', icon: FolderOpen },
  { to: '/approvals', label: 'Approvals', icon: ClipboardCheck },
  { to: '/illustrations', label: 'Illustrations', icon: ImageIcon },
  { to: '/settings', label: 'Settings', icon: Settings },
]

const ALL_NAV = [...CUSTOMER_NAV, ...STUDIO_NAV]

const NOTIFICATIONS = [
  { title: 'Guided Buyer Advisor ready for jargon-free plan discovery', time: 'Just now', to: '/advisor' },
  { title: 'Instant Quote & Aadhaar eKYC underwriting is live', time: 'Just now', to: '/illustrations' },
  { title: "LIC's Jeevan Arogya & Bima Jyoti simulators ready", time: '5 min ago', to: '/plans/lic-jeevan-arogya' },
]

const headerIconBtn =
  'relative flex size-9 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white'

function AppHeader({ onMenu, moduleName }: { onMenu: () => void; moduleName: string }) {
  const navigate = useNavigate()
  const { startNewProduct } = useStore()
  const [query, setQuery] = React.useState('')

  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-4 bg-navy-950 px-3 text-white shadow-sm sm:px-5">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-sky-400/35 to-transparent"
      />
      <div className="flex min-w-0 items-center gap-3">
        <button type="button" className={headerIconBtn} onClick={onMenu} aria-label="Toggle navigation menu">
          <Menu className="size-5" />
        </button>
        <NavLink to="/explore" className="group flex min-w-0 items-center gap-2.5 rounded-lg py-0.5">
          <CoverNovaLogo size={32} className="transition-transform duration-200 group-hover:scale-105" />
          <span className="text-base font-bold tracking-tight text-white">
            Cover<span className="text-sky-300">Nova</span>
          </span>
        </NavLink>
        <span className="hidden h-4 w-px bg-white/15 lg:block" aria-hidden />
        <span className="hidden truncate text-xs font-medium text-slate-300 lg:block">{moduleName}</span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <form
          role="search"
          className="relative mr-1 hidden md:block"
          onSubmit={(e) => {
            e.preventDefault()
            navigate(`/products?q=${encodeURIComponent(query.trim())}`)
          }}
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search plans or UIN..."
            aria-label="Search insurance products or UIN"
            className="h-9 w-52 rounded-full border border-white/15 bg-white/10 pl-9 pr-3.5 text-xs text-white placeholder:text-slate-300/80 transition-all focus:w-64 focus:border-sky-400/60 focus:bg-white/15"
          />
        </form>
        <button
          type="button"
          className={headerIconBtn}
          aria-label="Add new product"
          title="Add new product"
          onClick={() => {
            startNewProduct()
            navigate('/workflow/upload')
          }}
        >
          <Plus className="size-5" />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger className={headerIconBtn} aria-label="Notifications">
            <Bell className="size-[18px]" />
            <span className="absolute right-2 top-2 size-1.5 rounded-full bg-sky-400" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel>Updates</DropdownMenuLabel>
            {NOTIFICATIONS.map((n) => (
              <DropdownMenuItem
                key={n.title}
                className="flex-col items-start gap-0.5"
                onSelect={() => navigate(n.to)}
              >
                <span className="text-slate-800">{n.title}</span>
                <span className="text-xs text-slate-500">{n.time}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger className="ml-1 flex items-center gap-2 rounded-full py-1 pl-1 pr-2.5 transition-colors hover:bg-white/10" aria-label="User menu">
            <span className="flex size-7 items-center justify-center rounded-full bg-gradient-to-br from-sky-500 to-navy-700 text-xs font-semibold text-white">
              VK
            </span>
            <span className="hidden text-xs font-medium text-slate-100 lg:block">Vishnu</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Vishnu Kosuru · Product Manager</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => navigate('/settings')}>
              <User /> Profile
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => navigate('/settings')}>
              <Settings /> Settings
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem>
              <LogOut /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}

function NavGroup({
  title,
  items,
  collapsed,
  onNavigate,
}: {
  title: string
  items: typeof CUSTOMER_NAV
  collapsed: boolean
  onNavigate: () => void
}) {
  return (
    <div className="space-y-0.5">
      {!collapsed && (
        <p className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {title}
        </p>
      )}
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          onClick={onNavigate}
          title={collapsed ? item.label : undefined}
          className={({ isActive }) =>
            cn(
              'group flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100/90 hover:text-navy-900',
              isActive && 'bg-navy-50 font-semibold text-navy-900 shadow-[inset_3px_0_0_var(--color-navy-900)] hover:bg-navy-50',
            )
          }
        >
          <item.icon className="size-[17px] shrink-0" aria-hidden />
          <span className={cn('truncate', collapsed && 'lg:hidden')}>{item.label}</span>
        </NavLink>
      ))}
    </div>
  )
}

function SidebarNavigation({ collapsed, mobileOpen, onNavigate }: { collapsed: boolean; mobileOpen: boolean; onNavigate: () => void }) {
  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 top-14 z-20 bg-navy-950/45 backdrop-blur-[1px] lg:hidden"
          onClick={onNavigate}
          aria-hidden
        />
      )}
      <aside
        aria-label="Sidebar navigation"
        className={cn(
          'z-20 flex shrink-0 flex-col border-r border-slate-200 bg-white/95 backdrop-blur-md transition-[width] duration-200',
          'max-lg:fixed max-lg:bottom-0 max-lg:left-0 max-lg:top-14 max-lg:w-64 max-lg:shadow-xl',
          mobileOpen ? 'max-lg:flex' : 'max-lg:hidden',
          collapsed ? 'lg:w-14' : 'lg:w-60',
        )}
      >
        <nav aria-label="Primary" className="flex flex-1 flex-col gap-3 overflow-y-auto p-2.5">
          <NavGroup title="Customer Portal" items={CUSTOMER_NAV} collapsed={collapsed} onNavigate={onNavigate} />
          <div className="mx-2 border-t border-slate-200/80" />
          <NavGroup title="Product Studio" items={STUDIO_NAV} collapsed={collapsed} onNavigate={onNavigate} />
        </nav>
      </aside>
    </>
  )
}

function AppFooter() {
  return (
    <footer className="mt-auto border-t border-slate-200/90 bg-white/80 backdrop-blur-xs">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-3 px-4 py-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-7">
        <div className="flex items-center gap-2.5">
          <CoverNovaLogo size={20} />
          <span className="font-semibold text-navy-900">CoverNova</span>
          <span className="text-slate-300" aria-hidden>|</span>
          <span>IRDAI-aligned Insurance Portal &amp; Agentic Studio</span>
        </div>
        <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link to="/explore" className="transition-colors hover:text-navy-900">Explore Plans</Link>
          <Link to="/advisor" className="transition-colors hover:text-navy-900">Buyer Advisor</Link>
          <Link to="/illustrations" className="transition-colors hover:text-navy-900">Illustrations</Link>
          <Link to="/dashboard" className="transition-colors hover:text-navy-900">Product Studio</Link>
          <Link to="/settings" className="transition-colors hover:text-navy-900">Settings</Link>
        </nav>
      </div>
    </footer>
  )
}

export function AppShell() {
  const location = useLocation()
  const [collapsed, setCollapsed] = React.useState(false)
  const [mobileOpen, setMobileOpen] = React.useState(false)
  const mainRef = React.useRef<HTMLElement>(null)

  React.useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
  }, [location.pathname])

  const moduleName = location.pathname.startsWith('/plans/')
    ? 'Plan Simulator'
    : location.pathname.includes('/proposal')
      ? 'Agentic Underwriting'
      : (ALL_NAV.find((n) => location.pathname.startsWith(n.to))?.label ?? 'CoverNova')

  return (
    <div className="flex h-full flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-navy-900 focus:shadow-lg"
      >
        Skip to main content
      </a>
      <AppHeader
        moduleName={moduleName}
        onMenu={() => (window.innerWidth < 1024 ? setMobileOpen((o) => !o) : setCollapsed((c) => !c))}
      />
      <div className="flex min-h-0 flex-1">
        <SidebarNavigation collapsed={collapsed} mobileOpen={mobileOpen} onNavigate={() => setMobileOpen(false)} />
        <main id="main-content" ref={mainRef} className="flex min-w-0 flex-1 flex-col overflow-y-auto">
          <div key={location.pathname} className="animate-fade-in mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-6 px-4 py-6 sm:px-7">
            <Outlet />
          </div>
          <AppFooter />
        </main>
      </div>
    </div>
  )
}
