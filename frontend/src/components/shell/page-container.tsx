import type * as React from "react";

import { cn } from "@/lib/utils";

/** Centered content area: fluid up to 1280px, 16px padding on mobile, 24px, 32px from xl. */
export function PageContainer({ className, ...props }: React.ComponentProps<"main">) {
  return (
    <main
      className={cn(
        "mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-md px-md pb-xxl sm:px-lg xl:px-xl",
        className,
      )}
      {...props}
    />
  );
}
