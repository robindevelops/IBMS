"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, use, useEffect, useMemo, useState } from "react";
import { browser } from "react-dom";
import {
  Bell,
  Boxes,
  CalendarDays,
  ClipboardCheck,
  Cog,
  FileText,
  LogOut,
  PackagePlus,
  Plus,
  Receipt,
  Search,
  Settings,
  UserPlus,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY, daysBetween } from "@/lib/domain/dates";
import { formatDate, formatMoney } from "@/lib/domain/format";
import { NAV_LINKS } from "./nav-config";

const QUICK_ACTIONS = [
  { label: "New sale", href: "/sales/new", icon: Receipt, shortcut: "F2" },
  { label: "New purchase", href: "/purchases/new", icon: PackagePlus },
  { label: "Add expense", href: "/expenses/new", icon: Wallet },
  { label: "New machine job", href: "/machines/jobs/new", icon: Cog },
  { label: "Add product", href: "/inventory/products/new", icon: Boxes },
  { label: "Add customer", href: "/customers/new", icon: UserPlus },
];

export function AppHeader() {
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
      if (e.key === "F2") {
        e.preventDefault();
        router.push("/sales/new");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  return (
    <header className="no-print sticky top-0 z-20 flex h-16 shrink-0 items-center gap-2 border-b border-border/70 bg-background/85 px-3 backdrop-blur-md supports-[backdrop-filter]:bg-background/70 md:px-6 xl:px-8">
      <SidebarTrigger className="-ms-1" />
      <Separator orientation="vertical" className="me-1 h-5" />
      <Button
        variant="outline"
        className="h-10 w-full min-w-0 max-w-md shrink justify-start gap-2.5 rounded-xl border-border/80 bg-card px-3.5 font-normal text-muted-foreground shadow-xs hover:bg-card hover:text-foreground/80"
        onClick={() => setSearchOpen(true)}
        aria-label="Search products, customers, invoices and pages"
      >
        <Search className="size-4" />
        <span className="truncate">Search products, customers, invoices…</span>
        <kbd className="pointer-events-none ms-auto hidden h-5 items-center rounded-md border bg-card px-1.5 font-mono text-[10px] font-medium text-muted-foreground shadow-xs lg:inline-flex">Ctrl K</kbd>
      </Button>
      <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />

      <div className="ms-auto flex items-center gap-1.5">
        <div className="hidden items-center gap-1.5 px-2 text-xs text-muted-foreground lg:flex" title="Today's date on this computer (Asia/Karachi)">
          <CalendarDays className="size-3.5" />
          <Suspense fallback={<span className="w-24" />}>
            <CurrentDate />
          </Suspense>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="h-10 gap-1.5 rounded-xl px-4">
              <Plus className="size-4" />
              <span className="hidden sm:inline">Quick actions</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel>Create</DropdownMenuLabel>
            <DropdownMenuGroup>
              {QUICK_ACTIONS.map((a) => (
                <DropdownMenuItem key={a.href} asChild>
                  <Link href={a.href}>
                    <a.icon />
                    {a.label}
                    {a.shortcut && <DropdownMenuShortcut>{a.shortcut}</DropdownMenuShortcut>}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <Notifications />
        <UserMenu />
      </div>
    </header>
  );
}

/** Real current date from the user's computer, rendered only in the browser. */
function CurrentDate() {
  use(browser("Shows the current date from the user's clock"));
  const text = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Karachi" }).format(new Date());
  return <span className="num">{text}</span>;
}

function GlobalSearch({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const { state } = useData();
  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };
  const recentInvoices = useMemo(() => [...state.salesInvoices].reverse().slice(0, 300), [state.salesInvoices]);
  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Search" description="Search pages, products, customers, suppliers and invoices">
      <CommandInput placeholder="Type a product, customer, invoice number or page…" />
      <CommandList className="max-h-[420px]">
        <CommandEmpty>No results. Try a SKU, phone number or invoice number.</CommandEmpty>
        <CommandGroup heading="Pages">
          {NAV_LINKS.map((l) => (
            <CommandItem key={l.href} value={`page ${l.section} ${l.title}`} onSelect={() => go(l.href)}>
              <FileText />
              {l.section === l.title ? l.title : `${l.section} › ${l.title}`}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Products">
          {state.products
            .filter((p) => p.kind === "STOCK")
            .map((p) => (
              <CommandItem key={p.id} value={`product ${p.sku} ${p.name} ${p.barcode}`} onSelect={() => go(`/inventory/products/${p.id}`)}>
                <Boxes />
                <span className="truncate">{p.name}</span>
                <CommandShortcut>{p.sku}</CommandShortcut>
              </CommandItem>
            ))}
        </CommandGroup>
        <CommandGroup heading="Customers">
          {state.customers.map((c) => (
            <CommandItem key={c.id} value={`customer ${c.code} ${c.businessName} ${c.name} ${c.phone}`} onSelect={() => go(`/customers/${c.id}`)}>
              <Users />
              <span className="truncate">{c.isWalkIn ? c.name : `${c.businessName} — ${c.name}`}</span>
              <CommandShortcut>{c.phone || c.code}</CommandShortcut>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Suppliers">
          {state.suppliers.map((s) => (
            <CommandItem key={s.id} value={`supplier ${s.code} ${s.businessName} ${s.phone}`} onSelect={() => go(`/suppliers/${s.id}`)}>
              <PackagePlus />
              {s.businessName}
              <CommandShortcut>{s.code}</CommandShortcut>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Recent invoices">
          {recentInvoices.map((i) => (
            <CommandItem key={i.id} value={`invoice ${i.number} ${i.customerName}`} onSelect={() => go(`/sales/invoices/${i.id}`)}>
              <Receipt />
              <span className="truncate">
                {i.number} · {i.customerName}
              </span>
              <CommandShortcut>{formatDate(i.date)}</CommandShortcut>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}

function Notifications() {
  const { state, derived } = useData();
  const items = useMemo(() => {
    const out: Array<{ id: string; icon: typeof Bell; title: string; detail: string; href: string; tone: "warning" | "info" | "danger" }> = [];
    const low = state.products.filter((p) => p.kind === "STOCK" && (derived.stock.get(p.id)?.qty ?? 0) <= p.minStock);
    if (low.length) out.push({ id: "low", icon: Boxes, title: `${low.length} products at or below minimum stock`, detail: low.slice(0, 3).map((p) => p.name).join(", "), href: "/inventory/low-stock", tone: "warning" });
    const pending = state.adjustments.filter((a) => a.status === "PENDING_APPROVAL");
    if (pending.length) out.push({ id: "adj", icon: ClipboardCheck, title: `${pending.length} stock adjustments awaiting approval`, detail: pending.map((a) => a.number).join(", "), href: "/inventory/adjustments", tone: "info" });
    let overdue = 0;
    let overdueAmount = 0;
    for (const [, pos] of derived.receivables.byCustomer) {
      const amt = pos.aging.d61_90 + pos.aging.over90;
      if (amt > 0) {
        overdue++;
        overdueAmount += amt;
      }
    }
    if (overdue) out.push({ id: "overdue", icon: Users, title: `${overdue} customers with balances over 60 days`, detail: `${formatMoney(overdueAmount, { decimals: 0 })} overdue`, href: "/customers/outstanding", tone: "danger" });
    const upcoming = state.maintenance.filter((m) => m.status === "SCHEDULED" && daysBetween(DEMO_TODAY, m.date) <= 10);
    if (upcoming.length) out.push({ id: "mt", icon: Wrench, title: `${upcoming.length} machine maintenance tasks due soon`, detail: upcoming.map((m) => `${derived.machineById.get(m.machineId)?.code} on ${formatDate(m.date)}`).join(", "), href: "/machines/maintenance", tone: "info" });
    return out;
  }, [state, derived]);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon" className="relative size-10 rounded-xl" aria-label={`Notifications (${items.length})`}>
          <Bell className="size-[18px]" />
          {items.length > 0 && <span className="absolute -end-1 -top-1 flex size-[18px] items-center justify-center rounded-full bg-destructive text-[10px] font-semibold text-white ring-2 ring-background">{items.length}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[360px] p-0">
        <div className="border-b px-4 py-3">
          <div className="text-sm font-semibold">Notifications</div>
          <div className="text-xs text-muted-foreground">Calculated from current demo data</div>
        </div>
        <ul className="max-h-[360px] divide-y overflow-y-auto">
          {items.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">You&apos;re all caught up.</li>}
          {items.map((n) => (
            <li key={n.id}>
              <Link href={n.href} className="flex gap-3 px-4 py-3 transition-colors hover:bg-muted/60">
                <span className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md ${n.tone === "danger" ? "bg-destructive/10 text-destructive" : n.tone === "warning" ? "bg-warning/15 text-warning" : "bg-info/10 text-info"}`}>
                  <n.icon className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium leading-snug">{n.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{n.detail}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function UserMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-11 gap-2.5 rounded-xl px-1.5 hover:bg-card" aria-label="User menu">
          <span className="flex size-9 items-center justify-center rounded-full bg-linear-to-br from-[oklch(0.65_0.15_290)] to-primary text-xs font-semibold text-primary-foreground shadow-xs ring-2 ring-card">OW</span>
          <span className="hidden text-start leading-tight md:block">
            <span className="block text-xs font-medium">Owner (demo)</span>
            <span className="block text-[11px] text-muted-foreground">Owner role</span>
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <div className="text-sm font-medium">Owner (demo)</div>
          <div className="text-xs text-muted-foreground">Signed in as a demo user</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/employees/emp-1">
            <Users />
            My profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings/preferences">
            <Settings />
            Account settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => toast.info("Sign-in and sign-out arrive with the backend (secure sessions, 2FA).")}>
          <LogOut />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
