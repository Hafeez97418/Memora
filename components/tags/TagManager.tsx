"use client";

import * as React from "react";
import { Check, Pencil, Plus, Search, Tag, Trash2, X } from "lucide-react";
import { useTags } from "@/lib/hooks/use-tags";
import {
  createLocalTag,
  deleteLocalTag,
  renameLocalTag,
} from "@/lib/tags/tag-repository";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function TagManager() {
  const { tags } = useTags();
  const [open, setOpen] = React.useState(false);
  const [newTagName, setNewTagName] = React.useState("");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editingValue, setEditingValue] = React.useState("");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const visibleTags = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tags;
    return tags.filter((t) => t.name_lower.includes(q));
  }, [tags, searchQuery]);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setBusyId("create");
    try {
      const { tag } = await createLocalTag(newTagName);
      setNewTagName("");
      setNotice(`Created #${tag.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create tag.");
    } finally {
      setBusyId(null);
    }
  };

  const handleRename = async (tagId: string) => {
    setError(null);
    setNotice(null);
    setBusyId(tagId);
    try {
      const { tag, updatedEntryCount } = await renameLocalTag(
        tagId,
        editingValue
      );
      setEditingId(null);
      setEditingValue("");
      setNotice(
        updatedEntryCount > 0
          ? `Renamed to #${tag.name} across ${updatedEntryCount} ${updatedEntryCount === 1 ? "entry" : "entries"}.`
          : `Renamed to #${tag.name}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename tag.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (tagId: string, tagName: string) => {
    setError(null);
    setNotice(null);
    setBusyId(tagId);
    try {
      const { updatedEntryCount } = await deleteLocalTag(tagId);
      if (editingId === tagId) {
        setEditingId(null);
        setEditingValue("");
      }
      setNotice(
        updatedEntryCount > 0
          ? `Deleted #${tagName} and removed it from ${updatedEntryCount} ${updatedEntryCount === 1 ? "entry" : "entries"}.`
          : `Deleted #${tagName}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete tag.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button type="button" variant="outline" size="default" />
        }
      >
        <Tag data-icon="inline-start" />
        <span>Tags</span>
      </DialogTrigger>

      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl font-medium">
            Manage tags
          </DialogTitle>
          <DialogDescription>
            Create, rename, or delete tags offline. Changes update affected
            entries and synchronize automatically when connected.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleCreate} className="flex items-center gap-2">
          <Input
            value={newTagName}
            onChange={(e) => setNewTagName(e.target.value)}
            placeholder="New tag name (e.g. morning, travel)…"
            aria-label="New tag name"
            maxLength={60}
            disabled={busyId === "create"}
          />
          <Button
            type="submit"
            disabled={!newTagName.trim() || busyId === "create"}
          >
            <Plus data-icon="inline-start" />
            <span>Add</span>
          </Button>
        </form>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-status-failed-soft px-3 py-2 text-xs text-status-failed"
          >
            {error}
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="rounded-lg border border-primary/25 bg-accent/60 px-3 py-2 text-xs text-accent-foreground"
          >
            {notice}
          </div>
        )}

        <Separator />

        {tags.length > 0 && (
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-3 size-3.5 text-text-muted"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search your tags…"
              aria-label="Search tags"
              className="pl-8 text-sm"
            />
          </div>
        )}

        {visibleTags.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-secondary">
            {tags.length === 0
              ? "No tags yet. Create one above or add tags while writing an entry."
              : `No tags matched “${searchQuery.trim()}”.`}
          </p>
        ) : (
          <ul className="flex max-h-72 flex-col divide-y divide-border overflow-y-auto rounded-lg border border-border bg-surface">
            {visibleTags.map((tag) => {
              const isEditing = editingId === tag.id;
              const isBusy = busyId === tag.id;

              return (
                <li
                  key={tag.id}
                  className="flex items-center justify-between gap-2 px-3 py-2.5"
                >
                  {isEditing ? (
                    <div className="flex min-w-0 flex-1 items-center gap-1.5">
                      <Input
                        value={editingValue}
                        onChange={(e) => setEditingValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleRename(tag.id);
                          } else if (e.key === "Escape") {
                            setEditingId(null);
                            setEditingValue("");
                          }
                        }}
                        aria-label={`Rename tag ${tag.name}`}
                        maxLength={60}
                        disabled={isBusy}
                        className="h-8 text-sm"
                      />
                      <Button
                        type="button"
                        size="icon-xs"
                        aria-label="Save tag rename"
                        disabled={!editingValue.trim() || isBusy}
                        onClick={() => void handleRename(tag.id)}
                      >
                        <Check />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Cancel tag rename"
                        onClick={() => {
                          setEditingId(null);
                          setEditingValue("");
                        }}
                      >
                        <X />
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-sm font-medium text-foreground">
                          #{tag.name}
                        </span>
                        <span className="shrink-0 rounded-md bg-secondary px-1.5 py-0.5 text-[11px] text-text-muted">
                          {tag.entryCount}{" "}
                          {tag.entryCount === 1 ? "entry" : "entries"}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Rename tag ${tag.name}`}
                          disabled={isBusy}
                          onClick={() => {
                            setError(null);
                            setEditingId(tag.id);
                            setEditingValue(tag.name);
                          }}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Delete tag ${tag.name}`}
                          disabled={isBusy}
                          className="text-text-muted hover:bg-status-failed-soft hover:text-destructive"
                          onClick={() => void handleDelete(tag.id, tag.name)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
