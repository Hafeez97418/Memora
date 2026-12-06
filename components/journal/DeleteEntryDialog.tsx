"use client";

import * as React from "react";
import { Trash2 } from "lucide-react";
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

interface DeleteEntryDialogProps {
  entryTitle?: string;
  attachmentCount?: number;
  isDeleting?: boolean;
  onConfirmDelete: () => Promise<void> | void;
}

export function DeleteEntryDialog({
  entryTitle,
  attachmentCount = 0,
  isDeleting = false,
  onConfirmDelete,
}: DeleteEntryDialogProps) {
  const [open, setOpen] = React.useState(false);

  const displayTitle = entryTitle?.trim() || "this journal entry";

  const handleConfirm = async () => {
    await onConfirmDelete();
    setOpen(false);
  };

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isDeleting}
            aria-label="Delete entry"
            className="text-text-secondary hover:bg-status-failed-soft hover:text-destructive"
          />
        }
      >
        <Trash2 data-icon="inline-start" />
        <span>Delete</span>
      </AlertDialogTrigger>

      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete journal entry?</AlertDialogTitle>
          <AlertDialogDescription>
            This will permanently remove &ldquo;{displayTitle}&rdquo;
            {attachmentCount > 0
              ? ` along with ${attachmentCount} attached ${attachmentCount === 1 ? "photo" : "photos"}`
              : ""}{" "}
            from your local notebook on this device. This action cannot be
            undone.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={isDeleting}
            onClick={handleConfirm}
          >
            {isDeleting ? "Deleting..." : "Delete permanently"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
