# Đặc tả app cá nhân: Tài chính (kho và quỹ) + Tập gym + Ăn uống/calo

> File này là bản giao việc cho AI coding agent.
> Cách dùng: fork repo openGym, đặt file này vào gốc repo, rồi bảo agent: "Đọc `life-app-spec.md` và `CLAUDE.md`, làm Giai đoạn 0".
> Làm từng giai đoạn, mỗi giai đoạn một nhánh, chạy được rồi mới sang giai đoạn sau.

## 1. Mục tiêu

Một app duy nhất trên điện thoại Android, mở mỗi ngày, trả lời 3 câu hỏi trong dưới 10 giây:

1. **Tiền:** hôm nay tôi còn được tiêu bao nhiêu ở từng quỹ?
2. **Ăn:** hôm nay tôi đã nạp bao nhiêu kcal / đạm, còn thiếu bao nhiêu so với mục tiêu?
3. **Tập:** hôm nay tập buổi nào, mức tạ lần trước là bao nhiêu?

Nguyên tắc: một người dùng, dữ liệu nằm trên máy của mình, ghi một khoản chi hoặc một bữa ăn mất tối đa 3 lần chạm, dùng được khi mất mạng, giao diện tiếng Việt, tiền là VND.

Không làm: kết nối ngân hàng, nhiều người dùng, mạng xã hội, quảng cáo, gói trả phí.

## 2. Nền tảng: fork openGym

Repo gốc: https://github.com/DuarteSantos8/openGym (giấy phép **AGPL-3.0**). Fork: https://github.com/hoahxmkt/life-app (remote `upstream` = repo gốc).

Những gì đã xác nhận từ repo (03/12/2026):

- Frontend React + Vite, chạy dạng PWA; backend Node.js trong thư mục `api/`; chạy bằng `docker compose up`.
- Có bản APK Android và bản iOS; có chế độ chỉ dùng trên điện thoại, không cần máy chủ.
- Phần tập gym đã rất đầy đủ: lịch theo thứ hoặc xoay vòng A/B/C, superset, warm-up, deload, cardio theo thời gian và tốc độ, mức tạ điền sẵn từ lần trước, đồng hồ nghỉ, quy tắc tăng tiến, biểu đồ cân nặng có đường mục tiêu, ảnh tiến độ.
- Repo có sẵn `CLAUDE.md`, `CONTRIBUTING.md`, `ROADMAP.md`, và file `api/sources/nutrition.js`.
- (Design bot kiểm tra thêm 03/12) Frontend: React 19, Vite 8, TypeScript 7, Zustand, React Router 7; APK đóng gói bằng Capacitor 8 (`npm run build:mobile`); state lưu localStorage + file trên điện thoại, server lưu JSON theo profile có revision, gộp từng trường khi đồng bộ (`lib/sync-merge.js`, `api/sync-stamps.js`); đã có `locales/vi.js`.

Những gì **chưa xác nhận**, agent phải tự kiểm tra ở Giai đoạn 0:

- APK Android được đóng gói bằng gì và lệnh build (xác nhận lại).
- `api/sources/nutrition.js` đang làm tới đâu.
- Dữ liệu lưu ở đâu và đồng bộ thế nào (để module mới dùng chung cơ chế đó), đặc biệt sync-merge có gộp được danh sách dài theo id (giao dịch, bữa ăn) không.
- App có hệ thống đa ngôn ngữ chưa, tiếng Việt đầy đủ tới đâu.

Quy tắc khi fork:

- **Không sửa lõi phần gym.** Module mới nằm trong thư mục riêng (ví dụ `src/modules/finance`, `src/modules/nutrition`, `api/finance`, `api/nutrition`) để sau này còn kéo cập nhật từ repo gốc.
- Tính năng không dùng (AI coach, OIDC, Strava, thư viện cộng đồng) thì tắt bằng cấu hình, không xóa code.
- AGPL-3.0: dùng cá nhân thì thoải mái. Nếu đưa app cho người khác dùng, kể cả qua mạng, phải công khai mã nguồn bản đã sửa cũng theo AGPL.

## 3. Hồ sơ người dùng (dữ liệu khởi tạo)

Lấy từ 2 file Excel của huấn luyện viên. Mọi con số đều sửa được trong Cài đặt.

| Mục | Giá trị |
|---|---|
| Tuổi / Chiều cao | 27 / 174 cm |
| Cân nặng | bắt đầu 77 kg (18/05/2026), lần ghi gần nhất 71,5 kg |
| Mục tiêu calo | 1.800 – 1.900 kcal/ngày |
| Mục tiêu đạm | 120 – 150 g/ngày |
| Lịch tập | 4 – 5 buổi/tuần + cardio đi bộ dốc 35 phút (4 km/h, dốc 12) |

## 4. Module Tài chính: kho và quỹ

### 4.1 Cấu trúc hai tầng

**Kho** (nhóm lớn) chứa nhiều **Quỹ** (hũ con). Tiền chỉ nằm trong quỹ; số của kho là tổng các quỹ bên trong.

| Cách nạp | Ý nghĩa |
|---|---|
| Cố định | Mỗi kỳ lương nạp đúng một số tiền (tiền nhà, trả nợ) |
| Phần trăm | Nạp theo % của khoản thu |

| Loại quỹ | Hành vi cuối tháng | Hiển thị thêm |
|---|---|---|
| Chi tiêu | Tiền thừa chọn: giữ lại sang tháng sau, hoặc dồn về quỹ Dự phòng | Còn tiêu được hôm nay |
| Tích lũy | Luôn cộng dồn | Mục tiêu và % đạt được |
| Trả nợ | Luôn cộng dồn | Dư nợ còn lại, dự kiến tháng trả xong |
| Đầu tư | Luôn cộng dồn | Tổng vốn đã góp (không theo dõi giá) |

### 4.2 Dữ liệu khởi tạo (thu nhập tham chiếu khoảng 24.000.000đ/tháng)

| Kho | Quỹ | Loại | Cách nạp | Ghi chú |
|---|---|---|---|---|
| Sinh hoạt | Tiền nhà, điện nước | Chi tiêu | Cố định 5.000.000đ | 4,2tr nhà + 800k điện nước dịch vụ |
| Sinh hoạt | Tiền ăn | Chi tiêu | Cố định 3.000.000đ | 50k/bữa, tức 60 bữa |
| Sinh hoạt | Cafe làm việc | Chi tiêu | Cố định 750.000đ | 50k/ngày, 15 ngày/tháng |
| Sinh hoạt | Xăng xe | Chi tiêu | Cố định 200.000đ | |
| Sinh hoạt | Khác (công nghệ) | Chi tiêu | Cố định 500.000đ | Ghi chú cũ ghi "1tr": cần xác nhận |
| Sinh hoạt | Quà tặng | Chi tiêu | Cố định 500.000đ | |
| Dự phòng | Dự phòng | Tích lũy | 4% | Nhận luôn phần tiền chưa phân bổ |
| Dự phòng | Du lịch | Tích lũy | 2% | |
| Mở rộng | Tu hành | Chi tiêu | 4% | |
| Mở rộng | Phóng sinh | Chi tiêu | 2% | |
| Mở rộng | Cho đi | Chi tiêu | 2% | |
| Mở rộng | Học hành, đầu tư công việc | Tích lũy | 6% | |
| Kinh doanh | WeGreat (trả nợ) | Trả nợ | Cố định 7.000.000đ | Cần nhập dư nợ ban đầu |
| Kinh doanh | Đầu tư Bitcoin | Đầu tư | 8% | |

Kiểm tra với thu 24.000.000đ: cố định 16.950.000đ + phần trăm 28% (6.720.000đ) = 23.670.000đ, còn 330.000đ chưa phân bổ, chuyển vào quỹ Dự phòng.

Bảng cũ có ba chỗ lệch, **không nhập nguyên xi**, cần người dùng xác nhận:

- Kho Sinh hoạt ghi tổng 12.950.000đ nhưng 6 quỹ cộng lại là 9.950.000đ (lệch 3.000.000đ).
- Kho Mở rộng ghi tổng 2.000.000đ nhưng 4 quỹ cộng lại là 3.440.000đ.
- Tổng % bốn kho là 99%, không phải 100%.

### 4.3 Hành vi

- **Tự phân bổ khi ghi thu**, theo thứ tự:
  1. Nạp các quỹ **cố định** theo thứ tự ưu tiên (kéo thả để sắp xếp). Quỹ cố định chỉ nạp một lần mỗi tháng: khoản thu thứ hai trong tháng bỏ qua những quỹ đã đủ.
  2. Nạp các quỹ **phần trăm**, tính trên toàn bộ khoản thu.
  3. Phần còn lại vào quỹ mặc định (Dự phòng).
  4. Nếu thu không đủ cho bước 1 và 2: nạp theo thứ tự ưu tiên tới khi hết tiền, liệt kê rõ các quỹ bị thiếu và thiếu bao nhiêu.
- Luôn hiện **bản xem trước** phân bổ trước khi lưu, sửa tay được cho riêng lần đó.
- **Kiểm tra cấu hình:** màn cài đặt hiện "với thu nhập X, kế hoạch dùng hết Y, dư hoặc thiếu Z" ngay khi sửa số.
- **Làm tròn:** tiền là số nguyên đồng; phần lẻ dồn vào quỹ mặc định, tổng luôn khớp khoản thu.
- **Đổi cấu hình không đổi quá khứ:** mỗi lần phân bổ lưu lại quy tắc đã dùng.
- **Ghi chi:** số tiền → quỹ → ghi chú (tùy chọn). Mặc định hôm nay và quỹ dùng gần nhất. Màn chọn quỹ gom theo kho, quỹ hay dùng nổi lên đầu.
- **Chi nhanh theo đơn giá:** quỹ có đơn giá (Tiền ăn 50k/bữa, Cafe 50k/ngày) có nút một chạm "+1 bữa", "+1 cafe", và hiện "còn 23 bữa".
- **Nối với module Ăn uống:** khi ghi bữa ăn có thể nhập luôn số tiền, app tạo khoản chi ở quỹ Tiền ăn (không bắt buộc).
- **Quỹ Trả nợ:** nhập dư nợ ban đầu; mỗi lần trả thì dư nợ giảm; hiện tháng dự kiến trả xong. Khi hết nợ, app hỏi chuyển khoản 7.000.000đ/tháng đó sang quỹ nào.
- **Quỹ Tích lũy:** đặt mục tiêu được, ví dụ Dự phòng = 3 tháng chi của kho Sinh hoạt; app tự tính số tiền mục tiêu từ chi tiêu thật.
- **Chuyển giữa các quỹ:** là giao dịch riêng, có ghi chú lý do.
- **Quỹ âm:** cho phép, tô đỏ, nhắc chuyển tiền từ quỹ khác sang.
- **Giao dịch lặp lại:** lương, tiền nhà, trả nợ. Đến ngày thì tạo bản nháp chờ xác nhận, không tự ghi.
- **Kết tháng:** màn tổng kết từng quỹ chi tiêu (được nạp, đã chi, còn thừa) và xử lý tiền thừa theo cài đặt của quỹ.

### 4.4 Dữ liệu

```
vault(id, name, color, sort)
fund(id, vault_id, name, kind: spend|save|debt|invest,
     fill_mode: fixed|percent, fill_value, priority,
     rollover: keep|sweep_to_default, unit_price?, unit_label?,
     target_amount?, target_rule?, debt_opening?, is_default, sort, active)
txn(id, date, type: income|expense|transfer, amount_vnd, fund_id?, to_fund_id?,
    units?, note, recurring_id?, meal_log_id?, created_at)
allocation(id, txn_id, fund_id, mode_used, value_used, amount_vnd)
recurring(id, template_txn, rule: monthly|weekly, day, next_due, active)
```

Số dư quỹ luôn được tính từ giao dịch, không lưu thành cột riêng.

### 4.5 Màn hình

1. **Các kho:** bốn thẻ kho, chạm để mở các quỹ; mỗi quỹ có số dư, đã chi tháng này, thanh tiến độ.
2. **Thêm nhanh:** bàn phím số lớn, chuyển Thu / Chi / Chuyển; hàng nút chi nhanh theo đơn giá.
3. **Sổ giao dịch:** lọc theo kho, quỹ, tháng; tìm theo ghi chú; sửa và xóa có hoàn tác.
4. **Báo cáo tháng:** kế hoạch so với thực tế theo từng quỹ và từng kho, so với tháng trước.
5. **Cài đặt kho và quỹ:** tên, loại, cách nạp, thứ tự ưu tiên, kèm dòng kiểm tra cấu hình.

## 5. Module Ăn uống / calo

### 5.1 Hành vi

- **Bảng thực phẩm:** nhập sẵn từ sheet "Thành phần dinh dưỡng" (khoảng 45 món, theo 100 g: kcal, tinh bột, béo, đạm). Thêm món riêng được.
- **Thực đơn mẫu:** nhập sẵn 6 menu từ sheet "Danh sách thực phẩm" (4 menu ngày tập, 2 menu ngày nghỉ), mỗi menu 5 bữa: Sáng, Sau tập, Trưa, Tối, Ăn kèm.
- **Ghi bữa ăn**, nhanh dần:
  1. "Ăn theo Menu 2 hôm nay": ghi cả ngày, sửa từng bữa nếu lệch.
  2. Chọn món + số gram (nút 50 / 100 / 150 / 200 / 300 g).
  3. Nhập thẳng kcal và đạm ước lượng cho bữa ăn ngoài; lưu thành món quen.
- **Gợi ý menu theo ngày:** có buổi tập trong lịch thì menu ngày tập, không thì menu ngày nghỉ.
- **Tổng ngày:** kcal và đạm so với khoảng mục tiêu, tô màu: dưới, trong khoảng, vượt.
- **Nhật ký cơ thể:** cân nặng, no/đói 1–10, thèm ăn 1–10. Trung bình cân theo tuần và thay đổi so với tuần trước.
- **Cân nặng chỉ có một nguồn:** dùng dữ liệu cân nặng sẵn có của openGym.

### 5.2 Dữ liệu

```
food(id, name, group, kcal_100g, carb_100g, fat_100g, protein_100g, custom)
meal_template(id, name, day_type: train|rest)
meal_template_item(template_id, slot, food_id?, grams?, free_text?, kcal?, protein?)
meal_log(id, date, slot, food_id?, grams?, label?, kcal, carb, fat, protein)
body_log(date, hunger_1_10, craving_1_10, note)
nutrition_goal(kcal_min, kcal_max, protein_min, protein_max, valid_from)
```

`meal_log` lưu sẵn kcal và macro tại thời điểm ghi.

### 5.3 Lỗi dữ liệu trong file Excel cần xử lý khi nhập

- Ô bị Excel đổi thành ngày: béo Bánh mỳ trắng (44960), đạm Thịt đùi gà có da (45067), béo Thịt heo xay (44978), béo Steak (45450). **Không tự đoán**: đánh dấu "cần kiểm tra".
- Thịt mông lợn có mỡ thiếu một cột. Món `참치` (cá ngừ hộp, khẩu phần 85 g).
- Rau củ và trái cây đang chung nhóm "Tinh bột": tách thành nhóm Rau củ và Trái cây.
- Kiểm tra: kcal ≈ 4×carb + 9×béo + 4×đạm, lệch quá 25% thì đánh dấu.

## 6. Module Tập gym: nhập giáo án vào openGym

Không viết lại, chỉ nhập dữ liệu vào cấu trúc openGym.

- **Khởi động:** cardio 3–4 phút, sau đó chuỗi thân trên hoặc thân dưới; gắn làm warm-up từng routine.
- **Chương trình 5 buổi:** Thân trên, Thân dưới, Đẩy, Chân, Kéo; mỗi buổi 5–8 bài, kết thúc bằng đi bộ dốc 35 phút. Tuần 10 deload.
- **Khối A/B** (sheet "5-8" và "8-12"): Day A, Day B, "Ngày thể lực". A1/A2, B1/B2, C1/C2 là superset. Rep 8 → 10 → 12 rồi tăng tạ (double progression).
- **Lịch sử:** nhập cột "Mức tạ thực tế" làm lịch sử tập.
- Ghi chú kiểu "Skip 1 day" nhập vào ghi chú buổi, không ép thành số.
- Ô rep bị đổi thành ngày (vd 46303): đánh dấu để hỏi lại.
- Ghép tên bài với thư viện openGym theo tên tiếng Anh; không khớp thì tạo bài tự định nghĩa, giữ tên tiếng Việt trong ngoặc.

## 7. Màn hình "Hôm nay"

| Thẻ | Hiển thị | Nút |
|---|---|---|
| Tập | Buổi hôm nay, số bài, hoặc "Ngày nghỉ" | Bắt đầu tập |
| Ăn | kcal và đạm đã nạp / mục tiêu, menu gợi ý | Ghi bữa ăn |
| Tiền | Còn tiêu được hôm nay (quỹ chi tiêu kho Sinh hoạt), chi hôm nay | Ghi khoản chi |

Dưới cùng: việc cần làm trong ngày (chưa cân sáng nay, giao dịch lặp lại chờ xác nhận, quỹ đang âm). Thanh điều hướng: Hôm nay · Tập · Ăn · Tiền · Thêm.

## 8. Cải tiến so với openGym gốc

- Gộp ba mảng vào trang "Hôm nay".
- Ngày tập gợi ý menu tập, ngày nghỉ gợi ý menu nghỉ.
- Tổng kết tuần (sáng Chủ nhật).
- Xuất toàn bộ dữ liệu ra JSON và CSV; nhập lại được.
- Khóa vân tay khi mở mục Tiền (kiểm tra passkey có sẵn).
- Tiếng Việt, `1.250.000đ`, ngày `dd/MM/yyyy`, tuần bắt đầu thứ Hai.

## 9. Lộ trình

| Giai đoạn | Việc | Xong khi |
|---|---|---|
| 0 | Fork, chạy bản gốc trên máy và điện thoại; trả lời các câu "chưa xác nhận" ở mục 2; viết `docs/ARCHITECTURE-NOTES.md` | Mở được app gốc trên Android, có ghi chú kiến trúc |
| 1 | Tài chính: kho và quỹ, thu tự phân bổ, chi, chuyển, sổ giao dịch | Ghi lương 24.000.000đ thì 14 quỹ nhận đúng bảng 4.2, dư 330.000đ vào Dự phòng |
| 2 | Ăn uống: bảng thực phẩm, script nhập Excel, ghi bữa, tổng ngày | Áp Menu 1 ra tổng kcal và đạm; món lỗi được đánh dấu |
| 3 | Nhập giáo án gym và lịch sử mức tạ | Mở buổi "Thân trên" thấy đúng bài, rep, set, mức tạ lần trước |
| 4 | Trang "Hôm nay", điều hướng mới, tiếng Việt | Ba thẻ hiện số liệu thật |
| 5 | Giao dịch lặp lại, báo cáo tháng, tổng kết tuần, xuất/nhập | Xuất rồi nhập lại vào máy trắng ra số liệu y hệt |
| 6 | Đóng gói APK, khóa vân tay, kiểm tra offline | Tắt mạng vẫn ghi được cả ba loại, đồng bộ lại khi có mạng |

## 10. Yêu cầu kỹ thuật

- Đọc `CLAUDE.md` và `CONTRIBUTING.md` của repo, làm theo quy ước sẵn có.
- Tiền lưu bằng số nguyên đồng.
- Mọi phép tính viết thành hàm thuần, có unit test. Trường hợp bắt buộc: thu không đủ cho quỹ cố định, khoản thu thứ hai trong tháng, thu chia không hết, đổi cấu hình giữa tháng, xóa khoản thu đã phân bổ, quỹ bị tắt khi còn số dư, quỹ trả nợ về 0.
- Script nhập Excel chạy lại không sinh trùng, in danh sách dòng bị bỏ qua hoặc đánh dấu.
- Hai file nguồn: `Tuấn Anh_Giáo án_Quyền Đi Gym_4 Buổi.xlsx` và `Tuấn Anh_Theo dõi thực đơn và dinh dưỡng.xlsx`, đặt vào `data/seed/`, **không commit** (thêm vào `.gitignore`).
- Mọi thao tác xóa có hoàn tác hoặc hỏi lại.
- Không thêm dịch vụ bên ngoài, không gửi dữ liệu ra khỏi máy.

## 10b. Stack đã chốt (03/12/2026)

- Giữ stack của openGym: React 19 + Vite 8 + TS 7 + Zustand + React Router + Capacitor, CSS sẵn có. Không thêm Tailwind/coss ui (preflight làm vỡ giao diện gym).
- Không dùng TanStack Query (app local-first, dữ liệu trong Zustand + sync doc). Dùng TanStack Table (+ Virtual nếu cần) cho Sổ giao dịch và Báo cáo tháng. Icon mới: Keyline Icons nếu openGym không có sẵn icon phù hợp.
- React Bits chỉ cho chi tiết nhỏ (đếm số), không WebGL. Biểu đồ: dùng cái openGym có, thiếu thì Recharts.
- Server: Coolify "Viettin Tino" (2 vCPU, 2 GB RAM, dùng chung với 2 site WordPress khách). Không build image trên server: build bằng GitHub Actions → GHCR, Coolify chỉ pull. Cần backup `./data` định kỳ.

## 11. Việc người dùng cần quyết

1. Ba chỗ lệch bảng hũ cũ (4.2), quỹ Khác 500k hay 1tr, dư nợ WeGreat hiện tại.
2. Chạy ở đâu: **đã chốt server Viettin**, đồng bộ qua máy chủ.
3. Giáo án đang dùng: 5 buổi hay khối A/B tuần 5–12.
4. Các ô lỗi bảng dinh dưỡng (5.3).
