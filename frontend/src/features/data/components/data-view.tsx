"use client";

import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate } from "@/lib/format";

import { useTables } from "../hooks/use-data";
import { BatchesTab } from "./batches-tab";
import { DangerZone } from "./danger-zone";
import { MergedProductsTab } from "./merged-products-tab";
import { RulesTab } from "./rules-tab";
import { TablesTab } from "./tables-tab";

/** Dữ liệu (F06, DESIGN.md → Screens 7), with the "Quy tắc dữ liệu" tab (domains §4.1). */
export function DataView() {
  const tables = useTables();
  const latest = (tables.data ?? [])
    .map((table) => table.dateRange?.end)
    .filter((end): end is string => Boolean(end))
    .sort()
    .at(-1);

  return (
    <PageContainer>
      <PageHeader
        title="Dữ liệu"
        caption={latest ? `Dữ liệu đến ${formatDate(latest)}` : undefined}
      />
      <Tabs defaultValue="tables">
        <TabsList aria-label="Dữ liệu">
          <TabsTrigger value="tables">Bảng dữ liệu</TabsTrigger>
          <TabsTrigger value="batches">Lần nhập</TabsTrigger>
          <TabsTrigger value="merged">Sản phẩm đã ghép</TabsTrigger>
          <TabsTrigger value="rules">Quy tắc dữ liệu</TabsTrigger>
        </TabsList>
        <Card className="mt-md">
          <TabsContent value="tables" className="pt-0">
            <TablesTab />
          </TabsContent>
          <TabsContent value="batches" className="pt-0">
            <BatchesTab />
          </TabsContent>
          <TabsContent value="merged" className="pt-0">
            <MergedProductsTab />
          </TabsContent>
          <TabsContent value="rules" className="pt-0">
            <RulesTab />
          </TabsContent>
        </Card>
      </Tabs>
      <DangerZone />
    </PageContainer>
  );
}
