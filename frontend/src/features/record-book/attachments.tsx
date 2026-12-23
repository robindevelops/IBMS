"use client";

import { useRef, useState } from "react";
import { ExternalLink, FileText, ImagePlus, Paperclip, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ConfirmationDialog, SectionCard } from "@/components/shared/misc";
import { Field } from "@/components/shared/form-field";
import { api, errorMessage } from "@/lib/api/client";
import { useCan } from "@/lib/api/session";
import { refreshAll, useApi } from "@/lib/api/use-api";
import type { AttachmentItem } from "@/lib/api/types";
import { tr } from "@/lib/i18n";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

export function AttachmentsCard({
  entityType,
  entityId,
}: {
  entityType: "sales_invoice" | "payment";
  entityId: string;
}) {
  const state = useApi<{ attachments: AttachmentItem[] }>(`/attachments?entityType=${entityType}&entityId=${entityId}`);
  const canUpload = useCan(entityType === "sales_invoice" ? "bills.create" : "payments.create");
  const canRemove = useCan("attachments.remove");
  const [preview, setPreview] = useState<AttachmentItem | null>(null);

  const items = state.data?.attachments ?? [];

  const hideAttachment = async (att: AttachmentItem, reason: string) => {
    try {
      await api(`/attachments/${att.id}/remove`, { method: "POST", body: { reason } });
      refreshAll();
      toast.success(tr("Attachment hidden"), { description: tr("The file is still kept for the audit trail.") });
    } catch (e) {
      toast.error(tr("Could not hide attachment"), { description: tr(errorMessage(e)) });
    }
  };

  return (
    <SectionCard
      title={tr(items.length ? `Photos & Slips (${items.length})` : "Photos & Slips")}
      description={tr(
        entityType === "payment"
          ? "Bank transfer screenshots, JazzCash / EasyPaisa slips, or cheque photos."
          : "Photo of the paper bill-book page or delivery slip.",
      )}
      action={canUpload && <UploadAttachmentDialog entityType={entityType} entityId={entityId} />}
    >
      {state.loading && !state.data ? (
        <p className="text-sm text-muted-foreground">{tr("Loading…")}</p>
      ) : items.length === 0 ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Paperclip className="size-4 shrink-0" />
          <span>{tr("No photos or slips attached yet.")}</span>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {items.map((att) => {
            const isImg = att.mimeType.startsWith("image/");
            const url = `/api/attachments/${att.id}/file`;
            return (
              <li key={att.id} className="flex items-start gap-3 rounded-lg border bg-muted/20 p-2.5">
                {isImg ? (
                  <button
                    type="button"
                    onClick={() => setPreview(att)}
                    className="size-14 shrink-0 overflow-hidden rounded-md border bg-background hover:opacity-90"
                    title={tr("View full size")}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt={att.fileName} className="size-full object-cover" />
                  </button>
                ) : (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex size-14 shrink-0 items-center justify-center rounded-md border bg-background text-muted-foreground hover:text-foreground"
                    title={tr("Open PDF")}
                  >
                    <FileText className="size-6" />
                  </a>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{att.caption || att.fileName}</div>
                  {att.caption && <div className="truncate text-xs text-muted-foreground">{att.fileName}</div>}
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {formatBytes(att.sizeBytes)} · {tr(att.uploadedByName)} ·{" "}
                    {new Date(att.uploadedAt).toLocaleDateString("en-GB", { timeZone: "Asia/Karachi", day: "2-digit", month: "short", year: "numeric" })}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button asChild variant="ghost" size="icon-sm" title={tr("Open in new tab")}>
                    <a href={url} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="size-3.5" />
                    </a>
                  </Button>
                  {canRemove && (
                    <ConfirmationDialog
                      trigger={
                        <Button variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-destructive" title={tr("Hide attachment")}>
                          <Trash2 className="size-3.5" />
                        </Button>
                      }
                      title={tr("Hide this photo / slip?")}
                      description={tr("It will no longer appear on this record, but the file is kept on disk for audit history.")}
                      confirmLabel={tr("Hide")}
                      destructive
                      requireReason
                      onConfirm={(reason) => void hideAttachment(att, reason)}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="sm:max-w-[760px]">
          {preview && (
            <>
              <DialogHeader>
                <DialogTitle>{preview.caption || preview.fileName}</DialogTitle>
                <DialogDescription>
                  {preview.fileName} · {formatBytes(preview.sizeBytes)} · {tr(preview.uploadedByName)}
                </DialogDescription>
              </DialogHeader>
              <div className="flex max-h-[70vh] items-center justify-center overflow-auto rounded-lg border bg-muted/30 p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/attachments/${preview.id}/file`} alt={preview.fileName} className="max-h-[65vh] w-auto rounded object-contain" />
              </div>
              <DialogFooter>
                <Button asChild variant="outline" size="sm">
                  <a href={`/api/attachments/${preview.id}/file`} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="size-3.5" /> {tr("Open original")}
                  </a>
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setPreview(null)}>{tr("Close")}</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}

function UploadAttachmentDialog({ entityType, entityId }: { entityType: "sales_invoice" | "payment"; entityId: string }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const pickFile = (f: File | undefined) => {
    setError(null);
    if (!f) {
      setFile(null);
      return;
    }
    if (!ALLOWED.has(f.type)) {
      setError("Choose a JPEG, PNG, WebP image or a PDF file.");
      setFile(null);
      return;
    }
    if (f.size > MAX_BYTES) {
      setError("File is larger than 5 MB. Take a smaller photo or screenshot.");
      setFile(null);
      return;
    }
    setFile(f);
  };

  const upload = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const dataBase64 = await readAsDataUrl(file);
      await api("/attachments", {
        method: "POST",
        body: {
          entityType,
          entityId,
          fileName: file.name,
          mimeType: file.type,
          dataBase64,
          caption: caption.trim() || undefined,
        },
      });
      refreshAll();
      toast.success(tr("Photo attached"));
      setOpen(false);
      setFile(null);
      setCaption("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setFile(null); setCaption(""); setError(null); } }}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="h-7">
          <ImagePlus className="size-3.5" /> {tr("Attach")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr("Attach photo or slip")}</DialogTitle>
          <DialogDescription>{tr("JPEG, PNG, WebP or PDF up to 5 MB. Saved safely on this computer.")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label={tr("File")} htmlFor="att-file" required>
            <Input
              ref={inputRef}
              id="att-file"
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => pickFile(e.target.files?.[0])}
            />
            {file && <p className="mt-1 text-xs text-muted-foreground">{file.name} ({formatBytes(file.size)})</p>}
          </Field>
          <Field label={tr("Note / label (optional)")} htmlFor="att-caption">
            <Input
              id="att-caption"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder={tr(entityType === "payment" ? "e.g. Meezan transfer screenshot" : "e.g. Bill book page 42")}
            />
          </Field>
          {error && <p role="alert" className="text-sm text-destructive">{tr(error)}</p>}
        </div>
        <DialogFooter>
          <Button type="button" disabled={busy || !file} onClick={() => void upload()}>
            <Upload className="size-4" /> {tr(busy ? "Uploading…" : "Attach file")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
