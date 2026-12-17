# Thư mục `db/`

> **Database Oracle đang chạy là nguồn chuẩn duy nhất.**
> Code sửa theo database, không sửa database theo code.
> Ứng dụng **không** tạo bảng, **không** dùng EF Migrations — mọi thay đổi lược đồ là một
> script SQL đánh số, chạy tay bằng `sqlplus`.

## Kết nối

```text
Oracle Database 21c XE
Host: 127.0.0.1   Port: 1521   Service: XEPDB1   Schema: TASK_APP
Bộ ký tự: AL32UTF8
```

Luôn đặt `NLS_LANG` trước khi chạy script, không thì tiếng Việt bị hỏng mã lúc nạp:

```bash
export NLS_LANG=.AL32UTF8
sqlplus TASK_APP/<mat_khau>@localhost:1521/XEPDB1 @24_seed_v2.sql
```

## Các script

| Tệp | Loại | Nội dung | Chạy lại được? |
|---|---|---|---|
| `02_seed_danh_muc.sql` | Dữ liệu | 6 trạng thái nhiệm vụ | Có — dùng `MERGE` |
| `10_sua_char_semantics.sql` | Lược đồ | Chuyển `VARCHAR2` sang ngữ nghĩa `CHAR` | Không cần — đã áp dụng |
| `11_them_index_khoa_ngoai.sql` | Lược đồ | Index cho khoá ngoại | **Không nên** — tên index trong script khác tên thật |
| `20_them_co_cau_to_chuc.sql` | Lược đồ | Phòng ban, bằng cấp, bốn cấp vai trò | **Không nên** — chạy lại sẽ nới `CK_USERS_ROLE` về có `MANAGER`, ngược với 23 |
| `21_seed_to_chuc.sql` | Dữ liệu | 15 người, 4 phòng, bằng cấp, kỹ năng | Có — **xoá sạch** người dùng và nhiệm vụ |
| `22_seed_nhiem_vu.sql` | Dữ liệu | 90 nhiệm vụ kèm tiến độ, báo cáo, tệp | Có — **xoá sạch** nhiệm vụ |
| `23_nang_cap_v2.sql` | Lược đồ | Nhóm, danh mục kỹ năng, kỹ năng yêu cầu, điểm đánh giá | Có — chỉ mở rộng |
| `24_seed_v2.sql` | Dữ liệu | Dữ liệu cho phần V2 | Có — không xoá người hay nhiệm vụ |
| `25_don_rac_kiem_thu.sql` | Dữ liệu | Xoá nhiệm vụ do `kiem_thu_phan_quyen.py` sinh ra | Có — an toàn, xem mục dưới |
| `26_don_du_lieu_thu.sql` | Dữ liệu | Xoá bộ nhiệm vụ do `tao_nhiem_vu_thu.py` dựng, kể cả tiến độ và báo cáo | Có — khớp đúng danh sách tiêu đề |
| `27_lam_day_ho_so_phong_ban.sql` | Dữ liệu | Viết lại `DEPARTMENTS.DESCRIPTION` cho đủ việc phòng làm — đầu vào khai báo duy nhất của tầng 1 đoán phòng | Có — chỉ ghi đè mô tả |
| `28_tam_dung_huy_va_nhiem_vu_con.sql` | Lược đồ | Hai trạng thái `TAM_DUNG`/`DA_HUY`, năm cột lý do dừng, khoá ngoại `PARENT_TASK_ID` | Có — chỉ mở rộng |
| `29_them_nhan_vien.sql` | Dữ liệu | 15 nhân viên mới cho ba phòng (đợt tuyển 10–11/2026), kèm kỹ năng và bằng cấp, chưa có nhiệm vụ | Có — chỉ thêm và cập nhật, khớp theo tên đăng nhập |
| `_khong_dung/` | — | Script cũ hoặc phá huỷ dữ liệu | **Không** — xem `_khong_dung/README.md` |

### Dựng lại toàn bộ dữ liệu demo

```text
21_seed_to_chuc.sql  ->  22_seed_nhiem_vu.sql  ->  24_seed_v2.sql  ->  27_lam_day_ho_so_phong_ban.sql  ->  29_them_nhan_vien.sql
```

27 chạy sau cùng vì 21 ghi lại `DEPARTMENTS`, làm mất phần mô tả đã được viết đầy. Thiếu bước
này thì tầng 1 đoán phòng tụt hẳn với các việc hành chính đời thường.

21 và 22 đều xoá dữ liệu và làm mất phần V2 gắn với nó, nên 24 luôn chạy sau cùng.
29 chạy sau 21 vì 21 xoá sạch người dùng, và sau 24 vì cần danh mục kỹ năng. 15 người trong 29
vào làm sau mọi nhiệm vụ lịch sử, nên không làm đổi số liệu xếp hạng của bộ đánh giá — lý do ghi
ở đầu tệp.
Mật khẩu mọi tài khoản demo: `123456`.

### Dọn rác sau khi chạy bộ kiểm thử phân quyền

`kiem_thu_phan_quyen.py` tạo nhiệm vụ thật để kiểm quy tắc giao việc. Việc nào giao thành công
thì API không cho xoá nữa (chỉ xoá được khi còn "Mới tạo"), nên chúng ở lại database **ở trạng
thái đang mở**. Đó không phải chuyện nhỏ: khối lượng việc đang gánh là một thành phần chấm điểm
của mô hình gợi ý, nên rác tích lại sẽ đẩy người nhận xuống hạng một cách vô cớ và làm lệch cả
số liệu đánh giá.

Bộ kiểm thử tự xoá những việc nó xoá được và in ra id của phần còn lại. Dọn nốt bằng:

```bash
export NLS_LANG=.AL32UTF8
sqlplus -S TASK_APP/<mat_khau>@localhost:1521/XEPDB1 @25_don_rac_kiem_thu.sql
```

Script chỉ xoá nhiệm vụ trùng đúng tiêu đề mà bộ kiểm thử dùng **và** chưa từng có tiến độ hay
báo cáo, nên không bao giờ chạm vào dữ liệu nghiệp vụ thật. Nó in danh sách trước khi xoá.

### Dọn bộ nhiệm vụ dựng để thử tay

`BackEnd/kiem_thu/tao_nhiem_vu_thu.py` dựng 15 nhiệm vụ phủ hết vòng đời, các ca AI đoán
phòng và các ca phân quyền, để thử tay trên giao diện. Bộ này cố ý đẩy nhiệm vụ đi hết vòng đời nên
có tiến độ, báo cáo và điểm duyệt — script 25 không với tới vì nó cố tình tránh mọi việc có dữ liệu
con. Dùng script 26:

```bash
export NLS_LANG=.AL32UTF8
sqlplus -S TASK_APP/<mat_khau>@localhost:1521/XEPDB1 @26_don_du_lieu_thu.sql
```

26 xoá cả `TASK_PROGRESS`, `TASK_REPORTS`, `TASK_ATTACHMENTS` của những nhiệm vụ đó, nên bù lại nó
chặt hơn 25: chỉ khớp **đúng từng tiêu đề** trong danh sách cố định, không dùng `LIKE`. Danh sách
đó phải trùng với `BO_THU` trong `tao_nhiem_vu_thu.py` — sửa một bên thì sửa cả bên kia.

> **Không đánh dấu nhiệm vụ thử bằng tiền tố trong tiêu đề.** Đã thử `[THỬ] ` và phát hiện chính
> mấy ký tự đó làm lệch kết quả AI: cùng nội dung, có tiền tố thì "Rà soát và cải thiện quy trình
> nội bộ" nhảy từ LƯỠNG LỰ sang CHẮC CHẮN, vì tiêu đề là đầu vào của mô hình nhúng. Nhận diện bằng
> danh sách tiêu đề, đừng chèn gì vào văn bản.

### Còn nợ: bước thu hẹp lược đồ

Script 23 chỉ **mở rộng**. Hai việc để dành cho một script sau, khi ứng dụng đã chạy ổn trên
lược đồ mới:

- Bỏ `USER_SKILLS.SKILL_NAME`; đặt `SKILL_ID` là `NOT NULL` và thêm ràng buộc duy nhất
  `(USER_ID, SKILL_ID)`; sửa 21 nạp kỹ năng theo mã. Chưa làm ngay được vì 21 đang nạp theo
  tên — thêm ràng buộc duy nhất lúc `SKILL_ID` còn rỗng thì Oracle coi hai dòng `(5, NULL)`
  là trùng nhau.
- Bỏ `USERS.MANAGER_ID` — quản lý trực tiếp suy được từ nhóm và phòng.

## Lược đồ đã kiểm chứng

Kiểm bằng `sqlplus` trên database thật ngày 11/09/2026, cập nhật theo
`28_tam_dung_huy_va_nhiem_vu_con.sql` (23/09/2026).

### 12 bảng

| Bảng | Nội dung |
|---|---|
| `DEPARTMENTS` | Phòng ban, kèm trưởng phòng |
| `TEAMS` | Nhóm trong phòng, kèm trưởng nhóm |
| `USERS` | Tài khoản, vai trò hệ thống, phòng, nhóm, chức danh, ngày vào làm |
| `USER_QUALIFICATIONS` | Bằng cấp, chuyên ngành |
| `SKILLS` | Danh mục kỹ năng chuẩn hoá |
| `USER_SKILLS` | Kỹ năng của từng người: mức 1–5, số năm kinh nghiệm |
| `TASK_STATUS_LOOKUP` | 8 trạng thái nhiệm vụ (thêm `TAM_DUNG`, `DA_HUY` từ script 28) |
| `TASKS` | Nhiệm vụ: phòng thực thi, nhóm phụ trách, giờ công ước lượng |
| `TASK_REQUIRED_SKILLS` | Kỹ năng nhiệm vụ đòi hỏi, nguồn `AI` hoặc `MANUAL` |
| `TASK_PROGRESS` | Lịch sử cập nhật tiến độ |
| `TASK_REPORTS` | Báo cáo kết quả, kèm điểm chất lượng và mức hoàn thành 1–5 |
| `TASK_ATTACHMENTS` | Tệp đính kèm |

### Cột dễ hiểu nhầm

| Cột | Ý nghĩa |
|---|---|
| `USERS.USER_ROLE` | **Quyền trong hệ thống**: `DIRECTOR`, `DEPT_HEAD`, `TEAM_LEAD`, `EMPLOYEE`. Không phải ~~`ROLE`~~ |
| `USERS.JOB_TITLE` | Chức danh trong tổ chức, **chỉ để hiển thị** — không quyết định quyền |
| `USERS.USER_STATUS` | Không phải ~~`STATUS`~~ |
| `TASKS.DEPARTMENT_ID` | Phòng **thực thi**, không phải phòng ra lệnh. Dùng để lọc ứng viên |
| `TASK_REPORTS.REPORT_STATUS` | Không phải ~~`STATUS`~~ |
| `USER_SKILLS.SKILL_NAME` | Tên tự khai, sắp bỏ. Code mới so khớp theo `SKILL_ID` |

### Khoá chính

11 bảng dùng `ID NUMBER GENERATED BY DEFAULT AS IDENTITY`; `TASK_STATUS_LOOKUP` dùng `CODE`.
Phía C#: `long Id` + `ValueGeneratedOnAdd()`. **Không dùng `Guid`.**

Script seed chèn ID tường minh nên luôn kết thúc bằng
`ALTER TABLE ... MODIFY (ID GENERATED BY DEFAULT AS IDENTITY (START WITH LIMIT VALUE))`.
Thiếu bước này thì INSERT đầu tiên từ ứng dụng xin lại ID = 1 và dính `ORA-00001`.

### Nhóm phải thuộc đúng phòng

`USERS` và `TASKS` có khoá ngoại ghép `(DEPARTMENT_ID, TEAM_ID)` trỏ về
`TEAMS(DEPARTMENT_ID, ID)` — `FK_USERS_TEAM_DEPT` và `FK_TASKS_TEAM_DEPT`. Database tự từ chối
một người phòng Nhân sự mà gắn nhóm Backend. Khi `TEAM_ID` rỗng thì khoá ghép không kiểm.

### Ràng buộc UNIQUE — 9

| Ràng buộc | Cột |
|---|---|
| `UQ_DEPARTMENTS_CODE` | `DEPARTMENTS(CODE)` |
| `UQ_TEAMS_DEPT_CODE` | `TEAMS(DEPARTMENT_ID, CODE)` |
| `UQ_TEAMS_DEPT_ID` | `TEAMS(DEPARTMENT_ID, ID)` — đích của hai khoá ngoại ghép |
| `UQ_USERS_USERNAME` | `USERS(USERNAME)` |
| `UQ_USERS_EMAIL` | `USERS(EMAIL)`, cho phép nhiều dòng `NULL` |
| `UQ_SKILLS_CODE` | `SKILLS(CODE)` |
| `UQ_SKILLS_NAME` | `SKILLS(NAME)` |
| `UQ_USER_SKILL` | `USER_SKILLS(USER_ID, SKILL_NAME)` |
| `UQ_TASK_REQ_SKILL` | `TASK_REQUIRED_SKILLS(TASK_ID, SKILL_ID)` |

### Ràng buộc CHECK — 18

| Ràng buộc | Nội dung |
|---|---|
| `CK_USERS_ROLE` | `USER_ROLE IN ('DIRECTOR','DEPT_HEAD','TEAM_LEAD','EMPLOYEE')` |
| `CK_USERS_STATUS` | `USER_STATUS IN ('ACTIVE','INACTIVE')` |
| `CK_QUALIFICATIONS_LEVEL` | `DEGREE_LEVEL IN ('TRUNG_CAP','CAO_DANG','DAI_HOC','THAC_SI','TIEN_SI','CHUNG_CHI')` hoặc NULL |
| `CK_QUALIFICATIONS_YEAR` | `GRAD_YEAR BETWEEN 1950 AND 2100` hoặc NULL |
| `CK_SKILLS_CATEGORY` | `CATEGORY IN ('BACKEND','FRONTEND','DATA','TESTING','MANAGEMENT','HR','ACCOUNTING','ADMIN')` |
| `CK_USER_SKILL_LEVEL` | `SKILL_LEVEL BETWEEN 1 AND 5` hoặc NULL |
| `CK_USER_SKILLS_YEARS` | `YEARS_EXPERIENCE BETWEEN 0 AND 60` hoặc NULL |
| `CK_TASKS_PRIORITY` | `PRIORITY IN ('LOW','MEDIUM','HIGH')` |
| `CK_TASKS_DATE` | `DUE_DATE >= START_DATE` khi cả hai không NULL |
| `CK_TASKS_EFFORT` | `ESTIMATED_EFFORT > 0` hoặc NULL |
| `CK_TASK_REQ_LEVEL` | `REQUIRED_LEVEL BETWEEN 1 AND 5` hoặc NULL |
| `CK_TASK_REQ_SOURCE` | `SOURCE IN ('AI','MANUAL')` |
| `CK_TASK_PROGRESS_PERCENT` | `PROGRESS_PERCENT BETWEEN 0 AND 100` |
| `CK_TASK_REPORTS_STATUS` | `REPORT_STATUS IN ('CHO_XAC_NHAN','DA_XAC_NHAN','TU_CHOI')` |
| `CK_TASK_REPORTS_QUALITY` | `QUALITY_SCORE BETWEEN 1 AND 5` hoặc NULL |
| `CK_TASK_REPORTS_COMPLETION` | `COMPLETION_SCORE BETWEEN 1 AND 5` hoặc NULL |
| `CK_TASK_REPORTS_SCORE_REVIEWED` | Báo cáo đang `CHO_XAC_NHAN` thì chưa được có điểm |
| `CK_TASK_ATTACHMENTS_SIZE` | `FILE_SIZE >= 0` hoặc NULL |

### Khoá ngoại và index

26 khoá ngoại, **cả 26 đều có index phủ** — kiểm bằng truy vấn dò khoá ngoại không có index
nào chứa đủ các cột của nó ở đầu (xem mục lệnh bên dưới). Oracle không tự tạo index cho khoá
ngoại; thiếu thì truy vấn theo cột đó quét toàn bảng và bảng cha bị khoá khi cập nhật.

Quy tắc xoá khác mặc định:

| Khoá ngoại | Khi xoá dòng cha |
|---|---|
| `FK_TASK_REQ_SKILLS_TASK` | `CASCADE` — ứng dụng có xoá nhiệm vụ `MOI_TAO`, đúng lúc AI vừa trích kỹ năng |
| `FK_TEAMS_LEADER` | `SET NULL` |
| `FK_DEPARTMENTS_HEAD` | `SET NULL` |

Còn lại là `NO ACTION`.

### Ngữ nghĩa chuỗi

Cả 35 cột `VARCHAR2` dùng ngữ nghĩa `CHAR`. `HasMaxLength(n)` trong EF Core ánh xạ 1:1 với
`VARCHAR2(n CHAR)`, không phải quy đổi byte.

## Lệnh kiểm tra nhanh

```sql
-- Đủ 12 bảng chưa
SELECT TABLE_NAME FROM USER_TABLES ORDER BY TABLE_NAME;

-- Tên cột và ngữ nghĩa chuỗi (CHAR_USED phải là C với mọi VARCHAR2)
SELECT TABLE_NAME, COLUMN_ID, COLUMN_NAME, DATA_TYPE, CHAR_LENGTH, CHAR_USED, NULLABLE
FROM   USER_TAB_COLUMNS ORDER BY TABLE_NAME, COLUMN_ID;

-- Khoá ngoại KHÔNG có index phủ — kết quả rỗng là đạt
SELECT c.TABLE_NAME, c.CONSTRAINT_NAME
FROM   USER_CONSTRAINTS c
WHERE  c.CONSTRAINT_TYPE = 'R'
  AND  NOT EXISTS (
         SELECT 1 FROM USER_INDEXES i
         WHERE  i.TABLE_NAME = c.TABLE_NAME
           AND  NOT EXISTS (
                  SELECT 1 FROM USER_CONS_COLUMNS fc
                  WHERE  fc.CONSTRAINT_NAME = c.CONSTRAINT_NAME
                    AND  NOT EXISTS (
                           SELECT 1 FROM USER_IND_COLUMNS ic
                           WHERE  ic.INDEX_NAME = i.INDEX_NAME
                             AND  ic.COLUMN_NAME = fc.COLUMN_NAME
                             AND  ic.COLUMN_POSITION <= (SELECT COUNT(*) FROM USER_CONS_COLUMNS x
                                                         WHERE x.CONSTRAINT_NAME = c.CONSTRAINT_NAME))));

-- Danh mục trạng thái
SELECT * FROM TASK_STATUS_LOOKUP ORDER BY SORT_ORDER;
```

## Kiểm tra từ phía ứng dụng

Backend có sẵn hai endpoint chẩn đoán:

| Endpoint | Kiểm gì |
|---|---|
| `GET /api/he-thong/kiem-tra-ket-noi` | Kết nối Oracle + đếm dòng cả 12 bảng |
| `GET /api/he-thong/kiem-tra-anh-xa` | Vặt thử một dòng mỗi bảng — kiểm được cả **tên cột**, thứ mà `COUNT(*)` không kiểm được |

Bảng rỗng vẫn tính là đạt. Mục tiêu là không có `ORA-00904` / `ORA-00942`.
