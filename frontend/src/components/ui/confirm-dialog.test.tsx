import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import { ConfirmDialog } from "./confirm-dialog";

function renderDialog() {
  const onConfirm = vi.fn();
  render(
    <ConfirmDialog
      open
      onOpenChange={() => undefined}
      title="Xóa workspace?"
      description='Nhập tên workspace "Shop mẫu" để xác nhận.'
      confirmText="Shop mẫu"
      confirmTextLabel="Tên workspace"
      confirmLabel="Xóa vĩnh viễn"
      destructive
      onConfirm={onConfirm}
    />,
  );
  return onConfirm;
}

describe("ConfirmDialog (type to confirm)", () => {
  test.each([
    ["empty", "", false],
    ["different-case", "shop mẫu", false],
    ["missing-diacritics", "Shop mau", false],
    ["partial", "Shop", false],
    ["exact", "Shop mẫu", true],
  ])("%s → enabled: %s", (_id, typed, enabled) => {
    renderDialog();
    fireEvent.change(screen.getByLabelText("Tên workspace"), { target: { value: typed } });
    const confirm = screen.getByRole("button", { name: "Xóa vĩnh viễn" });
    if (enabled) expect(confirm).toBeEnabled();
    else expect(confirm).toBeDisabled();
  });

  it("calls onConfirm once the name matches", () => {
    const onConfirm = renderDialog();
    fireEvent.change(screen.getByLabelText("Tên workspace"), { target: { value: "Shop mẫu" } });
    fireEvent.click(screen.getByRole("button", { name: "Xóa vĩnh viễn" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
