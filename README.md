<div align="center">

<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/shopilot-lockup-dark.svg" />
    <img src="docs/assets/shopilot-lockup-light.svg" alt="Shopilot" width="220" />
  </picture>
</h1>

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

## Mục lục

- [Giới thiệu](#giới-thiệu)
- [Tính năng](#tính-năng)
- [Kết quả đánh giá](#kết-quả-đánh-giá)
- [Kiến trúc](#kiến-trúc)
- [Công nghệ sử dụng](#công-nghệ-sử-dụng)
- [Cài đặt và chạy](#cài-đặt-và-chạy)
- [Kiểm thử](#kiểm-thử)
- [Triển khai](#triển-khai)
- [Tài liệu](#tài-liệu)
- [Tài sản có sẵn](#tài-sản-có-sẵn)
- [Thư viện mã nguồn mở](#thư-viện-mã-nguồn-mở)
- [Công cụ AI đã dùng](#công-cụ-ai-đã-dùng)
- [Nhóm phát triển](#nhóm-phát-triển)

## Giới thiệu

Chủ shop nhỏ có dữ liệu nhưng không có người phân tích. Dữ liệu nằm rải rác ở máy POS, sàn thương mại điện tử, app giao đồ ăn và các file tự ghi, mỗi nơi một cấu trúc. Shopilot gom các file đó vào một chỗ, tự nhận diện ý nghĩa của từng cột, rồi cho chủ shop hỏi về việc kinh doanh bằng tiếng Việt thường ngày.

**Mọi con số đều đến từ kết quả truy vấn.** LLM chỉ lập kế hoạch truy vấn (JSON) và viết lời. Code tự tính kỳ thời gian ("tháng trước", "quý này"…), áp dụng công thức chỉ số đã định nghĩa sẵn, biên dịch thành SQL và chạy trong sandbox DuckDB chỉ đọc ([ADR-0005](adr/0005-qa-architecture.md)). Người dùng luôn xem được cách tính và dữ liệu gốc của từng câu trả lời.

## Tính năng

| Tính năng | Mô tả |
|---|---|
| **Chatbot hỏi đáp** | Hỏi bằng tiếng Việt, kể cả câu nối tiếp ("còn tháng trước thì sao?"); nhận câu trả lời kèm bảng hoặc biểu đồ |
| **Xem cách tính** | Mỗi câu trả lời có kỳ thời gian đã hiểu, công thức, bộ lọc và các dòng dữ liệu gốc |
| **Tổng quan kinh doanh** | Doanh thu, số đơn, giá trị đơn trung bình, số lượng bán (so với kỳ trước); biểu đồ doanh thu theo tháng, top 10 sản phẩm, tỷ trọng kênh bán |
| **Gợi ý chiến lược** | Tự phát hiện sản phẩm tăng mạnh, hàng bán chậm, dịch chuyển kênh, tỷ lệ trả hàng cao, ngày bán mạnh… theo ba tab Hôm nay / Tháng này / Năm nay, kèm bằng chứng và hành động cụ thể |
| **Tải dữ liệu** | Excel (`.xlsx`, `.xls`), CSV, SQL (`CREATE TABLE` + `INSERT`); tối đa 10 file, 20 MB mỗi file; tự đọc ngày, số tiền theo nhiều kiểu ghi và nối bảng đơn hàng với bảng chi tiết |
| **Xác nhận cột và quy tắc** | Gợi ý vai trò từng cột (ngày, số tiền, sản phẩm, kênh, trạng thái…), hỏi chủ shop các câu về cách hiểu dữ liệu (phí giao hàng, dòng trùng, bảng không phải bán hàng) |
| **Gộp tên sản phẩm** | Gợi ý gộp các cách viết khác nhau của cùng một sản phẩm ("Hồng Trà Sữa (m)", "hong tra sua size M") |
| **Quản lý dữ liệu** | Xem bảng, xóa lần tải lên, sửa quy tắc dữ liệu, hoàn tác gộp sản phẩm, xóa workspace |
| **Lịch sử hội thoại** | Lưu, mở lại và xóa các cuộc hội thoại theo từng workspace |
| **Phản hồi gợi ý** | Đánh dấu "Hữu ích" hoặc "Không phù hợp" cho từng gợi ý |
| **Dùng thử ngay** | Vào thẳng "Shop mẫu" (quán đồ uống, ~286.000 dòng dữ liệu), không cần đăng ký |

**Luồng demo chính:** Trang chủ → "Dùng thử ngay" → Tổng quan → hỏi chatbot 3 câu → Xem cách tính → Gợi ý.

Đặc tả đầy đủ: [specs/features.md](specs/features.md), quy tắc nghiệp vụ: [specs/domains.md](specs/domains.md).

## Kết quả đánh giá

Bộ đánh giá gồm **75 câu hỏi** trên Shop mẫu, chia 9 nhóm: tra cứu, so sánh, thời gian tương đối, xếp hạng, nhiều bộ lọc, câu nối tiếp, cách nói thường ngày, câu hỏi không có dữ liệu và chặn tấn công (prompt injection, yêu cầu ghi/xóa dữ liệu).

| Chỉ số | Kết quả | Mục tiêu |
|---|---|---|
| Độ chính xác | **100,0%** (75/75) | ≥ 90% |
| Thời gian trả lời p90 | **7,73 giây** (trung bình 5,35 giây) | < 10 giây |
| Lỗi hệ thống | 0 | |

Chi tiết theo từng nhóm: [docs/evaluation-report.md](docs/evaluation-report.md) (lần chạy 02/12/2026).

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

- **frontend** chỉ hiển thị, không chứa logic nghiệp vụ và không gọi LLM.
- **backend** lo xác thực, phiên đăng nhập, workspace và lịch sử hội thoại; chuyển tiếp file tải lên (dạng stream) và các yêu cầu dữ liệu sang ai-services.
- **ai-services** lo toàn bộ phần dữ liệu: nhập file, danh mục dữ liệu, chỉ số và kỳ thời gian, hỏi đáp, gợi ý; là nơi duy nhất gọi LLM. Mỗi workspace có một file DuckDB riêng; việc cách ly workspace được kiểm soát phía server.

### Cấu trúc thư mục

| Thư mục | Vai trò |
|---|---|
| `frontend/` | Next.js (App Router), giao diện tiếng Việt |
| `backend/` | Fastify + Postgres (Drizzle ORM, migration) |
| `ai-services/` | FastAPI + DuckDB + OpenAI; prompt có phiên bản trong `prompts/`, bộ đánh giá trong `eval/` |
| `packages/api-types/` | Kiểu TypeScript sinh từ `contracts/openapi.yaml` |
| `contracts/` | Hợp đồng API (`openapi.yaml`) và sự kiện (`events.md`) |
| `specs/` | Tầm nhìn sản phẩm, tính năng, quy tắc nghiệp vụ, vai trò người dùng |
| `adr/` | Các quyết định kiến trúc ([danh sách](adr/README.md)) |
| `tasks/` | Mỗi task một file, kèm tiêu chí hoàn thành và trạng thái |
| `docs/` | Tài liệu kỹ thuật, mockup màn hình (`docs/design/`) |
| `infra/` | Docker Compose (local và production), Caddy, script deploy |
| `data/sample/` | Dữ liệu Shop mẫu (chỉ `README.md` và `manifest.json` nằm trong git) |
| `DESIGN.md` | Hệ thống thiết kế: màu, chữ, thành phần, bố cục màn hình |

Chi tiết: [docs/architecture.md](docs/architecture.md).

## Công nghệ sử dụng

| Lớp | Công nghệ |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS v4, Radix UI (shadcn/ui), Recharts, TanStack Query |
| Backend | Node.js 24, Fastify 5, Drizzle ORM, PostgreSQL 17 |
| ai-services | Python 3.12, FastAPI, DuckDB, sqlglot, pandas |
| LLM | OpenAI Responses API với Structured Outputs; embedding để gợi ý gộp sản phẩm |
| Hạ tầng | pnpm workspaces, uv, Docker Compose, Caddy (HTTPS), GitHub Actions, AWS EC2 |

## Cài đặt và chạy

### Yêu cầu

- Node.js 24 + pnpm 11
- Python 3.12 + [uv](https://docs.astral.sh/uv/)
- Docker (Docker Compose)
- OpenAI API key

### Các bước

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
cd ai-services && uv run fastapi dev src/shopilot/main.py   # terminal 1
pnpm dev                                                    # terminal 2: frontend + backend
```

Mở http://localhost:3000. Backend chạy ở cổng 3001, ai-services ở cổng 8000. `GET http://localhost:3001/api/health` trả về `200` khi Postgres và ai-services đều sẵn sàng.

Trên PowerShell, dùng `Copy-Item` thay cho `cp` và `$env:DATABASE_URL = "..."` thay cho `export`. Hướng dẫn chi tiết: [docs/local-development.md](docs/local-development.md).

### Biến môi trường

Tất cả nằm trong file `.env` ở thư mục gốc (mẫu: [.env.example](.env.example)). Không commit file `.env`.

| Biến | Ý nghĩa |
|---|---|
| `OPENAI_API_KEY` | Khóa OpenAI (bắt buộc cho hỏi đáp, nhận diện cột, gợi ý) |
| `OPENAI_MODEL_STRONG`, `OPENAI_MODEL_FAST`, `OPENAI_MODEL_EMBEDDING` | Tên model, cố định theo [ADR-0002](adr/0002-tech-stack.md) |
| `LLM_DAILY_TOKEN_BUDGET` | Ngân sách token OpenAI mỗi ngày (vào + ra) |
| `DATABASE_URL` | Chuỗi kết nối Postgres |
| `AI_SERVICES_URL`, `INTERNAL_TOKEN` | Địa chỉ ai-services và token cho lời gọi nội bộ backend → ai-services |
| `DATA_ROOT` | Thư mục chứa file DuckDB của các workspace |
| `DEMO_EMAIL`, `DEMO_PASSWORD` | Tài khoản demo cố định; để trống để tắt |
| `PUBLIC_DOMAIN`, `PORT`, `HOST`, `LOG_LEVEL` | Tên miền, cổng backend, mức log |

### Dữ liệu mẫu cho "Dùng thử ngay"

Các file dữ liệu mẫu không nằm trong git (để repo nhẹ). Tải file nén chứa 10 file `.xlsx` xuất từ máy POS tại [Google Drive](https://drive.google.com/file/d/1yRHDQd79XuFSYQxgpnvzA0x-31b29sHn/view?usp=sharing), giải nén và đặt 10 file vào thẳng `data/sample/` (không để trong thư mục con), rồi chạy:

```bash
cd ai-services
uv run python scripts/build_sample.py             # sinh don-hang-online.csv (GrabFood, ShopeeFood)
uv run python scripts/build_expected.py           # sinh expected.json (đáp án chuẩn cho bộ đánh giá)
uv run python scripts/build_sample_workspace.py   # nhập qua pipeline thật, ghi {DATA_ROOT}/sample/warehouse.duckdb
```

Bước cuối mất khoảng 5 phút và cần `OPENAI_API_KEY` hợp lệ. Xem [docs/sample-data.md](docs/sample-data.md).

## Kiểm thử

```bash
# TypeScript (frontend, backend): cần Postgres đang chạy và DATABASE_URL
pnpm lint && pnpm typecheck && pnpm test

# Python (ai-services)
cd ai-services
uv run ruff check . && uv run ruff format --check . && uv run pyright
uv run pytest

# Bộ đánh giá: gọi OpenAI thật, ghi kết quả vào eval/results/
uv run python -m eval.run
```

Lời gọi LLM được mock trong unit test và integration test; chỉ bộ đánh giá gọi OpenAI thật. CI (GitHub Actions) chạy lint, typecheck và test cho cả hai phần trên mỗi pull request.

Sau khi sửa `contracts/openapi.yaml`, chạy `pnpm gen:api` để sinh lại kiểu TypeScript và model Pydantic. Không sửa tay các file sinh ra.

## Triển khai

Production chạy một stack Docker Compose (Caddy, frontend, backend, ai-services, Postgres) trên một máy AWS EC2 `t3.medium` ([ADR-0008](adr/0008-contest-hosting-on-t3-medium.md)). Chỉ Caddy mở cổng 80/443; Postgres và ai-services không mở cổng ra ngoài.

```bash
# Trên máy chủ, sau khi CI của commit trên main đã pass
cd /opt/shopilot
infra/deploy.sh <commit-sha>
```

Cài đặt máy chủ: [infra/ec2-setup.md](infra/ec2-setup.md). Vận hành, sao lưu, khôi phục: [docs/runbook.md](docs/runbook.md).

## Tài liệu

| Tài liệu | Nội dung |
|---|---|
| [specs/product-vision.md](specs/product-vision.md) | Tầm nhìn sản phẩm, người dùng mục tiêu |
| [specs/features.md](specs/features.md) | Danh sách tính năng, độ ưu tiên, luồng demo |
| [specs/domains.md](specs/domains.md) | Quy tắc nghiệp vụ: chuẩn hóa dữ liệu, chỉ số, cách hiểu thời gian, ngưỡng gợi ý |
| [docs/architecture.md](docs/architecture.md) | Kiến trúc hệ thống |
| [adr/README.md](adr/README.md) | Các quyết định kiến trúc |
| [contracts/openapi.yaml](contracts/openapi.yaml) | Hợp đồng HTTP API |
| [DESIGN.md](DESIGN.md) | Hệ thống thiết kế giao diện |
| [docs/evaluation-report.md](docs/evaluation-report.md) | Báo cáo bộ đánh giá |
| [AGENTS.md](AGENTS.md) | Quy tắc cho AI coding agent và quy ước code, commit |

## Tài sản có sẵn

| Tài sản | Nguồn |
|---|---|
| Dữ liệu mẫu quán đồ uống (`data/sample/`) | 10 file xuất từ máy POS ([tải tại đây](https://drive.google.com/file/d/1yRHDQd79XuFSYQxgpnvzA0x-31b29sHn/view?usp=sharing)), dữ liệu tổng hợp, không có thông tin khách thật. Đơn GrabFood/ShopeeFood và đáp án chuẩn do nhóm sinh bằng script |
| Bộ 75 câu hỏi đánh giá | Nhóm tự soạn |
| Logo, icon, hình minh họa | Nhóm tự thiết kế (SVG) |
| Mockup màn hình (`docs/design/`) | Tạo bằng Google Stitch |
| Phông chữ | Be Vietnam Pro, Space Grotesk, JetBrains Mono (Google Fonts, OFL) |
| Biểu tượng | lucide (ISC) |

## Thư viện mã nguồn mở

Phiên bản chính xác nằm trong `pnpm-lock.yaml` và `ai-services/uv.lock`.

- **Frontend:** Next.js, React, Tailwind CSS, Radix UI, Recharts, TanStack Query, React Hook Form, Zod, openapi-fetch, Motion, Lenis, lucide-react, clsx, tailwind-merge, class-variance-authority
- **Backend:** Fastify (+ cookie, multipart), fastify-type-provider-zod, Drizzle ORM, node-postgres, @node-rs/argon2, Zod, openapi-fetch
- **ai-services:** FastAPI, Uvicorn, Pydantic, pydantic-settings, DuckDB, sqlglot, pandas, python-calamine, charset-normalizer, python-multipart, email-validator, OpenAI Python SDK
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
