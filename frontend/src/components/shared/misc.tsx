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
    <Card className={cn("gap-0 py-0 shadow-xs", className)}>
      {(title || action) && (
        <CardHeader className="border-b px-4 py-3 [.border-b]:pb-3">
          {title && <CardTitle className="text-sm font-semibold">{title}</CardTitle>}
          {description && <CardDescription className="text-xs">{description}</CardDescription>}
          {action && <CardAction>{action}</CardAction>}
        </CardHeader>
      )}
      <CardContent className={cn("p-4", contentClassName)}>{children}</CardContent>
    </Card>
  );
}

/** Key/value grid for detail pages. */
export function DetailList({ items, columns = 2 }: { items: Array<{ label: string; value: ReactNode }>; columns?: 1 | 2 | 3 }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3 text-sm", columns === 2 && "sm:grid-cols-2", columns === 3 && "sm:grid-cols-2 lg:grid-cols-3")}>
      {items.map((it) => (
        <div key={it.label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{it.label}</dt>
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
      onClick={() => toast.info(`${feature} will be available when the backend is connected.`, { description: "This frontend phase uses demo data only." })}
    >
      {children}
    </Button>
  );
}

export function InfoNote({ children, className, tone = "info" }: { children: ReactNode; className?: string; tone?: "info" | "warning" }) {
  return (
    <div className={cn("flex gap-2 rounded-md border px-3 py-2 text-xs leading-relaxed", tone === "info" ? "border-info/25 bg-info/5 text-foreground/80" : "border-warning/40 bg-warning/10 text-foreground/80", className)}>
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
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="text-sm text-muted-foreground">{description}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {requireReason && (
          <div className="space-y-1.5">
            <Label htmlFor="confirm-reason">Reason (required)</Label>
            <Textarea id="confirm-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Explain why. This is kept permanently with the record." rows={3} />
            {reason.length > 0 && missingReason && <p className="text-xs text-destructive">Please enter at least 5 characters.</p>}
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <AlertDialogAction
            disabled={missingReason}
            className={destructive ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
            onClick={() => onConfirm(reason.trim())}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
