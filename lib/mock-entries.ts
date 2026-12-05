import { format, parseISO } from "date-fns";
import type { JournalEntry, SharedTimeline } from "@/lib/types/journal";

/**
 * Temporary Phase 2 mock entries for UI layout, responsiveness, and preview states.
 * Replaced by local Dexie/IndexedDB records in Phase 3.
 */
export const MOCK_JOURNAL_ENTRIES: JournalEntry[] = [
  {
    id: "sunday-morning-light",
    title: "Sunday morning light across the desk",
    excerpt:
      "Woke before seven while the street was still quiet. Spent half an hour with black coffee and the notebook open near the window before checking any messages.",
    content: [
      "Woke before seven while the street was still quiet. Spent half an hour with black coffee and the notebook open near the window before checking any messages.",
      "There is something grounding about starting the week without a screen demanding an immediate reply. I finished the last two chapters of the essay collection I picked up in October and jotted down a few passages worth returning to later in the winter.",
      "Afternoon plan is deliberately modest: pick up sourdough from the corner bakery, call Mom around four, and clear off the kitchen counter before dusk.",
    ],
    entryDate: "2026-12-06",
    lastEditedAt: "2026-12-06T08:15:00",
    tags: ["morning", "reading", "quiet"],
    thumbnailUrl: "/images/morning-desk.jpg",
    thumbnailAlt:
      "An open linen-bound paper notebook beside a stoneware mug of coffee on a wooden desk in soft morning light",
    syncStatus: "saved_locally",
    visibility: "private",
  },
  {
    id: "cedar-ridge-trail-after-rain",
    title: "Early walk along the cedar ridge trail after rain",
    excerpt:
      "The mist hung low between the tall firs until almost nine. Every step smelled of damp pine needles and wet earth, and we had the entire ridge path to ourselves.",
    content: [
      "The mist hung low between the tall firs until almost nine. Every step smelled of damp pine needles and wet earth, and we had the entire ridge path to ourselves.",
      "We stopped near the bend where the canopy opens toward the valley. Even without a clear view of the peaks, the silence felt restorative after two packed weeks in town.",
      "Added this note to our shared trip timeline so we remember which trailhead parking area stayed dry after heavy rain.",
    ],
    entryDate: "2026-12-04",
    lastEditedAt: "2026-12-04T19:40:00",
    tags: ["outdoors", "hiking", "autumn"],
    thumbnailUrl: "/images/pine-trail.jpg",
    thumbnailAlt:
      "A quiet dirt trail winding through a misty evergreen forest at dawn with diffused sunlight",
    syncStatus: "synced",
    visibility: "shared",
    timelineName: "Pacific Northwest Trips",
  },
  {
    id: "slower-winter-schedule-notes",
    title:
      "Notes on keeping a slower winter schedule and protecting quiet evenings without letting small errands spill into the weekend",
    excerpt:
      "Whenever December arrives, the days shrink faster than my to-do list. This week I tried moving administrative chores to Tuesday and Thursday afternoons so evenings stay unhurried, and the difference in calm was immediate.",
    content: [
      "Whenever December arrives, the days shrink faster than my to-do list. This week I tried moving administrative chores to Tuesday and Thursday afternoons so evenings stay unhurried, and the difference in calm was immediate.",
      "Small boundaries seem to matter far more than elaborate systems: closing the laptop by six-thirty, keeping a single short list for the next morning, and reading actual paper pages after dinner.",
      "Still refining how to handle mid-week invitations without feeling stretched thin. Worth revisiting at the end of the month.",
    ],
    entryDate: "2026-12-02",
    lastEditedAt: "2026-12-03T10:05:00",
    tags: ["reflection", "winter", "routines", "focus"],
    syncStatus: "syncing",
    visibility: "private",
  },
  {
    id: "dinner-with-sam-stew-recipe",
    title: "Dinner with Sam and grandmother's lentil stew recipe",
    excerpt:
      "Cooked a big pot of spiced lentil and root-vegetable stew while catching up at the stove. Remembered to write down the exact rosemary and lemon zest finish this time.",
    content: [
      "Cooked a big pot of spiced lentil and root-vegetable stew while catching up at the stove. Remembered to write down the exact rosemary and lemon zest finish this time.",
      "Sam brought over roasted chestnuts and a loaf of rye bread. We ended up talking past ten about our childhood summers and how rarely everyone sits around the same table anymore.",
      "Shared on the Family Table timeline so everyone can keep the recipe proportions handy for the holidays.",
    ],
    entryDate: "2026-11-29",
    lastEditedAt: "2026-11-29T22:18:00",
    tags: ["family", "cooking"],
    syncStatus: "sync_failed",
    visibility: "shared",
    timelineName: "Family Table",
  },
  {
    id: "brief-note-before-lamp",
    title: "A brief note before turning off the lamp",
    excerpt:
      "Nothing dramatic happened today, and that felt like a small gift. Grateful for warm wool socks, steady rain against the eaves, and an unhurried evening.",
    content: [
      "Nothing dramatic happened today, and that felt like a small gift. Grateful for warm wool socks, steady rain against the eaves, and an unhurried evening.",
    ],
    entryDate: "2026-11-26",
    syncStatus: "synced",
    visibility: "private",
  },
];

export const MOCK_SHARED_TIMELINES: SharedTimeline[] = [
  {
    id: "pacific-northwest-trips",
    name: "Pacific Northwest Trips",
    description:
      "Trail notes, cabin stays, and weekend drives shared with close travel companions.",
    role: "Owner",
    members: ["Elena Brooks", "Maya Lin", "Daniel Okafor"],
    entryCount: 14,
    lastActivity: "Dec 4, 2026",
  },
  {
    id: "family-table",
    name: "Family Table",
    description:
      "Recipes, holiday gatherings, and small family stories kept in one private place.",
    role: "Contributor",
    members: ["Sam Brooks", "Elena Brooks", "Claire Brooks"],
    entryCount: 23,
    lastActivity: "Nov 29, 2026",
  },
  {
    id: "studio-reading-notes",
    name: "Studio Reading Notes",
    description:
      "Occasional book reflections and exhibition notes shared in read-only mode.",
    role: "Viewer",
    members: ["Hannah Reid", "Elena Brooks"],
    entryCount: 9,
    lastActivity: "Nov 18, 2026",
  },
];

export function formatEntryDate(isoDate: string): string {
  try {
    return format(parseISO(isoDate), "MMMM d, yyyy");
  } catch {
    return isoDate;
  }
}

export function formatEntryShortDate(isoDate: string): string {
  try {
    return format(parseISO(isoDate), "MMM d, yyyy");
  } catch {
    return isoDate;
  }
}

export function formatLastEdited(isoDateTime?: string): string | null {
  if (!isoDateTime) return null;
  try {
    return format(parseISO(isoDateTime), "MMM d, h:mm a");
  } catch {
    return isoDateTime;
  }
}

export function getEntryById(id: string): JournalEntry | undefined {
  return MOCK_JOURNAL_ENTRIES.find((entry) => entry.id === id);
}
