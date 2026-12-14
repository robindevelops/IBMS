"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, use, useEffect, useState } from "react";
import { browser } from "react-dom";
import { ArrowUpRight, CalendarDays, FileText, HandCoins, HandHeart, LogOut, NotebookPen, Plus, Receipt, ReceiptText, Search, UserPlus, Users } from "lucide-react";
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useCan, useSession } from "@/lib/api/session";
import { useApi } from "@/lib/api/use-api";
import { rs } from "@/lib/api/money";
import type { BillListItem, CustomerListItem } from "@/lib/api/types";
import { formatDate, formatMoney } from "@/lib/domain/format";
import { ThemeMenuItem, ThemeToggle } from "./theme-toggle";
import { MoneyOutDialog } from "@/features/record-book/daybook";
import { todayPK } from "@/features/record-book/common";
import { RecordPaymentDialog } from "@/features/record-book/payments";
import { NAV_LINKS } from "./nav-config";

const QUICK_ACTIONS = [
  { label: "New bill", href: "/bills/new", icon: Receipt },
  { label: "Find a bill", href: "/bills", icon: FileText },
  { label: "Who owes us", href: "/customers/outstanding", icon: Users },
  { label: "Payments received", href: "/sales/payments", icon: HandCoins },
  { label: "Add customer", href: "/customers/new", icon: UserPlus },
  { label: "Daily Cash Book", href: "/daybook", icon: NotebookPen },
  { label: "Staff advances & Eidi", href: "/staff", icon: HandHeart },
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
      if (e.key === "F2" && canBill) {
        e.preventDefault();
        router.push("/bills/new");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, canBill]);

  return (
    <header className="no-print sticky top-0 z-20 flex h-16 shrink-0 items-center gap-1.5 border-b border-border/80 bg-card/90 px-3 shadow-[0_1px_0_0_oklch(0.25_0.02_286/0.02)] backdrop-blur-md supports-[backdrop-filter]:bg-card/80 md:px-6 xl:px-8">
      <SidebarTrigger className="-ms-1" />
      <Separator orientation="vertical" className="me-1 h-5" />
      <Button
        variant="outline"
        className="h-10 w-10 min-w-0 max-w-md shrink-0 justify-center gap-2.5 rounded-xl border-border/80 bg-card px-0 font-normal sm:w-full sm:shrink sm:justify-start sm:px-3.5 lg:min-w-[180px] text-muted-foreground shadow-xs hover:bg-card hover:text-foreground/80"
        onClick={() => setSearchOpen(true)}
        aria-label="Search customers, bills and pages"
      >
        <Search className="size-4" />
        <span className="hidden truncate sm:inline">Search customers, bills…</span>
        <kbd className="pointer-events-none ms-auto hidden h-5 items-center rounded-md border bg-card px-1.5 font-mono text-[10px] font-medium text-muted-foreground shadow-xs lg:inline-flex">Ctrl K</kbd>
      </Button>
      <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />

      <div className="ms-auto flex shrink-0 items-center gap-1.5">
        <div className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap px-2 text-xs text-muted-foreground min-[1850px]:flex" title="Today's date on this computer (Asia/Karachi)">
          <CalendarDays className="size-3.5" />
          <Suspense fallback={<span className="w-24" />}>
            <CurrentDate />
          </Suspense>
        </div>
        {canBill && (
          <Button asChild className="h-10 gap-1.5 rounded-xl px-3 sm:px-4" title="Record a new bill">
            <Link href="/bills/new">
              <FileText className="size-4" />
              <span>New bill</span>
            </Link>
          </Button>
        )}
        <QuickButtons />
        <ThemeToggle />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="h-10 gap-1.5 rounded-xl border-border/80 bg-card px-3 shadow-xs" aria-label="Quick actions" title="More shortcuts">
              <Plus className="size-4" />
              <span className="hidden min-[1700px]:inline">More</span>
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
          </DropdownMenuContent>
        </DropdownMenu>
        <UserMenu />
      </div>
    </header>
  );
}

/** One-tap shortcuts for the jobs done many times a day. Labels show on wide screens, icons otherwise. */
function QuickButtons() {
  const canPay = useCan("payments.create");
  const canMoneyOut = useCan("daybook.create");
  const canCashBook = useCan("daybook.view");
  const canCustomers = useCan("customers.view");
  const canBills = useCan("bills.view");
  const cls = "h-10 gap-1.5 rounded-xl border-border/80 bg-card px-3 shadow-xs";
  const label = "hidden min-[1700px]:inline";
  return (
    <>
      {canBills && (
        <Button asChild variant="outline" className={`hidden md:inline-flex ${cls}`} title="Check all bills">
          <Link href="/bills" aria-label="Bills">
            <ReceiptText className="size-4 text-primary" />
            <span className="hidden xl:inline">Bills</span>
          </Link>
        </Button>
      )}
      {canPay && (
        <RecordPaymentDialog
          trigger={
            <Button variant="outline" className={`hidden sm:inline-flex ${cls}`} title="Receive a payment from a customer" aria-label="Receive payment">
              <HandCoins className="size-4 text-emerald-600" />
              <span className={label}>Receive payment</span>
            </Button>
          }
        />
      )}
      {canMoneyOut && (
        <MoneyOutDialog
          date={todayPK()}
          trigger={
            <Button variant="outline" className={`hidden sm:inline-flex ${cls}`} title="Record money taken out: expense, owner cash or transfer" aria-label="Money out">
              <ArrowUpRight className="size-4 text-rose-600" />
              <span className={label}>Money out</span>
            </Button>
          }
        />
      )}
      {canCashBook && (
        <Button asChild variant="outline" className={`hidden lg:inline-flex ${cls}`} title="Open today's Daily Cash Book">
          <Link href="/daybook" aria-label="Daily Cash Book">
            <NotebookPen className="size-4" />
            <span className={label}>Cash book</span>
          </Link>
        </Button>
      )}
      {canCustomers && (
        <Button asChild variant="outline" className={`hidden lg:inline-flex ${cls}`} title="Customers who owe money">
          <Link href="/customers/outstanding" aria-label="Who owes us">
            <Users className="size-4" />
            <span className={label}>Who owes us</span>
          </Link>
        </Button>
      )}
    </>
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
          <span className="hidden text-start leading-tight 2xl:block">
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
        <ThemeMenuItem />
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
