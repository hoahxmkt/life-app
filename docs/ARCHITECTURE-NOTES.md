# Ghi chú kiến trúc cho life-app (Giai đoạn 0)

Fork `hoahxmkt/life-app` từ openGym 1.4.6 (commit `97f0c919`). File này trả lời các câu "chưa xác
nhận" ở mục 2 của [`life-app-spec.md`](../life-app-spec.md) và ghi lại cách deploy. Mọi kết luận
dưới đây đã kiểm tra trên code và chạy thử trên Mac mini ngày 03/12/2026, đường dẫn file để đối chiếu.

## 0. Đã chạy được gì

| Việc | Kết quả |
|---|---|
| `docker compose up -d --build` (OrbStack, cổng 8090) | Chạy được, cả `api` và `web` báo healthy. RAM lúc không tải: api ~51 MB, web ~9 MB. Image: web 576 MB, api 286 MB |
| `cd api && node server.js` + `cd frontend && npx vite` | Chạy được, mở app ở chế độ khách, đổi sang tiếng Việt hiện đúng (tuần bắt đầu T2, nút "Tải giáo án mẫu", "Tự tạo kế hoạch tập"...) |
| `npm run build:mobile` | Phần web chạy được (vite build, chép 6.554 ảnh và 6.554 animation 180 px vào `dist/`). Bước `cap sync` dừng ở iOS vì máy không có CocoaPods; chạy riêng `npx cap sync android` thì xong, `check-mobile-bundle.mjs` báo OK, thư mục `android/app/src/main/assets/public` nặng 271 MB |
| Gradle ra APK | **Chưa chạy được**: máy không có JDK và Android SDK (xem mục 1) |
| Compose cho Coolify (`deploy/viettin/`) | Chạy thử ở local bằng image vừa build: api 48/256 MB, web 9/96 MB, backup 2/32 MB, healthcheck xanh, script backup tạo được file `.tar.gz` |

## 1. APK Android đóng gói thế nào

- **Capacitor 8** (`frontend/capacitor.config.json`, `@capacitor/android` 8.5). Vỏ Android là
  `frontend/android/` (Java, Gradle 8.14.3, `compileSdk`/`targetSdk` 36, `minSdk` 24). Bản web build
  với `VITE_MOBILE=1` được chép vào `android/app/src/main/assets/public`, chạy trong WebView.
- Có 4 kênh (product flavor) trong `android/app/build.gradle`: `sideload` (mặc định, APK tự cài),
  `play`, `fdroid`, `offline` (appId thêm `.offline`). Dùng `sideload`.
- `appId` của fork là **`vn.byfocus.lifeapp`** (chủ đồng ý 04/12/2026), nên APK này cài song song
  được với openGym gốc (`ch.duartesantos.opengym`). Chỉ đổi `applicationId` (app và đồng hồ Wear OS,
  hai cái phải trùng nhau), `appId` trong `capacitor.config.json` và hai chuỗi `package_name`,
  `custom_url_scheme`. `namespace` Java vẫn là `ch.duartesantos.opengym` để không phải dời file Java,
  tránh xung đột khi kéo cập nhật từ upstream. Tên hiển thị vẫn là "openGym", đổi ở Giai đoạn 6.
- App tự kiểm tra cập nhật từ GitHub Releases của `DuarteSantos8/openGym` (`src/lib/update.js`).
  Bản fork build với `VITE_UPDATE_REPO=hoahxmkt/life-app` để không bị mời cài bản gốc.

Lệnh build (theo `docs/MOBILE.md`):

```sh
cd frontend
npm ci --cache /tmp/npm-cache          # ~/.npm thuộc root trên máy này
VITE_UPDATE_REPO=hoahxmkt/life-app npm run build:mobile   # hoặc: VITE_MOBILE=1 vite build && node ../scripts/catalogue/stage-media.mjs dist && npx cap sync android
cd android && ./gradlew assembleSideloadDebug          # APK debug, cài thẳng được
# bản phát hành: ./gradlew assembleSideloadRelease rồi zipalign + apksigner với keystore riêng
adb install -r app/build/outputs/apk/sideload/debug/app-sideload-debug.apk
```

Đã cài trên Mac mini (04/12/2026), không cần sudo:

| Thành phần | Cách cài | Vị trí |
|---|---|---|
| JDK 21 | `brew install openjdk@21` (bản cask temurin là .pkg, cần sudo) | `JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home` |
| Android command-line tools | tải zip từ dl.google.com (brew cask bị đứt mạng giữa chừng) | `~/Library/Android/sdk/cmdline-tools/latest` |
| Platform 36, build-tools 36.0.0 | `sdkmanager "platforms;android-36" "build-tools;36.0.0"` | `ANDROID_HOME=~/Library/Android/sdk` |

Build đầu tiên `./gradlew :app:assembleSideloadDebug` mất 21 phút (tải Gradle và thư viện), các lần sau
nhanh hơn nhiều. Biến môi trường cần trước khi chạy Gradle:

```sh
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
export ANDROID_HOME=~/Library/Android/sdk
```

APK debug đầu tiên (246 MB, có sẵn animation 180 px): `~/Projects/life-app-builds/life-app-0.0-appid-debug.apk`.
Bản debug có gói `vn.byfocus.lifeapp.test` (build type debug tự thêm `.test`), nên cài song song được với
bản phát hành `vn.byfocus.lifeapp` sau này.

`adb` đã có sẵn (`/opt/homebrew/bin/adb`), nên khi có APK là cài lên điện thoại qua USB được ngay.
Animation trong repo chỉ có cỡ 180 px (giấy phép Gym visual, `NOTICE.md`), APK tự build sẽ dùng cỡ này.

## 2. `api/sources/nutrition.js` làm tới đâu, có tái dùng cho module Ăn không

- Đây chỉ là **một cái móc đọc số liệu từ app khác**, phục vụ tính năng huấn luyện viên (`TRAINERS=on`,
  `docs/TRAINERS.md`): khi trainer mở hồ sơ học viên, server hỏi openNutrition (một app riêng của
  tác giả) bằng token `summary:read` để lấy tổng kcal/đạm/tinh bột/béo theo ngày. Mặc định là
  `nullSource` (không có gì). Chỉ bật khi `NUTRITION_SOURCE=opennutrition` và `NUTRITION_URL`.
- **Không có** bảng thực phẩm, bữa ăn, ghi chép hay giao diện ăn uống nào. Không lưu gì vào state.
- **Tái dùng được ít**: lấy lại *hình dạng dữ liệu một ngày* `{ date, kcal, protein, carbs, fat,
  target: { kcal, protein } }` (hàm `cleanDay`) làm định dạng tổng ngày của module Ăn. Nếu sau này
  muốn trainer/coach đọc được số liệu ăn, viết một `localSource` theo đúng giao diện
  `status()/getSummary()` đọc từ state của chính mình thay vì gọi openNutrition. Ngoài ra module Ăn
  viết mới hoàn toàn ở frontend.
- Cân nặng: đã có sẵn trong openGym (`S.bodyweight`, `lib/weigh-ins.js`, `lib/bodyweight.js`, mục
  tiêu cân nặng). Module Ăn đọc từ đó, không tạo nguồn cân thứ hai (đúng yêu cầu 5.1).

## 3. Dữ liệu lưu và đồng bộ thế nào

**Lưu:** toàn bộ dữ liệu một hồ sơ là **một object `S`** trong Zustand (`src/store/useStore.js`):

1. `localStorage['gym_state_v1']` (toàn bộ `S` dạng JSON) sau mỗi thay đổi;
2. trên điện thoại thêm một file trong bộ nhớ riêng của app (`lib/mobile.js`, `nativeSave`), vì
   WebView có thể bị xoá storage;
3. nếu đã đăng nhập: đẩy lên server (debounce) bằng `PUT /api/data` (`lib/api.js`). Server lưu
   `DATA_DIR/state-<uid>.json`, ghi tạm rồi đổi tên (`api/durable.js`). Tài khoản, passkey ở `db.json`.

Khoá lạ không bị mất: `loadState()` làm `Object.assign(clone(DEF), saved)`, nên một khoá mới như
`S.finTxns` vẫn được lưu, đẩy lên server và xuất trong file backup JSON.

**Đồng bộ:** mỗi hồ sơ có số revision. Thiết bị PUT kèm `baseRev`; nếu thiết bị khác đã ghi trước
thì server trả 409 kèm bản hiện tại, client gộp bằng `lib/sync-merge.js` (`mergeStates`) rồi gửi lại.
Mọi thay đổi đi qua `useStore.update(mut)`, hàm này gọi `stampChange` để đóng dấu thời gian cho
từng trường / từng mục bị sửa.

### sync-merge có gộp được danh sách dài theo id không?

**Có, nhưng chỉ với những khoá được khai báo.** Có ba cơ chế:

| Cơ chế | Áp cho | Cách gộp |
|---|---|---|
| Danh sách có id (`unionById` + `_f` từng trường) | `workouts`, `routines`, `customEx`... | Viết riêng cho từng khoá trong `mergeStates`, kèm `deleted` cho xoá |
| **Map có dấu thời gian (`STAMPED_MAPS`)** | `activities`, `recoverySessions`, `dayNotes`, `dayPhotos`, `journalFolders`... | Hợp các khoá; khoá nào cả hai bên đều có thì lấy bản có `_ts` mới hơn. **Xoá = ghi đè bằng `{ _ts }` rỗng** (tombstone), không xoá khoá |
| Khoá thường không khai báo | mọi khoá lạ, ví dụ `S.finance` | Cả khoá được coi là **một giá trị**: bên nào sửa sau thắng **toàn bộ** |

Nghĩa là nếu đặt `S.finance = { txns: [...] }` thì hai máy cùng ghi chi lúc mất mạng sẽ **mất giao
dịch của một máy**. Cách đúng là dùng `STAMPED_MAPS`, đúng như `activities` (`lib/activities.js`)
đang làm: `S.<khoá> = { '<id>': { ...dữ liệu, _ts } }`. `stampChange` tự đóng `_ts` cho mục bị sửa,
merge tự hợp theo id, reset hồ sơ tự xoá (`RESET_MAPS` bao gồm `STAMPED_MAPS`).

### Module mới cắm vào đâu mà không sửa lõi gym

- **Một thay đổi nhỏ bắt buộc ở lớp đồng bộ** (không phải lõi gym): thêm tên khoá mới vào
  `STAMPED_MAPS` và `OWN_MERGE` ở **cả hai** file `frontend/src/lib/sync-merge.js` và
  `api/sync-stamps.js` (code tồn tại hai lần có chủ ý, có test `sync-stamps-parity.test.js`). Đó là
  thay đổi duy nhất ngoài thư mục module; khi kéo cập nhật từ upstream chỉ có thể xung đột ở đúng
  hai dòng mảng này.
- Đề xuất các khoá, tất cả là map `id → { ..., _ts }`, tiền là số nguyên đồng:
  - Tài chính: `finVaults`, `finFunds`, `finTxns` (giao dịch, kèm luôn `alloc: [{ fund, mode, value,
    amount }]` của chính nó để "đổi cấu hình không đổi quá khứ" và không cần bảng `allocation` rời),
    `finRecurring`.
  - Ăn uống: `foods` (chỉ món tự thêm; bảng 45 món nhập sẵn là dữ liệu tĩnh trong code), `mealTemplates`,
    `mealLogs`, `bodyLogs` (khoá = ngày `yyyy-mm-dd`), `nutritionGoals` (khoá = `valid_from`).
- Cài đặt nhỏ (khoá vân tay bật/tắt, quỹ mặc định...) để trong một map như `finSettings` và thêm vào
  `PER_KEY` nếu cần gộp từng mục; không thì để là khoá thường (bên sửa sau thắng, chấp nhận được).
- Ghi dữ liệu luôn qua `useStore.getState().update(S => { ... })`, không gọi `set` trực tiếp. Mỗi
  module có `src/modules/<tên>/store.js` chứa các action bọc quanh `update`, không thêm action vào
  `useStore.js`.
- Giao diện: thêm `<Route>` trong `App.jsx` (vài dòng) và tab trong thanh điều hướng ở Giai đoạn 4.
  Có thể gắn module mới vào hệ thống `lib/modules.js` (Cài đặt → Mô-đun) để bật/tắt như các mô-đun sẵn có.
- **Giới hạn kích thước cần biết:** server nhận tối đa 5 MiB mỗi lần PUT (`MAX_BODY`, sau khi giải
  nén), và `localStorage` của WebView khoảng 5 triệu ký tự cho **cả** `S`. Ước tính: 15 giao dịch/ngày
  × ~180 byte ≈ 1 MB/năm, 6 bữa/ngày × ~150 byte ≈ 0,35 MB/năm, cộng lịch sử gym. Đủ cho 2–3 năm; sau
  đó cần lưu trữ năm cũ ra file riêng hoặc chuyển dữ liệu lớn sang IndexedDB. Ghi nhận từ giờ,
  chưa phải làm ở Giai đoạn 1.

## 4. i18n tiếng Việt đầy đủ tới đâu

- Có hệ thống đa ngôn ngữ (`lib/i18n.js`, `lib/i18n-core.js`), khoá là câu tiếng Anh. `locales/vi.js`
  có **đủ 5.971/5.971 khoá** (`node scripts/check-locales.mjs` báo 26 locale, mỗi locale 5.971
  khoá, khớp nhau). 106 khoá giữ nguyên tiếng Anh nhưng đều là thuật ngữ (Superset, AMRAP, EMOM, Passkey, km...).
- Định dạng số/ngày theo `vi-VN` (`Intl`), tuần bắt đầu thứ Hai (đã thấy trên màn hình). Chưa có
  định dạng tiền: module Tài chính tự viết hàm `formatVnd(1250000) → "1.250.000đ"`.
- **Thiếu:** tên và hướng dẫn bài tập (5.632 bài) **không có tiếng Việt** (`catalogue/i18n/` và
  `src/exercise-names/` không có `vi`), nên tên bài hiện bằng tiếng Anh. Giai đoạn 3 giữ tên Việt
  trong ngoặc ở bài tự định nghĩa như đặc tả.
- Chuỗi mới của module mới: thêm vào **mọi** file trong `locales/` (CI chạy `check-locales.mjs`),
  hoặc để module dùng file chuỗi riêng tiếng Việt (app một người dùng, giao diện tiếng Việt). Đề xuất
  cách thứ hai cho module mới để không phải sửa 26 file locale, tránh xung đột khi kéo upstream.
- Server: đặt `DEFAULT_LANG=vi` để màn đăng nhập và hồ sơ mới mặc định tiếng Việt.

## 5. Tắt AI coach, OIDC, Strava, thư viện cộng đồng bằng cấu hình

Tất cả tắt được mà không xoá code. Phía server (biến môi trường của container `api`):

| Tính năng | Mặc định | Cách tắt chắc chắn |
|---|---|---|
| AI Coach | Tắt cho tới khi admin bật | `COACH_DISABLED=1` (công tắc khẩn, thắng cả admin); image `default` không chứa runtime AI |
| OIDC | Tắt | Không đặt `OIDC_ISSUER` / `OIDC_CLIENT_ID` |
| Strava, webhook | Tắt | Không đặt `INTEGRATIONS` |
| Thư viện cộng đồng | Tắt | Không đặt `LIBRARY` |
| Trainer/phòng gym | Tắt | Không đặt `TRAINERS` |
| MCP qua HTTPS | Tắt | Không đặt `COMPOSE_PROFILES=mcp` / `MCP` |
| API token theo phạm vi | **Bật** | `API_TOKENS=off` |
| Chế độ khách | **Bật** | `ALLOW_GUEST=0` |
| Đăng ký tự do | **Bật** | Tạo hồ sơ mình xong thì `INVITE_ONLY=1` |
| Thống kê Umami | Tắt | Không đặt `VITE_UMAMI_SRC` / `VITE_UMAMI_ID` lúc build |

Phía app (trên điện thoại ở chế độ không server, Coach chạy trên máy bằng khoá API riêng): tắt mô-đun
trong **Cài đặt → Mô-đun** (`lib/modules.js`): `coach`, `community`, `integrations`, và tuỳ ý
`seasonal`, `watch`, `checkin`. Lựa chọn này đồng bộ theo từng khoá. Nếu muốn mặc định tắt sẵn cho
hồ sơ mới, Giai đoạn 4 có thể ghi `S.modules = { coach: false, community: false, ... }` một lần khi
khởi tạo hồ sơ life-app, không cần sửa `modules.js`.

## 6. Passkey / sinh trắc học có dùng để khoá mục Tiền không

**Có, và đã có sẵn đúng thứ cần trên điện thoại.**

- `src/lib/device-auth.js` gọi plugin native `DeviceAuth` (Android: `DeviceAuthPlugin.java` với
  `BiometricPrompt`; iOS: `LocalAuthentication`). Hiện chỉ dùng để xác nhận trước khi xoá tài khoản.
  Hàm `confirmDeviceOwner(reason)` trả `'ok' | 'none' | 'cancelled' | 'failed'`: gọi lại nguyên hàm
  này khi mở tab Tiền, không cần plugin mới. Hoạt động cả khi không có server.
- Trên web/PWA không có plugin đó. Có thể dùng passkey: gọi `navigator.credentials.get()` với
  `userVerification: 'required'` dựa trên các route đăng nhập passkey sẵn có của server (cần server,
  cần mạng). Đề xuất: khoá vân tay chỉ bật trên APK; trên web thì dựa vào phiên đăng nhập.
- Lưu ý: đây là **khoá giao diện**, không mã hoá dữ liệu. Dữ liệu tiền vẫn nằm trong `S` cùng file
  localStorage/server như dữ liệu gym.

## 7. Cấu trúc thư mục đề xuất

```
frontend/src/modules/
  finance/
    model.ts            kiểu dữ liệu (Vault, Fund, Txn, Recurring), id, hằng số
    allocate.ts         hàm thuần: phân bổ khoản thu (cố định → % → dư về mặc định, thiếu tiền)
    allocate.test.ts    các ca bắt buộc ở mục 10 của đặc tả
    balance.ts          số dư quỹ/kho tính từ giao dịch (không lưu số dư)
    month-close.ts      kết tháng, tiền thừa giữ lại hoặc dồn về Dự phòng
    debt.ts             dư nợ, tháng dự kiến trả xong
    format.ts           formatVnd, parse số tiền
    seed.ts             14 quỹ, 4 kho của bảng 4.2
    store.js            action bọc quanh useStore.update (addTxn, transfer, undo...)
    strings.vi.js       chuỗi giao diện
    views/              Vaults.jsx, QuickAdd.jsx, Ledger.jsx, MonthReport.jsx, FundSettings.jsx
    components/
  nutrition/
    model.ts, foods-seed.ts (45 món, có cờ "cần kiểm tra"), templates-seed.ts (6 menu)
    totals.ts (+ test)  tổng ngày, so khoảng mục tiêu, kiểm tra kcal ≈ 4C + 9F + 4P
    store.js, strings.vi.js, views/, components/
  today/                trang "Hôm nay" (Giai đoạn 4)
scripts/life/
  import-nutrition-xlsx.mjs   đọc data/seed/*.xlsx, chạy lại không trùng, in dòng bị đánh dấu
  import-gym-xlsx.mjs
api/finance/, api/nutrition/   CHƯA cần: dữ liệu đi trong tài liệu đồng bộ sẵn có, server không phải
                                hiểu nó. Chỉ tạo khi có việc phía server (ví dụ nhắc giao dịch lặp
                                lại bằng Web Push). Khi tạo, phải thêm dòng COPY vào api/Dockerfile
                                (Dockerfile chép từng thư mục một) và khai route trong openapi.yaml.
```

Ghi chú: TypeScript từng bước đã có (`docs/dev/TYPESCRIPT.md`), file mới viết `.ts`/`.tsx`, import có
đuôi thật (`./allocate.ts`). Test chạy bằng vitest sẵn có (`npx vitest run src/modules`). Script đọc
Excel cần một thư viện đọc xlsx: chỉ để ở `scripts/`, không đưa vào bundle app.

## 8. Deploy lên Viettin

Server: Coolify "Viettin Tino" 103.241.43.28, 2 vCPU, 2 GB RAM (còn ~1 GB), dùng chung với 2 site
WordPress của khách, Traefik của Coolify đứng trước. **Chưa deploy, chưa tạo gì trên Coolify, chưa
trỏ DNS.**

### Build image: GitHub Actions → GHCR

- Workflow mới `.github/workflows/life-app-images.yml` (chỉ chạy trong `hoahxmkt/life-app`): mỗi lần
  push vào `main` có đổi `api/`, `frontend/`, `web/`, `catalogue/` thì build `linux/amd64` và đẩy
  `ghcr.io/hoahxmkt/life-app-api` và `ghcr.io/hoahxmkt/life-app-web` với tag `edge` và `sha-<7 ký tự>`.
  Chạy tay (workflow_dispatch) được, kèm một tag tuỳ chọn như `v0.1.0`.
- Không sửa file workflow của upstream để kéo cập nhật không xung đột; tắt chúng trong fork bằng
  `gh workflow disable`. **Đã tắt (04/12/2026):** `cla.yml`, `docker-publish.yml`, `ios.yml`,
  `mirror.yml`. Đang bật: `test.yml`, `life-app-images.yml`.
- GitHub chỉ cho tắt workflow đã từng chạy một lần. Các file chưa chạy lần nào nên chưa tắt được:
  `pages.yml` (chạy khi push `main` có đổi `frontend/`), `release-assets.yml`, `release-check.yml`
  (khi tạo release/tag `v*`), `audit.yml` (hằng tuần), `cla-issue.yml` (khi có comment). Lần đầu một
  cái hiện ra trong tab Actions thì tắt ngay:
  `gh api -X PUT repos/hoahxmkt/life-app/actions/workflows/<file>.yml/disable`.
- Package GHCR `life-app-api` và `life-app-web` được tạo ở chế độ **public** (theo repo public).
  GitHub không có API đổi chế độ, phải bấm tay: Package settings → Danger Zone → Change visibility →
  Private, ở https://github.com/users/hoahxmkt/packages/container/life-app-api/settings và
  https://github.com/users/hoahxmkt/packages/container/life-app-web/settings. Khi đã private, Coolify
  cần đăng nhập GHCR để pull: tạo PAT (classic) chỉ có quyền `read:packages`, thêm vào Coolify ở
  Servers → Docker Registries (hoặc `docker login ghcr.io` trên server).

### Compose cho Coolify

File: [`deploy/viettin/docker-compose.yml`](../deploy/viettin/docker-compose.yml) (đã chạy thử ở local).
Tóm tắt:

| Service | Image | Giới hạn | Healthcheck |
|---|---|---|---|
| `api` | `life-app-api:${IMAGE_TAG:-edge}` | 256 MB, 1 CPU, `--max-old-space-size=192` | `wget /api/health` mỗi 10 s |
| `web` | `life-app-web:${IMAGE_TAG:-edge}` | 96 MB, 0,5 CPU, nginx nghe 8080 | `wget /` mỗi 10 s |
| `backup` | `alpine:3.22` + `crond` | 32 MB, 0,25 CPU | |

Tổng 384 MB tối đa, thực tế lúc không tải ~60 MB, vừa trong ~1 GB còn trống. Không mở cổng ra host;
trong Coolify đặt Domain của service `web` là `https://<tên miền>:8080` để Traefik trỏ vào. Biến
cần đặt trong Coolify: `RP_ID=<tên miền>`, `ORIGIN=https://<tên miền>`, sau khi tạo hồ sơ thì
`INVITE_ONLY=1`. Các tính năng không dùng đã tắt sẵn trong file (mục 5).

Volume `./data` (Coolify đặt ở `/data/coolify/applications/<uuid>/data`): chứa `db.json`, `state-*.json`,
`secret` (mất file này là mọi phiên bị đăng xuất), `vapid.json`, `uploads/`. **Không bao giờ commit.**

### Backup `./data` hằng ngày

1. Trên server: service `backup` (script nằm ngay trong compose, không cần file mount) chạy lúc
   03:15 giờ VN, nén `./data` thành `./backups/life-data-YYYY-MM-DD_HHMM.tar.gz`, giữ 14 bản
   (`BACKUP_KEEP_DAYS`). Ghi file của api là ghi tạm rồi đổi tên, nên mỗi file trong bản nén đều
   nguyên vẹn. Đã chạy thử ở local.
2. Ra khỏi server: Mac mini kéo về mỗi sáng bằng launchd, ví dụ
   `rsync -a --delete <user>@103.241.43.28:/data/coolify/applications/<uuid>/backups/ ~/Backups/life-app/`
   (cần một khoá SSH chỉ đọc thư mục đó). Không gửi dữ liệu cho dịch vụ bên ngoài (mục 10 đặc tả).
3. Ngoài ra mỗi thiết bị có bản cục bộ và tự xuất được JSON ở Cài đặt → Dữ liệu & sao lưu.
4. Thử khôi phục một lần sau khi deploy: giải nén một bản vào một stack thử, đăng nhập được là đạt.

### Đang chạy (04/12/2026)

- Coolify: project **Life App**, service **life-app** (uuid `jntmc45jja7rs3wpjlqk0fpc`) trên server
  Viettin Tino (id 3), tạo từ `deploy/viettin/docker-compose.yml`. Thư mục trên server:
  `/data/coolify/services/jntmc45jja7rs3wpjlqk0fpc/` (`data/`, `backups/`, `docker-compose.yml`).
- Địa chỉ tạm: **https://life.103.241.43.28.sslip.io** (sslip.io tự phân giải về IP server, Traefik
  cấp được Let's Encrypt), vì DNS `life.byfocus.space` chưa có. Biến trong Coolify:
  `RP_ID=life.103.241.43.28.sslip.io`, `ORIGIN=https://life.103.241.43.28.sslip.io`, `RP_NAME=Life`,
  `PASSWORD_LOGIN=1`.
- Đã kiểm tra: trang chủ 200 với chứng chỉ Let's Encrypt, `/api/health` ok; tạo passkey, đăng xuất,
  đăng nhập lại bằng passkey được (trình duyệt headless với authenticator ảo), sau đó đã xoá hồ sơ thử
  nên server còn 0 hồ sơ: **hồ sơ đầu tiên chủ tạo sẽ là admin** (`FIRST_USER_ADMIN=1`). Backup chạy
  tay một lần ra `backups/life-data-*.tar.gz`. RAM: api 37 MB, web 11 MB, backup 1 MB; `free -m` còn
  919 MB khả dụng (trước deploy 994 MB). viettinbpo.com và mocanhaiphong.mathanoihaiphong.com vẫn 200.
- Image đang pull không cần đăng nhập vì package GHCR còn public. Khi chủ chuyển sang private, phải
  `docker login ghcr.io` trên server Viettin bằng PAT `read:packages` trước lần deploy kế tiếp.
- Cập nhật app: push vào `main` → workflow build `edge` → bấm Redeploy service trong Coolify (Coolify
  chỉ truy cập qua Tailscale nên webhook GitHub không tới được).

### Chuyển sang life.byfocus.space

Tài khoản và dữ liệu giữ nguyên khi đổi tên miền: dữ liệu nằm trong `./data`, không gắn với tên
miền. Chỉ **passkey** gắn với tên miền (`RP_ID`), nên trước khi đổi phải có một cách đăng nhập khác.

1. Trước khi đổi: đăng nhập ở địa chỉ tạm, vào Cài đặt → Tài khoản đặt **mật khẩu** (đã bật
   `PASSWORD_LOGIN=1`). Nếu có điện thoại đã ghép với server thì phiên của nó (bearer token) cũng giữ
   được qua lần đổi, nhưng cần sửa địa chỉ server trong app.
2. Thêm bản ghi DNS: A, `life`, `103.241.43.28`, DNS only. Kiểm tra `dig +short life.byfocus.space`.
3. Coolify → service life-app → service `web` → Domains: thêm `https://life.byfocus.space:8080`
   (giữ địa chỉ sslip.io bên cạnh trong lúc chuyển nếu muốn, Traefik phục vụ cả hai).
4. Đổi biến `RP_ID=life.byfocus.space`, `ORIGIN=https://life.byfocus.space`, rồi Redeploy. Từ lúc này
   server chỉ chấp nhận passkey và yêu cầu từ origin mới; địa chỉ sslip.io còn mở được trang nhưng
   không đăng nhập được, có thể xoá khỏi Domains.
5. Mở https://life.byfocus.space, đăng nhập bằng **mật khẩu**, vào Cài đặt → Tài khoản tạo passkey
   mới. Passkey cũ (của sslip.io) vô dụng, xoá đi cho gọn.
6. Mất cả mật khẩu lẫn passkey: tạo mã khôi phục dùng một lần ngay trên server, không phụ thuộc tên
   miền (`api/recover.js`): trên server Viettin chạy
   `docker exec api-jntmc45jja7rs3wpjlqk0fpc node recover.js "<tên hồ sơ>"`, rồi nhập mã ở màn đăng
   nhập → "Mất quyền truy cập?". Máy nhập mã nhận passkey mới cho đúng tên miền đang chạy.

### Tên miền và HTTPS

Passkey gắn với đúng một hostname (`RP_ID`) và chỉ chạy trên HTTPS cùng origin với app. Web và
`/api` đã cùng origin nhờ nginx của container `web`. Cần **một tên miền con riêng**, ví dụ
`life.<tên miền của chủ>`, trỏ bản ghi A về 103.241.43.28, Traefik của Coolify tự cấp Let's Encrypt.
**Không đổi tên miền sau khi đã tạo passkey**: đổi là passkey cũ mất hiệu lực (phải đăng nhập bằng mã
ghép thiết bị hoặc mật khẩu rồi tạo passkey mới).

Lưu ý thêm: `TRUST_PROXY=1` ở đây làm bộ đếm chống dò mật khẩu đếm theo IP của Traefik (nginx ghi
đè `X-Forwarded-For` bằng địa chỉ nó thấy), nên mọi người dùng chung một hạn mức. Một người dùng thì
không sao.

## 9. Những việc cần chủ quyết

Đã quyết (04/12/2026): merge Giai đoạn 0; cho deploy lên Viettin; cài JDK 21 + Android SDK; appId
`vn.byfocus.lifeapp`; tắt workflow upstream; package GHCR private; sửa `STAMPED_MAPS` ở Giai đoạn 1.

Còn chờ:

1. Tên miền con (gốc `byfocus.space` đang chạy site khác) để đặt `RP_ID`/`ORIGIN`, rồi mới deploy.
2. Bấm tay chuyển hai package GHCR sang private và tạo PAT `read:packages` cho Coolify (mục 8).
3. Các câu ở mục 11 của đặc tả (bảng hũ, quỹ Khác, dư nợ WeGreat, giáo án, ô lỗi dinh dưỡng).

## 10. Giai đoạn 1: module Tài chính (đã làm)

- Code: `frontend/src/modules/finance/` (logic thuần `.ts` có test, màn hình `views/*.jsx`, chuỗi
  tiếng Việt riêng `strings.js`, CSS riêng `finance.css` với tiền tố `fin-`). Route `/money/*`
  (một dòng trong `App.jsx`), tab "Tiền" thứ 6 trong `TabBar.jsx` (Giai đoạn 4 sẽ làm lại thanh
  điều hướng).
- Đồng bộ: `finVaults`, `finFunds`, `finTxns` thêm vào `STAMPED_MAPS` và `OWN_MERGE` ở
  `lib/sync-merge.js` và `api/sync-stamps.js`. `finSettings` (thu nhập tham chiếu) là khoá thường.
- 4 kho, 14 quỹ của bảng 4.2 là **mặc định trong code** (`seed.ts`), không ghi vào tài liệu cho tới
  khi chủ sửa một quỹ. Nhờ vậy hai máy mở app lần đầu không ghi đè sửa đổi của nhau.
- Mỗi khoản thu lưu luôn các dòng phân bổ (`alloc: [{ fund, mode, value, amount }]`), nên đổi cấu hình
  không đổi quá khứ. Số dư luôn tính lại từ giao dịch.
- Thư viện mới: `@tanstack/react-table` (v9, chỉ phần lõi) cho Sổ giao dịch, nằm trong chunk lazy
  của module (~23 KB gzip cả module). Chưa cần TanStack Virtual: sổ hiện 100 dòng mỗi trang.
