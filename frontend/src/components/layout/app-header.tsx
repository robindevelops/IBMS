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
  HandCoins,
  LogOut,
  PackagePlus,
  Plus,
  Receipt,
  Search,
  UserPlus,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Command,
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
import { useCan, useSession } from "@/lib/api/session";
import { useApi } from "@/lib/api/use-api";
import { rs } from "@/lib/api/money";
import type { BillListItem, CustomerListItem } from "@/lib/api/types";
import { DEMO_TODAY, daysBetween } from "@/lib/domain/dates";
import { formatDate, formatMoney } from "@/lib/domain/format";
import { NAV_LINKS } from "./nav-config";

const QUICK_ACTIONS = [
  { label: "New bill", href: "/bills/new", icon: Receipt },
  { label: "Find a bill", href: "/bills", icon: FileText },
  { label: "Who owes us", href: "/customers/outstanding", icon: Users },
  { label: "Payments received", href: "/sales/payments", icon: HandCoins },
  { label: "Add customer", href: "/customers/new", icon: UserPlus },
  { label: "Add expense", href: "/expenses/new", icon: Wallet },
];

/** Trading entry screens: kept working, but outside the current record-book focus. */
const OTHER_ACTIONS = [
  { label: "New sale", href: "/sales/new", icon: Receipt, shortcut: "F2" },
  { label: "New purchase", href: "/purchases/new", icon: PackagePlus },
  { label: "New machine job", href: "/machines/jobs/new", icon: Cog },
  { label: "Add product", href: "/inventory/products/new", icon: Boxes },
];

export function AppHeader() {
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);
  const canBill = useCan("bills.create");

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
        aria-label="Search customers, bills and pages"
      >
        <Search className="size-4" />
        <span className="truncate">Search customers, bills…</span>
        <kbd className="pointer-events-none ms-auto hidden h-5 items-center rounded-md border bg-card px-1.5 font-mono text-[10px] font-medium text-muted-foreground shadow-xs lg:inline-flex">Ctrl K</kbd>
      </Button>
      <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />

      <div className="ms-auto flex items-center gap-1.5">
        <div className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap px-2 text-xs text-muted-foreground xl:flex" title="Today's date on this computer (Asia/Karachi)">
          <CalendarDays className="size-3.5" />
          <Suspense fallback={<span className="w-24" />}>
            <CurrentDate />
          </Suspense>
        </div>
        {canBill && (
          <Button asChild className="h-10 gap-1.5 rounded-xl px-4" title="Record a new bill">
            <Link href="/bills/new">
              <FileText className="size-4" />
              <span>New bill</span>
            </Link>
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="h-10 gap-1.5 rounded-xl border-border/80 bg-card px-3 shadow-xs" aria-label="Quick actions">
              <Plus className="size-4" />
              <span className="hidden lg:inline">Quick actions</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel>Records</DropdownMenuLabel>
            <DropdownMenuGroup>
              {QUICK_ACTIONS.map((a) => (
                <DropdownMenuItem key={a.href} asChild>
                  <Link href={a.href}>
                    <a.icon />
                    {a.label}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Other modules</DropdownMenuLabel>
            <DropdownMenuGroup>
              {OTHER_ACTIONS.map((a) => (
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
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);
  const q = debounced.length >= 2 ? encodeURIComponent(debounced) : null;
  const customers = useApi<{ customers: CustomerListItem[] }>(open && q ? `/customers?q=${q}&limit=8` : null);
  const bills = useApi<{ bills: BillListItem[] }>(open && q ? `/bills?q=${q}&limit=8` : null);
  // Results arrive after typing, so highlight the first one ourselves: Enter then opens it.
  const firstCustomer = customers.data?.customers[0];
  const firstBill = bills.data?.bills[0];
  const firstValue = firstCustomer ? `customer ${firstCustomer.id} ${query}` : firstBill ? `bill ${firstBill.id} ${query}` : "";
  const [picked, setPicked] = useState("");
  const resultValues = [
    ...(customers.data?.customers ?? []).map((c) => `customer ${c.id} ${query}`),
    ...(bills.data?.bills ?? []).map((b) => `bill ${b.id} ${query}`),
  ];
  // Keep what the user moved to with the arrow keys; otherwise the first result.
  const selected = picked && (resultValues.includes(picked) || picked.startsWith("page ")) ? picked : firstValue || picked;
  const go = (href: string) => {
    onOpenChange(false);
    setQuery("");
    router.push(href);
  };
  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Search" description="Search customers, bills and pages">
      {/* The dialog only provides the frame; cmdk's parts must sit inside <Command> or the page crashes on open. */}
      <Command value={selected} onValueChange={setPicked}>
      <CommandInput placeholder="Type a customer name, phone, bill or book number…" value={query} onValueChange={setQuery} />
      <CommandList className="max-h-[420px]">
        <CommandEmpty>{q && (customers.loading || bills.loading) ? "Searching…" : "No results. Try a name, phone number or bill number."}</CommandEmpty>
        {(customers.data?.customers.length ?? 0) > 0 && (
          <CommandGroup heading="Customers">
            {customers.data!.customers.map((c) => (
              <CommandItem key={c.id} value={`customer ${c.id} ${query}`} onSelect={() => go(`/customers/${c.id}`)}>
                <Users />
                <span className="truncate">{c.businessName ? `${c.businessName} — ${c.name}` : c.name}</span>
                <CommandShortcut>{formatMoney(rs(c.balance), { decimals: 0 })}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {(bills.data?.bills.length ?? 0) > 0 && (
          <CommandGroup heading="Bills">
            {bills.data!.bills.map((b) => (
              <CommandItem key={b.id} value={`bill ${b.id} ${query}`} onSelect={() => go(`/bills/${b.id}`)}>
                <Receipt />
                <span className="truncate">
                  {b.number}{b.bookRef ? ` (book ${b.bookRef})` : ""} · {b.customerName}
                </span>
                <CommandShortcut>{formatDate(b.date)}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandSeparator />
        <CommandGroup heading="Pages">
          {NAV_LINKS.map((l) => (
            <CommandItem key={l.href} value={`page ${l.section} ${l.title}`} onSelect={() => go(l.href)}>
              <FileText />
              {l.section === l.title ? l.title : `${l.section} › ${l.title}`}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
      </Command>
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
          <div className="text-xs text-muted-foreground">From the sample modules (stock, machines), not your real records</div>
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
  const { session, logout } = useSession();
  if (session.status !== "signed-in") return null;
  const user = session.user;
  const initials = user.fullName.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const role = user.roles.map((r) => ROLE_LABELS[r] ?? r).join(", ");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-11 gap-2.5 rounded-xl px-1.5 hover:bg-card" aria-label="User menu">
          <span className="flex size-9 items-center justify-center rounded-full bg-linear-to-br from-[oklch(0.65_0.15_290)] to-primary text-xs font-semibold text-primary-foreground shadow-xs ring-2 ring-card">{initials}</span>
          <span className="hidden text-start leading-tight md:block">
            <span className="block text-xs font-medium">{user.fullName}</span>
            <span className="block text-[11px] text-muted-foreground">{role}</span>
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <div className="text-sm font-medium">{user.fullName}</div>
          <div className="text-xs text-muted-foreground">Signed in as {user.username}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            void logout().then(() => toast.success("Signed out"));
          }}
        >
          <LogOut />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const ROLE_LABELS: Record<string, string> = { OWNER: "Owner", ADMIN: "Administrator", ACCOUNTANT: "Accountant", SALES: "Counter / salesman" };
