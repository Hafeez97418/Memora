import { relations } from "drizzle-orm";
import { entries } from "./entries";
import { entryAttachments } from "./entry-attachments";
import { entryTags } from "./entry-tags";
import { tags } from "./tags";
import { timelineMembers } from "./timeline-members";
import { timelines } from "./timelines";
import { users } from "./users";

export const usersRelations = relations(users, ({ many }) => ({
  ownedTimelines: many(timelines),
  timelineMemberships: many(timelineMembers),
  authoredEntries: many(entries),
  tags: many(tags),
}));

export const timelinesRelations = relations(timelines, ({ one, many }) => ({
  owner: one(users, {
    fields: [timelines.ownerId],
    references: [users.id],
  }),
  members: many(timelineMembers),
  entries: many(entries),
}));

export const timelineMembersRelations = relations(
  timelineMembers,
  ({ one }) => ({
    timeline: one(timelines, {
      fields: [timelineMembers.timelineId],
      references: [timelines.id],
    }),
    user: one(users, {
      fields: [timelineMembers.userId],
      references: [users.id],
    }),
  })
);

export const entriesRelations = relations(entries, ({ one, many }) => ({
  timeline: one(timelines, {
    fields: [entries.timelineId],
    references: [timelines.id],
  }),
  author: one(users, {
    fields: [entries.authorId],
    references: [users.id],
  }),
  attachments: many(entryAttachments),
  entryTags: many(entryTags),
}));

export const entryAttachmentsRelations = relations(
  entryAttachments,
  ({ one }) => ({
    entry: one(entries, {
      fields: [entryAttachments.entryId],
      references: [entries.id],
    }),
  })
);

export const tagsRelations = relations(tags, ({ one, many }) => ({
  user: one(users, {
    fields: [tags.userId],
    references: [users.id],
  }),
  entryTags: many(entryTags),
}));

export const entryTagsRelations = relations(entryTags, ({ one }) => ({
  entry: one(entries, {
    fields: [entryTags.entryId],
    references: [entries.id],
  }),
  tag: one(tags, {
    fields: [entryTags.tagId],
    references: [tags.id],
  }),
}));
