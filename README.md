# Chi Tiêu Gọn (Phiên bản Web tĩnh / PWA — Không cần Server)

Ứng dụng quản lý chi tiêu cá nhân chạy **100% trên trình duyệt** (không cần Node server hay `localhost`).
Chụp hoá đơn → trình duyệt gửi ảnh trực tiếp tới **Google Gemini API** → tự điền số tiền, cửa hàng, ngày, danh mục, thanh toán và ghi chú.

- **Không cần máy chủ (No Backend):** Toàn bộ ứng dụng chỉ là bộ tệp tĩnh trong thư mục `dist/`.
- **Cài đặt như app điện thoại (PWA):** Đưa lên Netlify / Vercel / Cloudflare Pages / GitHub Pages rồi mở trên iPhone (Safari → *Thêm vào MH chính*) hoặc Android (Chrome → *Cài đặt ứng dụng*).
- **An toàn khoá API:** Khoá `GEMINI_API_KEY` nhập 1 lần trong **Cài đặt (bánh răng)**, chỉ lưu trong trình duyệt của điện thoại đó (`localStorage`) và gửi thẳng tới `generativelanguage.googleapis.com`. Không nằm trong mã nguồn hay tệp `dist/`.
- **Sao lưu dễ dàng:** Xuất / Khôi phục toàn bộ dữ liệu chi tiêu qua tệp `.json` ngay trong Cài đặt.

---

## Cách đưa lên mạng miễn phí (không cần chạy localhost)

### Cách nhanh nhất (kéo-thả trong 1 phút — không cần tài khoản GitHub)
1. Chạy lệnh xuất bản tĩnh (hoặc dùng sẵn thư mục `dist/` đã được tạo):
   ```bash
   npm.cmd run build
   ```
2. Mở **Netlify Drop** (<https://app.netlify.com/drop>) hoặc **Cloudflare Pages** (<https://pages.cloudflare.com/> → *Create application* → *Direct Upload*).
3. Kéo-thả thư mục **`dist`** vào trang web → bạn sẽ nhận được đường link `https://ten-app-cua-ban.netlify.app` (hoặc `.pages.dev`).
4. Mở link đó trên điện thoại:
   - Bấm biểu tượng **Cài đặt (⚙️)** ở góc phải trên → dán **Google Gemini API Key** (lấy miễn phí tại <https://aistudio.google.com/apikey>) → bấm **Kiểm tra API key**.
   - Thêm ra màn hình chính điện thoại để mở toàn màn hình như ứng dụng thật!

### Đưa lên GitHub Pages / Vercel
- Đẩy thư mục này lên GitHub, chọn:
  - **Build command:** `npm run build`
  - **Output directory:** `dist`
- Nhờ cấu hình `base: "./"`, app chạy tốt ở cả tên miền gốc lẫn đường dẫn con (`https://<user>.github.io/<repo>/`).

---

## Dùng app

- **＋ → Chụp hoá đơn**: chụp bằng camera điện thoại, hoặc **Chọn ảnh có sẵn**.
- AI điền sẵn các ô (nhãn xanh). Kiểm tra rồi bấm **Lưu khoản chi**.
- Sửa tên cửa hàng một lần → lần sau hoá đơn cùng cửa hàng tự điền đúng tên đó.
- Nếu mất mạng hoặc hết lượt Gemini miễn phí tạm thời → app tự chuyển sang bộ đọc chữ dự phòng ngay trên điện thoại (Tesseract).
- **Cài đặt (⚙️) → Sao lưu & Khôi phục**: tải tệp `.json` về máy để cất giữ hoặc chuyển sang máy mới.

---

## Các lệnh phát triển (nếu bạn muốn sửa giao diện trên máy tính)

| Lệnh | Công dụng |
|---|---|
| `npm.cmd run build` | Xuất bản tĩnh ra thư mục `dist/` để đưa lên mạng |
| `npm.cmd run preview` | Xem thử bản `dist/` tĩnh ngay trên máy |
| `npm.cmd run dev` | Chạy chế độ sửa giao diện |
| `npm.cmd test` | Chạy bài test tự động kiểm tra luồng đọc hoá đơn Gemini |
