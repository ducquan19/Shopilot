"use client";

import { Tabs as TabsPrimitive } from "radix-ui";
import type * as React from "react";

import { cn } from "@/lib/utils";

/** Underline tabs (Đề xuất: "Hôm nay" / "Tháng này" / "Năm nay"; Dữ liệu: "Bảng dữ liệu" / …). */
const Tabs = TabsPrimitive.Root;

function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn("flex items-center gap-lg border-b border-outline", className)}
      {...props}
    />
  );
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "-mb-px inline-flex cursor-pointer items-center gap-xs border-b-2 border-transparent px-xs pt-xs pb-sm text-title-md whitespace-nowrap text-on-surface-muted transition-colors hover:text-on-surface disabled:cursor-not-allowed disabled:opacity-50 data-[state=active]:border-primary data-[state=active]:text-primary",
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn("pt-md", className)} {...props} />;
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
