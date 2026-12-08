import type { Metadata } from "next";
import { DemoWorkspace } from "@/components/demo/demo-workspace";

export const metadata: Metadata = { title: "Interactive trip demo" };

export default function DemoPage() {
  return <DemoWorkspace />;
}
