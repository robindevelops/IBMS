"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { ImageUp, RotateCcw, Save, ShieldAlert, ShieldCheck, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { DataTable, type Column } from "@/components/shared/data-table";
import { Field } from "@/components/shared/form-field";
import { FutureFeatureButton, InfoNote, SectionCard } from "@/components/shared/misc";
import { NumberInput } from "@/components/shared/number-input";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { PermissionMatrix, RolesView } from "@/features/employees/employee-views";
import { useData } from "@/lib/data/store";
import { formatDate, formatMoney } from "@/lib/domain/format";
import type { BusinessSettings, Employee } from "@/types/domain";

const crumbs = (label: string) => [{ label: "Settings", href: "/settings" }, { label }];

/** Marks a setting that is stored but not yet used by any screen (honest about scope). */
function NotWired() {
  return <StatusBadge tone="neutral" label="Stored only — applied when backend is connected" className="ms-2 align-middle" />;
}

/** Local draft of the settings, saved as one change. */
function useSettingsDraft() {
  const { state, actions } = useData();
  const [draft, setDraft] = useState<BusinessSettings>(state.settings);
  const set = <K extends keyof BusinessSettings>(k: K, v: BusinessSettings[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const changed = (Object.keys(draft) as Array<keyof BusinessSettings>).filter((k) => draft[k] !== state.settings[k]);
  const save = () => {
    const patch = Object.fromEntries(changed.map((k) => [k, draft[k]])) as Partial<BusinessSettings>;
    actions.updateSettings(patch);
    toast.success("Settings saved (demo)", { description: "Applied in this browser session only; they reset when the page reloads." });
  };
  return { draft, set, changed, save, reset: () => setDraft(state.settings) };
}

function SaveBar({ dirty, onSave, onReset }: { dirty: boolean; onSave: () => void; onReset: () => void }) {
  return (
    <div className="sticky bottom-0 z-10 mt-4 flex items-center justify-end gap-2 border-t bg-background/95 py-3 backdrop-blur">
      {dirty && <span className="me-auto text-xs text-muted-foreground">You have unsaved changes.</span>}
      <Button variant="outline" disabled={!dirty} onClick={onReset}><RotateCcw /> Discard</Button>
      <Button disabled={!dirty} onClick={onSave}><Save /> Save changes</Button>
    </div>
  );
}

function ToggleRow({ label, description, checked, onChange, disabled, extra }: { label: string; description: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; extra?: ReactNode }) {
  return (
    <label className="flex items-start justify-between gap-4 py-3">
      <span>
        <span className="text-sm font-medium">{label}{extra}</span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Business profile                                                   */
/* ------------------------------------------------------------------ */

const profileSchema = z.object({
  businessName: z.string().trim().min(3, "Enter the business name").max(80),
  tagline: z.string().trim().max(120),
  address: z.string().trim().min(5, "Enter the address printed on invoices").max(200),
  city: z.string().trim().min(2, "Enter the city").max(40),
  phones: z.string().trim().min(7, "Enter at least one phone number").max(80),
  email: z.string().trim().refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email or leave empty"),
  ntn: z.string().trim().refine((v) => v === "" || /^\d{7}-?\d$/.test(v), "NTN is 7 digits + check digit (1234567-8), or leave empty"),
  strn: z.string().trim().refine((v) => v === "" || /^\d{13}$/.test(v.replace(/-/g, "")), "STRN is 13 digits, or leave empty"),
});
type ProfileValues = z.infer<typeof profileSchema>;

export function BusinessProfileView() {
  const { state, actions } = useData();
  const s = state.settings;
  const form = useForm<ProfileValues>({ resolver: zodResolver(profileSchema), mode: "onTouched", defaultValues: { businessName: s.businessName, tagline: s.tagline, address: s.address, city: s.city, phones: s.phones, email: s.email, ntn: s.ntn, strn: s.strn } });
  const { register, handleSubmit, formState, reset } = form;
  const e = formState.errors;
  const onSubmit = handleSubmit((v) => {
    actions.updateSettings(v);
    reset(v);
    toast.success("Business profile saved (demo)", { description: "Printed invoices use the new details in this browser session." });
  });
  return (
    <>
      <PageHeader title="Business Profile" breadcrumbs={crumbs("Business Profile")} description="Shown on printed invoices, statements and reports." />
      <form onSubmit={onSubmit} noValidate>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <SectionCard title="Business" className="lg:col-span-2">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Business name" htmlFor="bp-name" required error={e.businessName?.message} className="sm:col-span-2"><Input id="bp-name" {...register("businessName")} /></Field>
              <Field label="Tagline" htmlFor="bp-tag" error={e.tagline?.message} className="sm:col-span-2"><Input id="bp-tag" {...register("tagline")} /></Field>
              <Field label="Address" htmlFor="bp-addr" required error={e.address?.message} className="sm:col-span-2"><Textarea id="bp-addr" rows={2} {...register("address")} /></Field>
              <Field label="City" htmlFor="bp-city" required error={e.city?.message}><Input id="bp-city" {...register("city")} /></Field>
              <Field label="Phone numbers" htmlFor="bp-phone" required error={e.phones?.message} hint="Separate several with commas"><Input id="bp-phone" {...register("phones")} /></Field>
              <Field label="Email" htmlFor="bp-email" error={e.email?.message}><Input id="bp-email" type="email" {...register("email")} /></Field>
            </div>
          </SectionCard>
          <div className="space-y-4">
            <SectionCard title="Logo">
              <div className="mb-3 flex h-24 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">No logo uploaded</div>
              <FutureFeatureButton feature="Logo upload"><ImageUp /> Upload logo</FutureFeatureButton>
            </SectionCard>
            <SectionCard title="Tax registration">
              <div className="space-y-3">
                <Field label="NTN" htmlFor="bp-ntn" error={e.ntn?.message}><Input id="bp-ntn" placeholder="Leave empty if not available" {...register("ntn")} /></Field>
                <Field label="STRN (sales tax)" htmlFor="bp-strn" error={e.strn?.message}><Input id="bp-strn" placeholder="Leave empty if not registered" {...register("strn")} /></Field>
                <p className="text-xs text-muted-foreground">Entered as given by the owner; the system does not verify them with FBR.</p>
              </div>
            </SectionCard>
          </div>
        </div>
        <SaveBar dirty={formState.isDirty} onSave={onSubmit} onReset={() => reset()} />
      </form>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Invoice                                                            */
/* ------------------------------------------------------------------ */

export function InvoiceSettingsView() {
  const { draft, set, changed, save, reset } = useSettingsDraft();
  const prefixError = /^[A-Z]{1,4}$/.test(draft.invoicePrefix) ? undefined : "1–4 capital letters";
  return (
    <>
      <PageHeader title="Invoice Settings" breadcrumbs={crumbs("Invoice Settings")} description="What printed sales invoices show." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SectionCard title="Content">
          <div className="space-y-3">
            <Field label="Invoice number prefix" htmlFor="is-prefix" error={prefixError} hint={<>Next number looks like {draft.invoicePrefix}-2026-000906<NotWired /></>}>
              <Input id="is-prefix" value={draft.invoicePrefix} maxLength={4} onChange={(e) => set("invoicePrefix", e.target.value.toUpperCase())} className="w-32" />
            </Field>
            <Field label="Terms printed on the invoice" htmlFor="is-terms"><Textarea id="is-terms" rows={3} value={draft.invoiceTerms} onChange={(e) => set("invoiceTerms", e.target.value)} maxLength={400} /></Field>
            <Field label="Footer message" htmlFor="is-footer"><Input id="is-footer" value={draft.invoiceFooter} onChange={(e) => set("invoiceFooter", e.target.value)} maxLength={120} /></Field>
            <ToggleRow label="Show previous khata balance" description="Prints previous balance and total balance below the invoice total, like a khata slip." checked={draft.showPreviousBalance} onChange={(v) => set("showPreviousBalance", v)} />
            <Field label="Default print format" htmlFor="is-format">
              <Select value={draft.defaultPrintFormat} onValueChange={(v) => set("defaultPrintFormat", v as BusinessSettings["defaultPrintFormat"])}>
                <SelectTrigger id="is-format" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="A4">A4 page</SelectItem>
                  <SelectItem value="THERMAL_80">80 mm thermal receipt (layout not built yet)</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
        </SectionCard>
        <SectionCard title="Preview" description="Footer of a printed invoice">
          <div className="rounded-md border bg-white p-4 text-xs text-neutral-800 shadow-inner">
            <div className="flex justify-between border-b pb-2"><span className="font-semibold">Grand total (Rs)</span><span className="num font-semibold">21,600.00</span></div>
            {draft.showPreviousBalance && (
              <div className="space-y-0.5 border-b py-2">
                <div className="flex justify-between"><span>Previous balance</span><span className="num">48,934.19</span></div>
                <div className="flex justify-between font-semibold"><span>Total khata balance</span><span className="num">70,534.19</span></div>
              </div>
            )}
            <p className="pt-2 text-[11px] text-neutral-600">{draft.invoiceTerms}</p>
            <div className="mt-6 flex justify-between text-[11px] text-neutral-500"><span>Customer signature</span><span>Authorised signature</span></div>
            <p className="mt-3 text-center text-[11px]">{draft.invoiceFooter}</p>
          </div>
          <Link href="/sales/invoices" className="mt-3 inline-block text-xs text-primary hover:underline">Open an invoice to see the full print layout →</Link>
        </SectionCard>
      </div>
      <SaveBar dirty={changed.length > 0 && !prefixError} onSave={save} onReset={reset} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Currency                                                           */
/* ------------------------------------------------------------------ */

export function CurrencySettingsView() {
  const { draft, set, changed, save, reset } = useSettingsDraft();
  const sample = 12_345_678.5;
  return (
    <>
      <PageHeader title="Currency" breadcrumbs={crumbs("Currency")} description="Pakistani Rupee (PKR) is the only currency. These options change how amounts are shown." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SectionCard title="Display">
          <div className="space-y-3">
            <Field label="Symbol" htmlFor="cur-symbol">
              <Select value={draft.currencySymbol} onValueChange={(v) => set("currencySymbol", v)}>
                <SelectTrigger id="cur-symbol" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Rs">Rs</SelectItem>
                  <SelectItem value="PKR">PKR</SelectItem>
                  <SelectItem value="₨">₨</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Digit grouping" htmlFor="cur-group">
              <Select value={draft.numberGrouping} onValueChange={(v) => set("numberGrouping", v as BusinessSettings["numberGrouping"])}>
                <SelectTrigger id="cur-group" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="INTERNATIONAL">International — 12,345,678</SelectItem>
                  <SelectItem value="LAKH">Lakh / crore — 1,23,45,678</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Decimal places" htmlFor="cur-dec" hint="Amounts are always stored to 2 decimals (paisa); this only changes display.">
              <Select value={String(draft.decimalPlaces)} onValueChange={(v) => set("decimalPlaces", Number(v))}>
                <SelectTrigger id="cur-dec" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">0 — Rs 1,250</SelectItem>
                  <SelectItem value="2">2 — Rs 1,250.50</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
        </SectionCard>
        <SectionCard title="Preview">
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Large amount</span><span className="num font-medium">{formatMoney(sample, { decimals: draft.decimalPlaces, grouping: draft.numberGrouping, symbol: draft.currencySymbol })}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Negative</span><span className="num font-medium text-destructive">{formatMoney(-45_250, { decimals: draft.decimalPlaces, grouping: draft.numberGrouping, symbol: draft.currencySymbol })}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Small</span><span className="num font-medium">{formatMoney(85.5, { decimals: draft.decimalPlaces, grouping: draft.numberGrouping, symbol: draft.currencySymbol })}</span></div>
          </div>
          <InfoNote className="mt-4">Applies across the app as soon as you save (this session only).</InfoNote>
        </SectionCard>
      </div>
      <SaveBar dirty={changed.length > 0} onSave={save} onReset={reset} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Tax                                                                */
/* ------------------------------------------------------------------ */

export function TaxSettingsView() {
  const { draft, set, changed, save, reset } = useSettingsDraft();
  const rateError = draft.defaultTaxRate < 0 || draft.defaultTaxRate > 30 ? "Enter a rate between 0 and 30%" : undefined;
  return (
    <>
      <PageHeader title="Tax" breadcrumbs={crumbs("Tax")} description="Sales tax options for invoices." />
      <InfoNote tone="warning" className="mb-4">
        <strong>Not an FBR-compliant system.</strong> Tax registration status, applicable rates (federal and Punjab), POS integration and invoice format requirements have not been confirmed with the business or its tax adviser. Until they are, tax fields are a simple percentage and the system makes no compliance claim.
      </InfoNote>
      <SectionCard title="Sales tax" className="max-w-2xl">
        <div className="divide-y">
          <ToggleRow label="Business is registered for sales tax" description="When off, invoices carry no tax and the tax column is hidden on new sales." checked={draft.salesTaxRegistered} onChange={(v) => set("salesTaxRegistered", v)} />
          <div className="py-3">
            <Field label="Default tax rate (%)" htmlFor="tax-rate" error={rateError} hint="Pre-filled on new invoice lines; can be changed per line.">
              <NumberInput id="tax-rate" value={draft.defaultTaxRate} onValueChange={(v) => set("defaultTaxRate", v)} decimals={2} disabled={!draft.salesTaxRegistered} className="w-32" />
            </Field>
          </div>
          <ToggleRow label="Prices include tax" description="Treat entered prices as tax-inclusive." checked={draft.pricesIncludeTax} onChange={(v) => set("pricesIncludeTax", v)} disabled={!draft.salesTaxRegistered} extra={<NotWired />} />
        </div>
      </SectionCard>
      <SaveBar dirty={changed.length > 0 && !rateError} onSave={save} onReset={reset} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Users                                                              */
/* ------------------------------------------------------------------ */

export function UsersSettingsView() {
  const { state, derived, actions } = useData();
  const users = state.employees.filter((e) => e.userAccount);
  const columns: Column<Employee>[] = [
    { id: "username", header: "Username", cell: (e) => <span className="font-medium">{e.userAccount!.username}</span>, sortValue: (e) => e.userAccount!.username },
    { id: "name", header: "Employee", cell: (e) => <Link href={`/employees/${e.id}`} className="hover:text-primary hover:underline">{e.name}</Link>, sortValue: (e) => e.name, exportValue: (e) => e.name },
    {
      id: "role",
      header: "Role",
      cell: (e) =>
        derived.roleById.get(e.userAccount!.roleId)?.code === "OWNER" ? (
          <span className="text-sm">Owner</span>
        ) : (
          <Select
            value={e.userAccount!.roleId}
            onValueChange={(roleId) => {
              actions.updateEmployee(e.id, { userAccount: { ...e.userAccount!, roleId } });
              toast.success(`${e.name} is now ${derived.roleById.get(roleId)?.name} (demo)`, { description: "Saved in this browser session only." });
            }}
          >
            <SelectTrigger className="h-8 w-[180px]" aria-label={`Role for ${e.name}`} onClick={(ev) => ev.stopPropagation()}><SelectValue /></SelectTrigger>
            <SelectContent>{state.roles.filter((r) => r.code !== "OWNER").map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent>
          </Select>
        ),
      exportValue: (e) => derived.roleById.get(e.userAccount!.roleId)?.name ?? "",
    },
    { id: "2fa", header: "2-step", cell: (e) => (e.userAccount!.twoFactor ? <ShieldCheck className="size-4 text-success" aria-label="On" /> : <ShieldAlert className="size-4 text-[oklch(0.5_0.12_60)]" aria-label="Off" />), exportValue: (e) => (e.userAccount!.twoFactor ? "On" : "Off"), align: "center", hideBelow: "sm" },
    { id: "last", header: "Last sign-in", cell: (e) => <span className="text-xs">{e.userAccount!.lastLogin ? formatDate(e.userAccount!.lastLogin) : "Never"}</span>, sortValue: (e) => e.userAccount!.lastLogin ?? "", hideBelow: "md" },
    { id: "status", header: "Status", cell: (e) => <StatusBadge status={e.status === "LEFT" ? "INACTIVE" : e.status} label={e.status === "LEFT" ? "Disabled (left)" : undefined} />, sortValue: (e) => e.status },
  ];
  return (
    <>
      <PageHeader title="Users" breadcrumbs={crumbs("Users")} description="Employees who can sign in. Every user is an employee record." actions={<Button asChild><Link href="/employees/new"><UserPlus /> Add user</Link></Button>} />
      <InfoNote className="mb-4">Sign-in, passwords, 2-step verification and session control need the backend. In this demo everyone is shown as signed in as the Owner.</InfoNote>
      <DataTable data={users} columns={columns} getRowId={(e) => e.id} searchText={(e) => `${e.userAccount!.username} ${e.name}`} defaultSort={{ id: "username" }} exportFileName="users" />
    </>
  );
}

export function RolesSettingsView() {
  return (
    <>
      <RolesView crumbs={crumbs("Roles")} />
      <h2 className="mt-8 mb-3 text-base font-semibold">Permission matrix</h2>
      <PermissionMatrix />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Notifications                                                      */
/* ------------------------------------------------------------------ */

export function NotificationSettingsView() {
  const { draft, set, changed, save, reset } = useSettingsDraft();
  return (
    <>
      <PageHeader title="Notifications" breadcrumbs={crumbs("Notifications")} description="Alerts shown in the bell menu." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Alerts" className="lg:col-span-2">
          <div className="divide-y">
            <ToggleRow label="Low stock" description="When a product falls to or below its minimum level." checked={draft.lowStockAlerts} onChange={(v) => set("lowStockAlerts", v)} extra={<NotWired />} />
            <ToggleRow label="Cheques due" description="Post-dated cheques due for deposit in the next 3 days." checked={draft.chequeDueAlerts} onChange={(v) => set("chequeDueAlerts", v)} extra={<NotWired />} />
            <ToggleRow label="Approvals waiting" description="Stock adjustments and other requests that need your approval." checked={draft.approvalAlerts} onChange={(v) => set("approvalAlerts", v)} extra={<NotWired />} />
            <ToggleRow label="Daily summary" description="End-of-day sales, cash and receivables summary." checked={draft.dailySummary} onChange={(v) => set("dailySummary", v)} extra={<NotWired />} />
          </div>
        </SectionCard>
        <SectionCard title="Channels">
          <ul className="space-y-2 text-sm">
            <li className="flex items-center justify-between">In-app (bell) <StatusBadge tone="success" label="Available" /></li>
            <li className="flex items-center justify-between">SMS <StatusBadge tone="neutral" label="Planned" /></li>
            <li className="flex items-center justify-between">WhatsApp <StatusBadge tone="neutral" label="Planned" /></li>
            <li className="flex items-center justify-between">Email <StatusBadge tone="neutral" label="Planned" /></li>
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">External channels need the backend and a messaging provider.</p>
        </SectionCard>
      </div>
      <SaveBar dirty={changed.length > 0} onSave={save} onReset={reset} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Preferences                                                        */
/* ------------------------------------------------------------------ */

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function PreferencesView() {
  const { draft, set, changed, save, reset } = useSettingsDraft();
  return (
    <>
      <PageHeader title="System Preferences" breadcrumbs={crumbs("System Preferences")} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SectionCard title="Region & calendar">
          <div className="space-y-3">
            <Field label="Time zone" htmlFor="pref-tz" hint="Pakistan Standard Time (UTC+5). Business dates follow this zone.">
              <Select value={draft.timezone} onValueChange={(v) => set("timezone", v)}>
                <SelectTrigger id="pref-tz" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="Asia/Karachi">Asia/Karachi (PKT)</SelectItem></SelectContent>
              </Select>
            </Field>
            <Field label="Date format" htmlFor="pref-date" hint={<>Screens currently show dates like 07 Dec 2026.<NotWired /></>}>
              <Select value={draft.dateFormat} onValueChange={(v) => set("dateFormat", v as BusinessSettings["dateFormat"])}>
                <SelectTrigger id="pref-date" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="DD-MM-YYYY">DD-MM-YYYY (07-12-2026)</SelectItem>
                  <SelectItem value="YYYY-MM-DD">YYYY-MM-DD (2026-12-07)</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Fiscal year starts" htmlFor="pref-fy" hint={<>Pakistan&apos;s fiscal year starts in July; the &quot;This fiscal year&quot; filter uses July.<NotWired /></>}>
              <Select value={String(draft.fiscalYearStartMonth)} onValueChange={(v) => set("fiscalYearStartMonth", Number(v))}>
                <SelectTrigger id="pref-fy" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{MONTHS.map((m, i) => <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="Weekly closing day" htmlFor="pref-off" hint="Used for machine utilization (available hours exclude this day).">
              <Select value={String(draft.weeklyOffDay)} onValueChange={(v) => set("weeklyOffDay", Number(v))}>
                <SelectTrigger id="pref-off" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{DAYS.map((d, i) => <SelectItem key={d} value={String(i)}>{d}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="Language" htmlFor="pref-lang" hint={<>Urdu interface (right-to-left) is planned; the layout already supports RTL.<NotWired /></>}>
              <Select value={draft.language} onValueChange={(v) => set("language", v as BusinessSettings["language"])}>
                <SelectTrigger id="pref-lang" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="en">English</SelectItem>
                  <SelectItem value="ur">اردو (Urdu)</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
        </SectionCard>
        <SectionCard title="Stock control">
          <div className="divide-y">
            <ToggleRow
              label="Allow selling below zero stock"
              description="Kept off: a sale cannot take more than is in the chosen warehouse, so stock and cost of goods stay accurate."
              checked={draft.allowNegativeStock}
              onChange={(v) => set("allowNegativeStock", v)}
              disabled
            />
          </div>
          <InfoNote className="mt-3">Changing this needs an owner decision and an audit-logged approval; it is locked in this phase.</InfoNote>
        </SectionCard>
      </div>
      <SaveBar dirty={changed.length > 0} onSave={save} onReset={reset} />
    </>
  );
}
