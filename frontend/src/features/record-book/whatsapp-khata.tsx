"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy, Send } from "lucide-react";
import { toast } from "sonner";
import { WhatsAppIcon } from "@/components/brand/whatsapp-icon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { BillListItem, Customer, Khata, KhataEntry } from "@/lib/api/types";
import { rs } from "@/lib/api/money";
import { cn } from "@/lib/utils";
import { displayPhone, todayPK } from "./common";
import { khataReminderMessage, khataStatementMessage, whatsappNumber } from "./whatsapp-text";
import { tr } from "@/lib/i18n";

type Mode = "reminder" | "statement";

interface Props {
  customer: Pick<Customer, "id" | "name" | "businessName" | "phone">;
  balance: string;
  summary?: Khata["summary"];
  entries?: KhataEntry[];
  openBills?: BillListItem[];
  trigger?: ReactNode;
  className?: string;
}

/**
 * Opens a dialog to send a WhatsApp payment reminder or khata summary to a customer.
 * Reuses the same WhatsApp app + WhatsApp Web fallback pattern as bill sharing.
 */
export function WhatsAppKhataButton({ customer, balance, summary, entries, openBills, trigger, className }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button
            size="sm"
            className={cn(
              "h-8 border border-[#1ebe5b] bg-[#25D366] font-semibold text-white shadow-xs hover:bg-[#1ebe5b] hover:text-white focus-visible:ring-[#25D366]/40",
              className,
            )}
          >
            <WhatsAppIcon /> {tr(rs(balance) > 0 ? "WhatsApp reminder" : "WhatsApp khata")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[560px]">
        {open && (
          <WhatsAppKhataBody
            customer={customer}
            balance={balance}
            summary={summary}
            entries={entries}
            openBills={openBills}
            close={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function WhatsAppKhataBody({
  customer,
  balance,
  summary,
  entries,
  openBills,
  close,
}: Omit<Props, "trigger" | "className"> & { close: () => void }) {
  const displayName = customer.businessName || customer.name;
  const hasStatement = !!summary && !!entries;
  const [mode, setMode] = useState<Mode>(rs(balance) > 0 || !hasStatement ? "reminder" : "statement");
  const [phone, setPhone] = useState(customer.phone ? displayPhone(customer.phone) : "");
  const [customText, setCustomText] = useState<string | null>(null);
  const [webFallback, setWebFallback] = useState(false);
  const [copied, setCopied] = useState(false);

  const asOfDate = todayPK();
  const defaultMessage =
    mode === "statement" && summary && entries
      ? khataStatementMessage({
          customerName: displayName,
          asOfDate,
          opening: summary.opening,
          billed: summary.billed,
          received: summary.received,
          balance: summary.balance,
          entries,
        })
      : khataReminderMessage({
          customerName: displayName,
          balance,
          asOfDate,
          openBills,
        });

  const message = customText ?? defaultMessage;
  const number = whatsappNumber(phone);
  const webUrl = `https://web.whatsapp.com/send?${number ? `phone=${number}&` : ""}text=${encodeURIComponent(message)}`;
  const appUrl = `whatsapp://send?${number ? `phone=${number}&` : ""}text=${encodeURIComponent(message)}`;

  const openApp = () => {
    setWebFallback(false);
    let left = false;
    const onLeave = () => {
      left = true;
    };
    window.addEventListener("blur", onLeave, { once: true });
    document.addEventListener("visibilitychange", onLeave, { once: true });
    window.location.assign(appUrl);
    window.setTimeout(() => {
      window.removeEventListener("blur", onLeave);
      document.removeEventListener("visibilitychange", onLeave);
      if (!left) setWebFallback(true);
    }, 1500);
  };

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      toast.success(tr("Message copied"));
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(tr("Could not copy message"));
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{tr("WhatsApp")} — {tr(displayName)}</DialogTitle>
        <DialogDescription>{tr("Review or edit the message below, then open WhatsApp. Nothing is sent until you press Send in WhatsApp.")}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4">
        {hasStatement && (
          <Tabs
            value={mode}
            onValueChange={(v) => {
              setMode(v as Mode);
              setCustomText(null);
            }}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="reminder">{tr("Payment reminder")}</TabsTrigger>
              <TabsTrigger value="statement">{tr("Khata summary")}</TabsTrigger>
            </TabsList>
          </Tabs>
        )}

        <div className="grid gap-1.5">
          <Label htmlFor="wa-khata-phone">{tr("Customer's WhatsApp number")}</Label>
          <Input id="wa-khata-phone" inputMode="tel" autoComplete="off" placeholder="0300-1234567" value={phone} onChange={(e) => setPhone(e.target.value)} className="h-10" />
          <p className={cn("text-xs", phone && !number ? "text-destructive" : "text-muted-foreground")}>
            {tr(
              phone && !number
                ? "This doesn't look like a mobile number. Write it like 0300-1234567."
                : customer.phone
                  ? "From the customer's khata. You can change it for this message."
                  : "No number saved for this customer. Type it here.",
            )}
          </p>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="wa-khata-msg">{tr("Message")}</Label>
          <Textarea
            id="wa-khata-msg"
            rows={11}
            value={message}
            onChange={(e) => setCustomText(e.target.value)}
            className="font-mono text-xs leading-relaxed"
          />
        </div>

        {webFallback && (
          <p className="text-sm">
            {tr("WhatsApp app didn't open on this computer.")}{" "}
            <a className="font-medium text-[#128C7E] underline dark:text-[#25D366]" href={webUrl} target="_blank" rel="noopener noreferrer">
              {tr("Open WhatsApp Web instead")}
            </a>
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button onClick={openApp} size="lg" className="h-10 flex-1 bg-[#25D366] text-white hover:bg-[#1ebe5b] sm:flex-none">
            <Send className="size-4" /> {tr("Open WhatsApp")}
          </Button>
          <Button type="button" variant="outline" size="lg" className="h-10" onClick={() => void copyMessage()}>
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {tr(copied ? "Copied" : "Copy text")}
          </Button>
        </div>
        {!number && <p className="text-xs text-muted-foreground">{tr("No number: WhatsApp opens and you choose the chat.")}</p>}
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={close}>{tr("Close")}</Button>
      </DialogFooter>
    </>
  );
}
