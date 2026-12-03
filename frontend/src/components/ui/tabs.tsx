"use client";

import { motion, useReducedMotion } from "motion/react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { createContext, useContext, useId, useState } from "react";
import type * as React from "react";

import { EASE_BOARD, INDICATOR_DURATION } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** The active tab, so the trigger under it can draw the sliding underline. */
const TabsStateContext = createContext<{ value: string | undefined; id: string }>({
  value: undefined,
  id: "",
});

/** Underline tabs (Đề xuất: "Hôm nay" / "Tháng này" / "Năm nay"; Dữ liệu: "Bảng dữ liệu" / …). */
function Tabs({
  value,
  defaultValue,
  onValueChange,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  const id = useId();
  const [uncontrolled, setUncontrolled] = useState(defaultValue);
  const active = value ?? uncontrolled;
  return (
    <TabsStateContext.Provider value={{ value: active, id }}>
      <TabsPrimitive.Root
        value={value}
        defaultValue={defaultValue}
        onValueChange={(next) => {
          setUncontrolled(next);
          onValueChange?.(next);
        }}
        {...props}
      />
    </TabsStateContext.Provider>
  );
}

function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        "flex items-center gap-lg border-b border-outline",
        // Under 640px the tabs scroll sideways instead of pushing the page wider.
        "max-sm:gap-md max-sm:overflow-x-auto max-sm:[scrollbar-width:none]",
        className,
      )}
      {...props}
    />
  );
}

function TabsTrigger({
  className,
  children,
  value,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  const tabs = useContext(TabsStateContext);
  const reduced = useReducedMotion();
  return (
    <TabsPrimitive.Trigger
      value={value}
      className={cn(
        "relative -mb-px inline-flex shrink-0 cursor-pointer items-center gap-xs px-xs pt-xs pb-sm max-sm:mb-0 max-sm:min-h-11 text-title-md whitespace-nowrap text-on-surface-muted transition-colors hover:text-on-surface disabled:cursor-not-allowed disabled:opacity-50 data-[state=active]:text-primary",
        className,
      )}
      {...props}
    >
      {children}
      {/* The ember underline slides to the new tab (DESIGN.md → Shapes & Motion). */}
      {tabs.value === value ? (
        <motion.span
          layoutId={`${tabs.id}-underline`}
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-0.5 bg-primary"
          transition={
            reduced ? { duration: 0 } : { duration: INDICATOR_DURATION, ease: EASE_BOARD }
          }
        />
      ) : null}
    </TabsPrimitive.Trigger>
  );
}

/**
 * Tab panel; its content fades up 8px each time the tab becomes active (none with reduced
 * motion). Radix keeps inactive panels in the DOM, so the animation class is added only while
 * active; re-adding it restarts the animation without remounting the content.
 */
function TabsContent({
  className,
  children,
  value,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  const tabs = useContext(TabsStateContext);
  return (
    <TabsPrimitive.Content value={value} className={cn("pt-md", className)} {...props}>
      <div className={tabs.value === value ? "enter-up" : undefined}>{children}</div>
    </TabsPrimitive.Content>
  );
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
