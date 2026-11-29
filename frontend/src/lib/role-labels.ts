import type { components } from "@shopilot/api-types";

type SemanticRole = components["schemas"]["SemanticRole"];
type TableKind = components["schemas"]["TableKind"];

/**
 * Vietnamese labels for column roles (specs/domains.md §3). "Mã đơn", "Thời điểm", "Sản phẩm",
 * "Số lượng", "Số tiền", "Trạng thái" come from DESIGN.md → Screens 6; the others follow the
 * role meanings in domains §3.
 */
export const ROLE_LABELS: Record<SemanticRole, string> = {
  record_id: "Mã đơn",
  event_time: "Thời điểm",
  product: "Sản phẩm",
  quantity: "Số lượng",
  amount: "Số tiền",
  unit_price: "Đơn giá",
  status: "Trạng thái",
  category: "Danh mục",
  customer: "Khách hàng",
  channel: "Kênh bán",
  cost: "Giá vốn",
};

/** Dropdown order: the roles most tables have first. */
export const ROLE_ORDER: readonly SemanticRole[] = [
  "record_id",
  "event_time",
  "product",
  "quantity",
  "amount",
  "unit_price",
  "status",
  "category",
  "customer",
  "channel",
  "cost",
];

export const NO_ROLE_LABEL = "Không có vai trò";
export const PICK_ROLE_LABEL = "Chọn vai trò…";

export const TABLE_KIND_LABELS: Record<TableKind, string> = {
  transaction: "Bảng giao dịch",
  reference: "Bảng tham chiếu",
};

/** Short kind labels for the table list (DESIGN.md → Screens 7: "Giao dịch", "Tham chiếu"). */
export const TABLE_KIND_SHORT_LABELS: Record<TableKind, string> = {
  transaction: "Giao dịch",
  reference: "Tham chiếu",
};
