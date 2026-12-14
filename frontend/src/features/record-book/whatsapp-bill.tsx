"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Loader2, Send } from "lucide-react";
import { WhatsAppIcon } from "@/components/brand/whatsapp-icon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useApi } from "@/lib/api/use-api";
import type { Bill } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { displayPhone } from "./common";
import { billCaption, billMessage, whatsappNumber } from "./whatsapp-text";
import { BillPaper } from "./print/bill-sheet";
import { tr } from "@/lib/i18n";

type Picture = { file: File; url: string };

/**
 * Draws the shop's bill design as one PNG: every page of a long bill, one under the other.
 * Fonts (including the Urdu one) are read once and reused for each page.
 */
async function makePictures(host: HTMLElement, bill: Bill): Promise<Picture[]> {
  const { toCanvas, getFontEmbedCSS } = await import("html-to-image");
  await document.fonts.ready;
  const sheets = [...host.querySelectorAll<HTMLElement>(".bill-sheet")];
  if (!sheets.length) throw new Error("No bill page to draw");
  const options = { pixelRatio: 2, backgroundColor: "#ffffff", style: { boxShadow: "none" } };
  const fontEmbedCSS = await getFontEmbedCSS(sheets[0], options);
  const pages: HTMLCanvasElement[] = [];
  for (const el of sheets) pages.push(await toCanvas(el, { ...options, fontEmbedCSS }));
  const gap = pages.length > 1 ? 24 : 0;
  const out = document.createElement("canvas");
  out.width = Math.max(...pages.map((c) => c.width));
  out.height = pages.reduce((h, c) => h + c.height, 0) + gap * (pages.length - 1);
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("Canvas not available");
  ctx.fillStyle = "#d4d4d8";
  ctx.fillRect(0, 0, out.width, out.height);
  let y = 0;
  for (const c of pages) {
    ctx.drawImage(c, 0, y);
    y += c.height + gap;
  }
  const blob = await new Promise<Blob | null>((res) => out.toBlob(res, "image/png"));
  if (!blob) throw new Error("Could not draw the bill");
  const file = new File([blob], `Bill-${bill.number}.png`, { type: "image/png" });
  return [{ file, url: URL.createObjectURL(blob) }];
}

/**
 * "WhatsApp" button: sends a picture of the bill page, exactly as printed on the shop's design.
 * Browsers can't attach a file to a WhatsApp chat by themselves, so:
 *  - where the device has a Share menu (phones, Windows), the picture goes there and you pick WhatsApp;
 *  - otherwise the picture is copied and the customer's chat opens: press Ctrl+V, then Send.
 * Nothing is sent until you press Send in WhatsApp. No WhatsApp account or key is stored in this app.
 */
export function WhatsAppBillButton({ bill, className }: { bill: Bill; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className={cn("h-8 border border-[#1ebe5b] bg-[#25D366] font-semibold text-white shadow-xs hover:bg-[#1ebe5b] hover:text-white focus-visible:ring-[#25D366]/40", className)}>
          <WhatsAppIcon /> {tr("WhatsApp")}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[560px]">{open && <WhatsAppBody bill={bill} close={() => setOpen(false)} />}</DialogContent>
    </Dialog>
  );
}

function WhatsAppBody({ bill, close }: { bill: Bill; close: () => void }) {
  const customer = useApi<{ customer: { balance: string } }>(!bill.isWalkIn ? `/customers/${bill.customerId}` : null);
  const balance = bill.isWalkIn ? null : (customer.data?.customer.balance ?? null);
  const [phone, setPhone] = useState(bill.customerPhone ? displayPhone(bill.customerPhone) : "");
  const number = whatsappNumber(phone);
  const hostRef = useRef<HTMLDivElement>(null);
  const [pictures, setPictures] = useState<Picture[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [asText, setAsText] = useState(false);
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    let made: Picture[] = [];
    const t = window.setTimeout(() => {
      if (!hostRef.current) return;
      makePictures(hostRef.current, bill)
        .then((p) => {
          made = p;
          if (alive) setPictures(p);
          else p.forEach((x) => URL.revokeObjectURL(x.url));
        })
        .catch(() => alive && setProblem("The bill picture could not be made. You can still send the bill as text below."));
    }, 150);
    return () => {
      alive = false;
      window.clearTimeout(t);
      made.forEach((x) => URL.revokeObjectURL(x.url));
    };
  }, [bill]);

  const files = pictures?.map((p) => p.file) ?? [];
  const caption = billCaption(bill, balance);
  /** Phones and tablets: the Share menu lists WhatsApp and attaches the picture itself. */
  const isPhone = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches && navigator.maxTouchPoints > 0;
  const canShare = isPhone && typeof navigator !== "undefined" && !!navigator.canShare && files.length > 0 && navigator.canShare({ files });
  const webUrl = (msg: string) => `https://web.whatsapp.com/send?${number ? `phone=${number}&` : ""}text=${encodeURIComponent(msg)}`;
  const appUrl = (msg: string) => `whatsapp://send?${number ? `phone=${number}&` : ""}text=${encodeURIComponent(msg)}`;
  const [webFallback, setWebFallback] = useState(false);

  const saveFiles = () => {
    for (const p of pictures ?? []) {
      const a = document.createElement("a");
      a.href = p.url;
      a.download = p.file.name;
      a.click();
    }
  };

  /** Opens the WhatsApp app on this computer at the customer's chat. If no app answers, offers WhatsApp Web. */
  const openApp = (msg: string) => {
    let left = false;
    const onLeave = () => {
      left = true;
    };
    window.addEventListener("blur", onLeave, { once: true });
    document.addEventListener("visibilitychange", onLeave, { once: true });
    window.location.assign(appUrl(msg));
    window.setTimeout(() => {
      window.removeEventListener("blur", onLeave);
      document.removeEventListener("visibilitychange", onLeave);
      if (!left) setWebFallback(true);
    }, 1500);
  };

  const sendOnWhatsApp = async () => {
    setProblem(null);
    setWebFallback(false);
    if (canShare) {
      try {
        await navigator.share({ files, text: caption });
        setDone("Shared. Check it was sent in WhatsApp.");
      } catch (e) {
        if ((e as Error).name !== "AbortError") setProblem("This phone couldn't share the picture. Use Download picture, then attach it in WhatsApp.");
      }
      return;
    }
    let copied = false;
    try {
      if (window.isSecureContext && typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": files[0] })]);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) saveFiles();
    openApp(caption);
    const paste = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "Cmd+V" : "Ctrl+V";
    setDone(
      copied
        ? `WhatsApp is opening${number ? " on the customer's chat" : ""}. The bill picture is copied: press ${paste} in the chat, then Send.`
        : `WhatsApp is opening${number ? " on the customer's chat" : ""}. The picture was saved to Downloads: attach it (📎) in the chat, then Send.`,
    );
  };
  const message = text ?? billMessage(bill, balance);

  return (
    <>
      <DialogHeader>
        <DialogTitle>{tr("Send bill")} {tr(bill.number)} {tr("on WhatsApp")}</DialogTitle>
        <DialogDescription>{tr("A picture of the bill page, exactly as printed. Press the green button: WhatsApp opens on the customer's chat with the picture ready to paste.")}</DialogDescription>
      </DialogHeader>
      {/* The bill page, drawn off-screen at full size so the picture is sharp */}
      {createPortal(
        <div ref={hostRef} aria-hidden className="pointer-events-none fixed top-0 left-[-10000px] bg-white">
          <BillPaper bill={bill} />
        </div>,
        document.body,
      )}
      <div className="grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor="wa-phone">{tr("Customer's WhatsApp number")}</Label>
          <Input id="wa-phone" inputMode="tel" autoComplete="off" placeholder="0300-1234567" value={phone} onChange={(e) => setPhone(e.target.value)} className="h-10" />
          <p className={cn("text-xs", phone && !number ? "text-destructive" : "text-muted-foreground")}>
            {tr(phone && !number
              ? "This doesn't look like a mobile number. Write it like 0300-1234567."
              : bill.isWalkIn
                ? "Walk-in bill: type the buyer's number."
                : bill.customerPhone
                  ? "From the customer's khata. You can change it for this message."
                  : "No number saved for this customer. Type it here (add it to their khata to save it).")}
          </p>
        </div>

        <div className="flex min-h-40 items-center justify-center gap-2 overflow-x-auto rounded-lg border bg-muted/40 p-2">
          {pictures ? (
            pictures.map((p) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={p.url} src={p.url} alt={tr(`Picture of ${p.file.name}`)} className="max-h-72 w-auto max-w-full object-contain rounded-sm shadow-sm ring-1 ring-black/10" />
            ))
          ) : problem ? null : (
            <span className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> {tr("Making the bill picture…")}</span>
          )}
        </div>

        {problem && <p className="text-sm text-destructive">{tr(problem)}</p>}
        {done && <p className="rounded-md bg-[#25D366]/10 px-3 py-2 text-sm text-[#128C7E] dark:text-[#25D366]">{tr(done)}</p>}

        {webFallback && (
          <p className="text-sm">
            {tr("WhatsApp app didn't open on this computer.")}{tr(" ")}
            <a className="font-medium text-[#128C7E] underline dark:text-[#25D366]" href={webUrl(caption)} target="_blank" rel="noopener noreferrer">{tr("Open WhatsApp Web instead")}</a>
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button onClick={sendOnWhatsApp} disabled={!pictures} size="lg" className="h-11 flex-1 bg-[#25D366] text-base text-white hover:bg-[#1ebe5b] sm:flex-none">
            <WhatsAppIcon className="size-5" /> {tr("Send on WhatsApp")}
          </Button>
          <Button onClick={saveFiles} disabled={!pictures} variant="outline" size="lg" className="h-11">
            <Download /> {tr("Download picture")}
          </Button>
        </div>
        {!number && <p className="text-xs text-muted-foreground">{tr("No number: WhatsApp opens and you choose the chat.")}</p>}

        <div className="border-t pt-3">
          <button type="button" className="text-xs font-medium text-muted-foreground underline-offset-2 hover:underline" onClick={() => setAsText((v) => !v)}>
            {tr(asText ? "Hide" : "Or send the bill as a text message")}
          </button>
          {asText && (
            <div className="mt-2 grid gap-2">
              <Textarea value={message} onChange={(e) => setText(e.target.value)} rows={10} className="font-mono text-xs leading-relaxed" aria-label={tr("Bill as text")} />
              <Button
                variant="outline"
                disabled={!number}
                onClick={() => {
                  openApp(message);
                  setDone("WhatsApp is opening with the bill text. Press Send there.");
                }}
              >
                <Send /> {tr("Open WhatsApp with this text")}
              </Button>
            </div>
          )}
        </div>
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={close}>{tr("Close")}</Button>
      </DialogFooter>
    </>
  );
}
