<div align="center">

<img src="frontend/public/brand/shopilot-mark.svg" alt="Shopilot" width="72" />

# Shopilot

**Trợ lý phân tích dữ liệu cho chủ shop và doanh nghiệp nhỏ Việt Nam**

Tải lên file Excel/CSV/SQL với bất kỳ cấu trúc nào, rồi hỏi bằng tiếng Việt:
*"Doanh thu tháng trước bao nhiêu, hơn tháng 2 bao nhiêu?"* và nhận câu trả lời đúng đến từng đồng, có thể kiểm chứng.

![Next.js](https://img.shields.io/badge/Next.js_16-000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-000?logo=fastify&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_17-4169E1?logo=postgresql&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![DuckDB](https://img.shields.io/badge/DuckDB-FFF000?logo=duckdb&logoColor=black)
![OpenAI](https://img.shields.io/badge/OpenAI_API-412991?logo=openai&logoColor=white)

</div>

## Giới thiệu

Chủ shop nhỏ có dữ liệu nhưng không có người phân tích. Shopilot gom các file rời rạc (máy POS, sàn, file tự ghi) vào một chỗ và cung cấp:

- **Chatbot hỏi đáp** (tính năng chính): hỏi bằng tiếng Việt thường ngày, nhận câu trả lời kèm bảng hoặc biểu đồ, xem được cách tính và dữ liệu gốc.
- **Tổng quan kinh doanh**: các chỉ số chính và xu hướng ngay sau khi tải dữ liệu.
- **Gợi ý chiến lược**: tự phát hiện sản phẩm tăng mạnh, hàng bán chậm, dịch chuyển kênh, tỷ lệ trả hàng cao… kèm hành động cụ thể.
- **Dùng thử ngay** với "Shop mẫu" có sẵn dữ liệu, không cần đăng ký.

**Mọi con số đều đến từ kết quả truy vấn.** LLM chỉ lập kế hoạch truy vấn (JSON) và viết lời; code tự tính kỳ thời gian, biên dịch thành SQL và chạy trong sandbox DuckDB chỉ đọc ([ADR-0005](adr/0005-qa-architecture.md)).

Bộ đánh giá 65 câu hỏi: độ chính xác **93,8%**, thời gian trả lời p90 **9,57 giây** ([báo cáo](docs/evaluation-report.md)).

## Kiến trúc

```mermaid
flowchart LR
    U[Trình duyệt] --> FE[frontend<br/>Next.js]
    FE -->|/api/v1| BE[backend<br/>Fastify]
    BE --> PG[(Postgres<br/>tài khoản, hội thoại)]
    BE -->|HTTP nội bộ| AI[ai-services<br/>FastAPI]
    AI --> DK[(DuckDB<br/>1 file / workspace)]
    AI --> OA[OpenAI API]
```

| Thư mục | Vai trò |
|---|---|
| `frontend/` | Giao diện tiếng Việt |
| `backend/` | Xác thực, workspace, lịch sử hội thoại; chuyển file tải lên sang ai-services |
| `ai-services/` | Nhập dữ liệu, chỉ số, hỏi đáp, gợi ý; mọi lời gọi LLM |
| `contracts/`, `specs/`, `adr/` | Hợp đồng API, quy tắc nghiệp vụ, quyết định kiến trúc |

Chi tiết: [docs/architecture.md](docs/architecture.md).

## Công nghệ sử dụng

| Lớp | Công nghệ |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS v4, Radix UI (shadcn/ui), Recharts, TanStack Query |
| Backend | Node.js 24, Fastify 5, Drizzle ORM, PostgreSQL 17 |
| ai-services | Python 3.12, FastAPI, DuckDB, sqlglot, pandas |
| LLM | OpenAI Responses API với Structured Outputs |
| Hạ tầng | pnpm workspaces, uv, Docker Compose, GitHub Actions |

## Cách chạy

**Yêu cầu:** Node.js 24 + pnpm 11, Python 3.12 + uv, Docker, OpenAI API key.

```bash
# 1. Cài đặt
pnpm install
cd ai-services && uv sync && cd ..
cp .env.example .env              # rồi điền OPENAI_API_KEY

# 2. Postgres + migration
docker compose -f infra/docker-compose.yml up -d postgres
export DATABASE_URL=postgresql://shopilot:shopilot-local@localhost:5433/shopilot
pnpm --filter backend db:migrate

# 3. Chạy (hai terminal)
cd ai-services && uv run fastapi dev src/shopilot/main.py
pnpm dev
```

Mở http://localhost:3000. Backend chạy ở cổng 3001, ai-services ở cổng 8000.

Trên PowerShell, dùng `Copy-Item` thay cho `cp` và `$env:DATABASE_URL = "..."` thay cho `export`.

**Dữ liệu mẫu cho "Dùng thử ngay":** đặt 10 file POS vào `data/sample/`, rồi trong `ai-services/` chạy lần lượt `scripts/build_sample.py`, `scripts/build_expected.py`, `scripts/build_sample_workspace.py` (bằng `uv run python ...`). Xem [docs/sample-data.md](docs/sample-data.md).

**Kiểm thử:**

```bash
pnpm lint && pnpm typecheck && pnpm test
cd ai-services && uv run pytest
uv run python -m eval.run         # bộ đánh giá, gọi OpenAI thật
```

## Tài sản có sẵn

| Tài sản | Nguồn |
|---|---|
| Dữ liệu mẫu quán đồ uống (`data/sample/`) | 10 file xuất từ máy POS, dữ liệu tổng hợp, không có thông tin khách thật. Đơn GrabFood/ShopeeFood và đáp án chuẩn do nhóm sinh bằng script |
| Bộ 65 câu hỏi đánh giá | Nhóm tự soạn |
| Logo, icon, hình minh họa | Nhóm tự thiết kế (SVG) |
| Mockup màn hình (`docs/design/`) | Tạo bằng Google Stitch |
| Phông chữ | Be Vietnam Pro, Space Grotesk, JetBrains Mono (Google Fonts, OFL) |
| Biểu tượng | lucide (ISC) |

## Thư viện mã nguồn mở

Phiên bản chính xác nằm trong `pnpm-lock.yaml` và `ai-services/uv.lock`.

- **Frontend:** Next.js, React, Tailwind CSS, Radix UI, Recharts, TanStack Query, React Hook Form, Zod, openapi-fetch, Motion, Lenis, lucide-react, clsx, tailwind-merge, class-variance-authority
- **Backend:** Fastify (+ cookie, multipart), fastify-type-provider-zod, Drizzle ORM, node-postgres, @node-rs/argon2
- **ai-services:** FastAPI, Uvicorn, Pydantic, DuckDB, sqlglot, pandas, python-calamine, charset-normalizer, python-multipart, email-validator, OpenAI Python SDK
- **Công cụ phát triển:** TypeScript, ESLint, Prettier, Vitest, Testing Library, MSW, Playwright, openapi-typescript, datamodel-code-generator, ruff, pyright, pytest

Tất cả dùng giấy phép MIT, BSD, Apache-2.0 hoặc tương đương.

## Công cụ AI đã dùng

| Công cụ | Dùng để |
|---|---|
| **OpenAI API** (trong sản phẩm) | Lập kế hoạch truy vấn, nhận diện vai trò cột, viết câu trả lời và gợi ý; embedding để gợi ý gộp tên sản phẩm. Prompt ở [ai-services/prompts/](ai-services/prompts/) |
| **Claude Code** (phát triển) | Viết mã, test, rà soát code và tài liệu, theo quy tắc trong [AGENTS.md](AGENTS.md). Commit có AI tham gia ghi `Co-Authored-By: Claude` |
| **Google Stitch** (thiết kế) | Mockup màn hình và hệ thống thiết kế [DESIGN.md](DESIGN.md) |

## Nhóm phát triển

- Trần Đức Quân
- Nguyễn Thái Bảo
