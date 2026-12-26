"use client";

import { useState, type ReactNode } from "react";
import { Info } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

/** A titled card section used across detail pages and forms. */
export function SectionCard({
  title,
  description,
  action,
  children,
  className,
  contentClassName,
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    // Title in the light grey frame, content on a white panel inside it.
    <Card className={cn("min-w-0 gap-0 rounded-2xl border-border/80 bg-muted/70 p-1 py-1 shadow-none", className)}>
      {(title || action) && (
        <CardHeader className="min-h-[44px] content-center px-3 pt-2.5 pb-2 sm:min-h-[48px] sm:px-4">
          {title && <CardTitle className="label-mono">{title}</CardTitle>}
          {description && <CardDescription className="text-xs leading-snug">{description}</CardDescription>}
          {action && <CardAction className="self-center">{action}</CardAction>}
        </CardHeader>
      )}
      <CardContent className={cn("min-w-0 rounded-xl border border-border/70 bg-card p-3.5 shadow-xs sm:p-5", contentClassName)}>{children}</CardContent>
    </Card>
  );
}

/** Key/value grid for detail pages. */
export function DetailList({ items, columns = 2 }: { items: Array<{ label: string; value: ReactNode }>; columns?: 1 | 2 | 3 }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3 text-sm", columns === 2 && "sm:grid-cols-2", columns === 3 && "sm:grid-cols-2 lg:grid-cols-3")}>
      {items.map((it) => (
        <div key={it.label} className="min-w-0">
          <dt className="text-xs font-medium text-muted-foreground">{tr(it.label)}</dt>
          <dd className="mt-0.5 break-words font-medium">{it.value || <span className="text-muted-foreground">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Button for actions that need the backend (PDF, WhatsApp, approvals by others…).
 * It is honest: clicking explains that the action isn't available yet.
 */
export function FutureFeatureButton({
  children,
  feature,
  variant = "outline",
  size = "sm",
  className,
}: {
  children: ReactNode;
  feature: string;
  variant?: "outline" | "ghost" | "secondary" | "default";
  size?: "sm" | "default" | "icon-sm";
  className?: string;
}) {
  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      onClick={() => toast.info(tr(`${feature} will be available when the backend is connected.`), { description: tr("This frontend phase uses demo data only.") })}
    >
      {children}
    </Button>
  );
}

export function InfoNote({ children, className, tone = "info" }: { children: ReactNode; className?: string; tone?: "info" | "warning" }) {
  return (
    <div className={cn("flex gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed", tone === "info" ? "border-info/20 bg-info/[0.05] text-foreground/80" : "border-warning/35 bg-warning/[0.08] text-foreground/85", className)}>
      <Info className={cn("mt-0.5 size-3.5 shrink-0", tone === "info" ? "text-info" : "text-warning")} />
      <div>{children}</div>
    </div>
  );
}

/**
 * ConfirmationDialog: states the consequence of an irreversible action.
 * Optionally requires a reason (stored with the record, as the audit trail requires).
 */
export function ConfirmationDialog({
  trigger,
  title,
  description,
  confirmLabel = "Confirm",
  destructive = false,
  requireReason = false,
  onConfirm,
}: {
  trigger: ReactNode;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  requireReason?: boolean;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState(false);
  const missingReason = requireReason && reason.trim().length < 5;
  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setReason("");
      }}
    >
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{tr(title)}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="text-sm text-muted-foreground">{description}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {requireReason && (
          <div className="space-y-1.5">
            <Label htmlFor="confirm-reason">{tr("Reason (required)")}</Label>
            <Textarea id="confirm-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tr("Explain why. This is kept permanently with the record.")} rows={3} />
            {reason.length > 0 && missingReason && <p className="text-xs text-destructive">{tr("Please enter at least 5 characters.")}</p>}
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{tr("Go back")}</AlertDialogCancel>
          <AlertDialogAction
            disabled={missingReason}
            className={destructive ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
            onClick={() => onConfirm(reason.trim())}
          >
            {tr(confirmLabel)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
