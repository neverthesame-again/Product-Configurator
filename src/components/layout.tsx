import * as React from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell,
  ClipboardCheck,
  FolderOpen,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  MessageSquare,
  Network,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  User,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useStore } from '@/store'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/overlay'

const NAV = [
  { to: '/advisor', label: 'Guided Buyer Advisor', icon: MessageSquare },
  { to: '/risk-manager', label: 'Risk Manager', icon: ShieldAlert },
  { to: '/bancs-configurator', label: 'BaNCS Configurator', icon: Network },
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/products', label: 'Product Search', icon: Search },
  { to: '/workflow', label: 'Product Configuration', icon: SlidersHorizontal },
  { to: '/documents', label: 'Document Repository', icon: FolderOpen },
  { to: '/approvals', label: 'Approvals', icon: ClipboardCheck },
  { to: '/settings', label: 'Settings', icon: Settings },
]

const NOTIFICATIONS = [
  { title: 'Meridian Group Term Shield submitted for approval', time: '12 min ago' },
  { title: 'AI extraction finished for Wealth Builder ULIP filing', time: '1 hr ago' },
  { title: 'Deferred Annuity Advantage was rejected by Compliance', time: 'Yesterday' },
]

const headerIconBtn =
  'relative flex size-9 items-center justify-center rounded-md text-navy-100 hover:bg-white/10 hover:text-white'

function AppHeader({ onMenu, moduleName }: { onMenu: () => void; moduleName: string }) {
  const navigate = useNavigate()
  const { startNewProduct } = useStore()
  const [query, setQuery] = React.useState('')

  return (
    <header className="z-30 flex h-14 shrink-0 items-center justify-between gap-4 bg-navy-900 px-3 text-white sm:px-4">
      <div className="flex min-w-0 items-center gap-3">
        <button className={headerIconBtn} onClick={onMenu} aria-label="Toggle navigation">
          <Menu className="size-5" />
        </button>
        <NavLink to="/products" className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-blue-500">
            <ShieldCheck className="size-[18px]" />
          </span>
          <span className="hidden truncate text-[15px] font-semibold sm:block">
            AI-Powered Insurance Product Configurator
          </span>
          <span className="truncate text-[15px] font-semibold sm:hidden">Product Configurator</span>
        </NavLink>
        <span className="hidden h-5 w-px bg-white/20 lg:block" aria-hidden />
        <span className="hidden truncate text-[13px] text-navy-200 lg:block">{moduleName}</span>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <form
          role="search"
          className="relative mr-1 hidden md:block"
          onSubmit={(e) => {
            e.preventDefault()
            navigate(`/products?q=${encodeURIComponent(query.trim())}`)
          }}
        >
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-navy-300" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products, insurers, UIN"
            aria-label="Global search"
            className="h-9 w-56 rounded-md border border-white/15 bg-white/10 pl-8 pr-3 text-[13px] text-white placeholder:text-navy-300 focus:bg-white/15 xl:w-72"
          />
        </form>
        <button
          className={headerIconBtn}
          aria-label="Create new product"
          title="Create new product"
          onClick={() => {
            startNewProduct()
            navigate('/workflow/upload')
          }}
        >
          <Plus className="size-5" />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger className={headerIconBtn} aria-label="Notifications, 3 unread">
            <Bell className="size-[18px]" />
            <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-amber-400 ring-2 ring-navy-900" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel>Notifications</DropdownMenuLabel>
            {NOTIFICATIONS.map((n) => (
              <DropdownMenuItem key={n.title} className="flex-col items-start gap-0.5" onSelect={() => navigate('/approvals')}>
                <span className="text-slate-800">{n.title}</span>
                <span className="text-xs text-slate-500">{n.time}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <button className={cn(headerIconBtn, 'hidden sm:flex')} aria-label="Help and support" title="Help and support">
          <LifeBuoy className="size-[18px]" />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger className="ml-1 flex items-center gap-2 rounded-md py-1 pl-1 pr-2 hover:bg-white/10" aria-label="User menu">
            <span className="flex size-8 items-center justify-center rounded-full bg-navy-600 text-xs font-semibold">VK</span>
            <span className="hidden text-left leading-tight lg:block">
              <span className="block text-[13px] font-medium">Vishnu Kosuru</span>
              <span className="block text-[11px] text-navy-200">Product Manager</span>
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Signed in as Product Manager</DropdownMenuLabel>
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

function SidebarNavigation({ collapsed, mobileOpen, onNavigate }: { collapsed: boolean; mobileOpen: boolean; onNavigate: () => void }) {
  return (
    <>
      {mobileOpen && <div className="fixed inset-0 top-14 z-20 bg-navy-950/40 lg:hidden" onClick={onNavigate} aria-hidden />}
      <aside
        className={cn(
          'z-20 flex shrink-0 flex-col border-r border-slate-200 bg-white transition-[width] duration-150',
          'max-lg:fixed max-lg:bottom-0 max-lg:left-0 max-lg:top-14 max-lg:w-60 max-lg:shadow-xl',
          mobileOpen ? 'max-lg:flex' : 'max-lg:hidden',
          collapsed ? 'lg:w-14' : 'lg:w-60',
        )}
      >
        <nav aria-label="Primary" className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-2">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              title={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                cn(
                  'flex h-9 items-center gap-3 rounded-md px-2.5 text-[13px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                  isActive && 'bg-navy-50 text-navy-900 shadow-[inset_3px_0_0_var(--color-navy-800)] hover:bg-navy-50',
                )
              }
            >
              <item.icon className="size-[18px] shrink-0" />
              <span className={cn('truncate', collapsed && 'lg:hidden')}>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className={cn('border-t px-4 py-3 text-xs text-slate-500', collapsed && 'lg:hidden')}>
          <p className="font-medium text-slate-700">Meridian Life · Product Office</p>
          <p>Demo workspace · mock data</p>
        </div>
      </aside>
    </>
  )
}

export function AppShell() {
  const location = useLocation()
  const [collapsed, setCollapsed] = React.useState(false)
  const [mobileOpen, setMobileOpen] = React.useState(false)
  const mainRef = React.useRef<HTMLElement>(null)

  React.useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
  }, [location.pathname])

  const moduleName = NAV.find((n) => location.pathname.startsWith(n.to))?.label ?? 'Product Office'

  return (
    <div className="flex h-full flex-col">
      <AppHeader
        moduleName={moduleName}
        onMenu={() => (window.innerWidth < 1024 ? setMobileOpen((o) => !o) : setCollapsed((c) => !c))}
      />
      <div className="flex min-h-0 flex-1">
        <SidebarNavigation collapsed={collapsed} mobileOpen={mobileOpen} onNavigate={() => setMobileOpen(false)} />
        <main ref={mainRef} className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-[1520px] flex-col gap-5 px-4 py-5 sm:px-6">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
