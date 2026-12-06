import type { Metadata } from "next";
import { SharedTimelinesWorkspace } from "@/components/shared/SharedTimelinesWorkspace";

export const metadata: Metadata = {
  title: "Shared Timelines",
};

export default function SharedTimelinesPage() {
  return <SharedTimelinesWorkspace />;
}
