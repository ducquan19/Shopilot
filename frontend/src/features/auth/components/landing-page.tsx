import { BadgeCheckIcon, LightbulbIcon, MessageSquareTextIcon } from "lucide-react";

import { BarList } from "@/components/charts/bar-list-card";
import { PublicNav } from "@/components/shell/public-nav";
import { AnswerCard } from "@/components/ui/answer-card";
import { ChatUserBubble } from "@/components/ui/chat-user-bubble";

import { TryNowButton } from "./try-now-button";

const BENEFITS = [
  {
    icon: MessageSquareTextIcon,
    title: "Hỏi như nói chuyện",
    text: "Đặt câu hỏi bằng tiếng Việt hàng ngày về doanh thu, sản phẩm hay kênh bán mà không cần biết công thức hay SQL.",
  },
  {
    icon: BadgeCheckIcon,
    title: "Số liệu kiểm chứng được",
    text: "Mỗi câu trả lời đều kèm bảng Xem cách tính, chỉ rõ khoảng thời gian, nguồn file và số dòng dữ liệu đã dùng.",
  },
  {
    icon: LightbulbIcon,
    title: "Gợi ý chiến lược",
    text: "Phát hiện sớm sản phẩm giảm doanh thu, nhu cầu nhập hàng theo mùa và cơ hội tăng giá trị đơn hàng.",
  },
] as const;

const STEPS = [
  {
    title: "1. Tải file Excel, CSV hoặc SQL",
    text: "Xuất file đơn hàng từ Shopee, TikTok Shop hoặc sổ bán hàng và kéo thả trực tiếp vào Shopilot.",
  },
  {
    title: "2. Xác nhận các cột quan trọng",
    text: "Shopilot tự nhận dạng cột ngày đặt, sản phẩm, số lượng, số tiền và gợi ý gộp các sản phẩm trùng tên.",
  },
  {
    title: "3. Hỏi và nhận đề xuất",
    text: "Xem tổng quan doanh thu ngay lập tức, hỏi đáp bằng tiếng Việt và theo dõi các đề xuất hành động cụ thể.",
  },
] as const;

/** Product preview with the sample question and answer from DESIGN.md → Screens 1 (static). */
function Preview() {
  return (
    <div
      aria-label="Ví dụ hỏi đáp"
      role="img"
      className="flex flex-col gap-md rounded-lg border border-outline bg-background p-lg shadow-overlay"
    >
      <ChatUserBubble>Tháng vừa rồi doanh thu cao hơn tháng 2 bao nhiêu?</ChatUserBubble>
      <AnswerCard
        meta="Dữ liệu đến 15/11/2026"
        visual={
          <div className="rounded-md border border-outline bg-background p-md">
            <BarList
              highlightIndex={1}
              data={[
                { label: "02/2026", value: 141_250_000 },
                { label: "10/2026", value: 182_450_000 },
              ]}
            />
          </div>
        }
        onShowCalculation={undefined}
      >
        Doanh thu tháng 10/2026 là <strong>182.450.000đ</strong>, cao hơn tháng 2/2026 là{" "}
        <strong>41.200.000đ</strong> (<strong>+29,2%</strong>).
      </AnswerCard>
      <p className="self-end text-title-md text-primary">Xem cách tính</p>
    </div>
  );
}

/** Trang chủ (public): hero with "Dùng thử ngay", benefits and how it works (F02, DESIGN.md → Screens 1). */
export function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicNav />
      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-xxl px-lg py-xxl xl:px-xl">
        <section className="grid grid-cols-2 items-center gap-xxl">
          <div className="flex flex-col gap-lg">
            <h1 className="text-headline-lg text-balance">
              Nhà phân tích dữ liệu riêng cho cửa hàng của bạn
            </h1>
            <p className="max-w-[560px] text-body-lg text-on-surface-muted">
              Tải file bán hàng lên, hỏi bằng tiếng Việt, nhận câu trả lời đúng từng đồng và gợi ý
              nên làm gì tiếp theo.
            </p>
            <TryNowButton className="w-64" caption="Không cần đăng ký · Có sẵn dữ liệu mẫu" />
          </div>
          <Preview />
        </section>

        <section aria-label="Lợi ích" className="grid grid-cols-3 gap-md">
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <article
              key={title}
              className="flex flex-col gap-sm rounded-lg border border-outline bg-surface p-lg shadow-card"
            >
              <span className="inline-flex size-10 items-center justify-center rounded-md bg-primary-container text-primary">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <h2 className="text-title-md">{title}</h2>
              <p className="text-body-md text-on-surface-muted">{text}</p>
            </article>
          ))}
        </section>

        <section aria-labelledby="how-it-works" className="flex flex-col gap-lg">
          <h2 id="how-it-works" className="text-headline-md">
            Cách hoạt động
          </h2>
          <ol className="grid grid-cols-3 gap-md">
            {STEPS.map((step) => (
              <li key={step.title} className="flex flex-col gap-sm border-t-2 border-primary pt-md">
                <h3 className="text-title-md">{step.title}</h3>
                <p className="text-body-md text-on-surface-muted">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>
      <footer className="border-t border-outline bg-surface px-lg py-lg text-center text-label-md text-on-surface-muted">
        Shopilot · MoMo Tech Contest 2026
      </footer>
    </div>
  );
}
