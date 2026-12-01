import type { components } from "@shopilot/api-types";

type Schemas = components["schemas"];

/**
 * What ai-services returns for "Shop mẫu" (`GET …/recommendations`, data to 14/09/2026), exported
 * from `recommendations/service.py` on the sample warehouse. DESIGN.md → Screens 4 shows the same.
 */
export const SAMPLE_RECOMMENDATIONS: Record<Schemas["Horizon"], Schemas["RecommendationList"]> = {
  day: {
    horizon: "day",
    dataEndsAt: "2026-09-14",
    available: true,
    unavailableReason: null,
    emptyReason: "Doanh thu và đơn hàng 7 ngày gần nhất chưa có thay đổi đáng chú ý.",
    items: [],
  },
  month: {
    horizon: "month",
    dataEndsAt: "2026-09-14",
    available: true,
    unavailableReason: null,
    emptyReason: null,
    items: [
      {
        id: "month-product_rising-c18b1383",
        horizon: "month",
        area: "restock",
        signal: "product_rising",
        title: "Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9",
        finding:
          "Tháng 8/2026, Trà sữa trân châu (L) bán gấp 4,1 lần tháng 7 và chiếm 14,0% doanh thu.",
        evidence: [
          {
            label: "07/2026",
            value: 14472000,
            format: "money",
            question: "Doanh thu Trà sữa trân châu (L) tháng 7/2026 là bao nhiêu?",
          },
          {
            label: "08/2026",
            value: 58914000,
            format: "money",
            question: "Doanh thu Trà sữa trân châu (L) tháng 8/2026 là bao nhiêu?",
          },
        ],
        action: "Tăng lượng Trà sữa trân châu (L) chuẩn bị mỗi ngày trong tháng 9/2026.",
        impactVnd: 44442000,
        assumptions: ["Nhu cầu tháng 9/2026 giữ mức tháng 8/2026."],
        confidence: "high",
        feedback: null,
      },
      {
        id: "month-channel_shift-050a31c8",
        horizon: "month",
        area: "channel",
        signal: "channel_shift",
        title: "Tỷ trọng Cửa hàng đang giảm",
        finding: "Tỷ trọng doanh thu của Cửa hàng giảm từ 90,6% (07/2026) xuống 74,8% (08/2026).",
        evidence: [
          {
            label: "Cửa hàng 07/2026",
            value: 90.6,
            format: "percent",
            question: "Doanh thu theo kênh tháng 7/2026?",
          },
          {
            label: "Cửa hàng 08/2026",
            value: 74.8,
            format: "percent",
            question: "Doanh thu theo kênh tháng 8/2026?",
          },
        ],
        action:
          "Xem lại giá, khuyến mãi và giờ phục vụ của Cửa hàng; chuyển bớt nguyên liệu và nhân sự sang các kênh đang tăng.",
        impactVnd: null,
        assumptions: [],
        confidence: "high",
        feedback: null,
      },
      {
        id: "month-strong_weekday-68ed609b",
        horizon: "month",
        area: "promotion",
        signal: "strong_weekday",
        title: "Dồn khuyến mãi vào ngày bán chậm",
        finding: "Thứ Ba có doanh thu cao gấp 1,54 lần ngày bán chậm nhất trong tuần (06–08/2026).",
        evidence: [
          {
            label: "Thứ Ba",
            value: 181121500,
            format: "money",
            question: "Doanh thu theo ngày trong tuần từ 01/06/2026 đến 31/08/2026?",
          },
          {
            label: "Chủ nhật",
            value: 117578500,
            format: "money",
            question: "Doanh thu theo ngày trong tuần từ 01/06/2026 đến 31/08/2026?",
          },
        ],
        action: "Chạy khuyến mãi vào Chủ nhật, ngày bán chậm nhất, thay vì dàn đều cả tuần.",
        impactVnd: null,
        assumptions: [],
        confidence: "high",
        feedback: null,
      },
      {
        id: "month-high_returns-cf501847",
        horizon: "month",
        area: "product",
        signal: "high_returns",
        title: "Xem lại chất lượng Cappuccino (M)",
        finding:
          "Tỷ lệ trả lại của Cappuccino (M) là 0,9%, trong khi trung bình các món là 0,4% (06–08/2026).",
        evidence: [
          {
            label: "Cappuccino (M)",
            value: 0.9,
            format: "percent",
            question:
              "Tỷ lệ trả hàng của Cappuccino (M) từ 01/06/2026 đến 31/08/2026 là bao nhiêu?",
          },
          {
            label: "Trung bình các món",
            value: 0.4,
            format: "percent",
            question: "Tỷ lệ trả hàng từ 01/06/2026 đến 31/08/2026 là bao nhiêu?",
          },
        ],
        action:
          "Kiểm tra công thức, nguyên liệu và cách đóng gói của món; hỏi khách lý do trả lại.",
        impactVnd: null,
        assumptions: [],
        confidence: "high",
        feedback: null,
      },
      {
        id: "month-high_returns-7bfb2e0c",
        horizon: "month",
        area: "product",
        signal: "high_returns",
        title: "Xem lại chất lượng Cà phê muối (M)",
        finding:
          "Tỷ lệ trả lại của Cà phê muối (M) là 1,1%, trong khi trung bình các món là 0,4% (06–08/2026).",
        evidence: [
          {
            label: "Cà phê muối (M)",
            value: 1.1,
            format: "percent",
            question:
              "Tỷ lệ trả hàng của Cà phê muối (M) từ 01/06/2026 đến 31/08/2026 là bao nhiêu?",
          },
          {
            label: "Trung bình các món",
            value: 0.4,
            format: "percent",
            question: "Tỷ lệ trả hàng từ 01/06/2026 đến 31/08/2026 là bao nhiêu?",
          },
        ],
        action:
          "Kiểm tra công thức, nguyên liệu và cách đóng gói của món; hỏi khách lý do trả lại.",
        impactVnd: null,
        assumptions: [],
        confidence: "high",
        feedback: null,
      },
      {
        id: "month-high_returns-fe97dcf6",
        horizon: "month",
        area: "product",
        signal: "high_returns",
        title: "Xem lại chất lượng Espresso (double)",
        finding:
          "Tỷ lệ trả lại của Espresso (double) là 0,8%, trong khi trung bình các món là 0,4% (06–08/2026).",
        evidence: [
          {
            label: "Espresso (double)",
            value: 0.8,
            format: "percent",
            question:
              "Tỷ lệ trả hàng của Espresso (double) từ 01/06/2026 đến 31/08/2026 là bao nhiêu?",
          },
          {
            label: "Trung bình các món",
            value: 0.4,
            format: "percent",
            question: "Tỷ lệ trả hàng từ 01/06/2026 đến 31/08/2026 là bao nhiêu?",
          },
        ],
        action:
          "Kiểm tra công thức, nguyên liệu và cách đóng gói của món; hỏi khách lý do trả lại.",
        impactVnd: null,
        assumptions: [],
        confidence: "high",
        feedback: null,
      },
      {
        id: "month-high_returns-7483684a",
        horizon: "month",
        area: "product",
        signal: "high_returns",
        title: "Xem lại chất lượng Matcha latte (L)",
        finding:
          "Tỷ lệ trả lại của Matcha latte (L) là 0,9%, trong khi trung bình các món là 0,4% (06–08/2026).",
        evidence: [
          {
            label: "Matcha latte (L)",
            value: 0.9,
            format: "percent",
            question:
              "Tỷ lệ trả hàng của Matcha latte (L) từ 01/06/2026 đến 31/08/2026 là bao nhiêu?",
          },
          {
            label: "Trung bình các món",
            value: 0.4,
            format: "percent",
            question: "Tỷ lệ trả hàng từ 01/06/2026 đến 31/08/2026 là bao nhiêu?",
          },
        ],
        action:
          "Kiểm tra công thức, nguyên liệu và cách đóng gói của món; hỏi khách lý do trả lại.",
        impactVnd: null,
        assumptions: [],
        confidence: "high",
        feedback: null,
      },
      {
        id: "month-high_returns-430f5084",
        horizon: "month",
        area: "product",
        signal: "high_returns",
        title: "Xem lại chất lượng Sinh tố bơ (M)",
        finding:
          "Tỷ lệ trả lại của Sinh tố bơ (M) là 0,9%, trong khi trung bình các món là 0,4% (06–08/2026).",
        evidence: [
          {
            label: "Sinh tố bơ (M)",
            value: 0.9,
            format: "percent",
            question:
              "Tỷ lệ trả hàng của Sinh tố bơ (M) từ 01/06/2026 đến 31/08/2026 là bao nhiêu?",
          },
          {
            label: "Trung bình các món",
            value: 0.4,
            format: "percent",
            question: "Tỷ lệ trả hàng từ 01/06/2026 đến 31/08/2026 là bao nhiêu?",
          },
        ],
        action:
          "Kiểm tra công thức, nguyên liệu và cách đóng gói của món; hỏi khách lý do trả lại.",
        impactVnd: null,
        assumptions: [],
        confidence: "high",
        feedback: null,
      },
      {
        id: "month-returning_customers-6f71ab63",
        horizon: "month",
        area: "customer",
        signal: "returning_customers",
        title: "Giữ chân khách quen",
        finding:
          "Khách có từ 2 đơn trở lên mang về 100,0% doanh thu của các đơn có thông tin khách (06–08/2026).",
        evidence: [
          {
            label: "Doanh thu từ khách quen",
            value: 100.0,
            format: "percent",
            question: "Tỷ lệ khách quay lại từ 01/06/2026 đến 31/08/2026 là bao nhiêu?",
          },
        ],
        action: "Tạo chương trình tích điểm hoặc ưu đãi cho khách quen để giữ tần suất mua.",
        impactVnd: null,
        assumptions: [],
        confidence: "high",
        feedback: null,
      },
      {
        id: "month-slow_mover-12646dfa",
        horizon: "month",
        area: "product",
        signal: "slow_mover",
        title: "Bánh mì que pate không bán được 45 ngày",
        finding: "Bánh mì que pate không có đơn nào từ 01/08/2026 đến 14/09/2026.",
        evidence: [
          {
            label: "Số ngày không bán",
            value: 45,
            format: "number",
            question: "Doanh thu Bánh mì que pate theo tháng?",
          },
        ],
        action:
          "Kiểm tra món này còn trên menu không; nếu còn, thử bán kèm combo hoặc tạm ngưng nhập nguyên liệu.",
        impactVnd: null,
        assumptions: [],
        confidence: "medium",
        feedback: null,
      },
    ],
  },
  year: {
    horizon: "year",
    dataEndsAt: "2026-09-14",
    available: true,
    unavailableReason: null,
    emptyReason: null,
    items: [
      {
        id: "year-product_rising-c18b1383",
        horizon: "year",
        area: "restock",
        signal: "product_rising",
        title: "Tăng nguồn hàng cho Trà sữa trân châu (L)",
        finding:
          "06–08/2026, Trà sữa trân châu (L) bán gấp 3,9 lần cùng kỳ năm ngoái và chiếm 7,6% doanh thu.",
        evidence: [
          {
            label: "06–08/2025",
            value: 21432000,
            format: "money",
            question: "Doanh thu Trà sữa trân châu (L) từ 01/06/2025 đến 31/08/2025 là bao nhiêu?",
          },
          {
            label: "06–08/2026",
            value: 83772000,
            format: "money",
            question: "Doanh thu Trà sữa trân châu (L) từ 01/06/2026 đến 31/08/2026 là bao nhiêu?",
          },
        ],
        action: "Đưa Trà sữa trân châu (L) vào kế hoạch nhập hàng và khuyến mãi cho cả năm tới.",
        impactVnd: null,
        assumptions: [],
        confidence: "high",
        feedback: null,
      },
      {
        id: "year-channel_shift-050a31c8",
        horizon: "year",
        area: "channel",
        signal: "channel_shift",
        title: "Tỷ trọng Cửa hàng đang giảm",
        finding:
          "Tỷ trọng doanh thu của Cửa hàng giảm từ 100,0% (06–08/2025) xuống 84,9% (06–08/2026).",
        evidence: [
          {
            label: "Cửa hàng 06–08/2025",
            value: 100.0,
            format: "percent",
            question: "Doanh thu theo kênh từ 01/06/2025 đến 31/08/2025?",
          },
          {
            label: "Cửa hàng 06–08/2026",
            value: 84.9,
            format: "percent",
            question: "Doanh thu theo kênh từ 01/06/2026 đến 31/08/2026?",
          },
        ],
        action:
          "Xem lại giá, khuyến mãi và giờ phục vụ của Cửa hàng; chuyển bớt nguyên liệu và nhân sự sang các kênh đang tăng.",
        impactVnd: null,
        assumptions: [],
        confidence: "high",
        feedback: null,
      },
      {
        id: "year-returning_customers-6f71ab63",
        horizon: "year",
        area: "customer",
        signal: "returning_customers",
        title: "Giữ chân khách quen",
        finding:
          "Khách có từ 2 đơn trở lên mang về 100,0% doanh thu của các đơn có thông tin khách (09/2025–08/2026).",
        evidence: [
          {
            label: "Doanh thu từ khách quen",
            value: 100.0,
            format: "percent",
            question: "Tỷ lệ khách quay lại từ 01/09/2025 đến 31/08/2026 là bao nhiêu?",
          },
        ],
        action: "Tạo chương trình tích điểm hoặc ưu đãi cho khách quen để giữ tần suất mua.",
        impactVnd: null,
        assumptions: [],
        confidence: "high",
        feedback: null,
      },
    ],
  },
};
