--------------------------------------------------------------------------------
-- 29_them_nhan_vien.sql
-- Thêm 15 nhân viên cho ba phòng, kèm kỹ năng và bằng cấp, để danh sách ứng viên
-- của phần AI gợi ý dày hơn.
-- Chạy bằng tài khoản TASK_APP, SAU 21, 24 (cần bảng SKILLS và hai nhóm của phòng
-- Phát triển).
--
-- CHỈ THÊM VÀ CẬP NHẬT, KHÔNG XOÁ GÌ. Chạy lại được:
--   - Người dùng khớp theo USERNAME, kỹ năng theo (USER_ID, SKILL_ID), bằng cấp theo
--     (USER_ID, DEGREE_NAME). Chạy lại thì đưa các cột về đúng giá trị thiết kế.
--   - Mật khẩu chỉ đặt khi tạo mới (chép mã băm của nv.dung, tức là 123456), chạy
--     lại không ghi đè mật khẩu đã đổi. USER_STATUS cũng chỉ đặt khi tạo mới.
--   - ID do cột identity của Oracle tự cấp, không ghi tay.
--
-- PHÂN BỔ
--   Phòng Phát triển   +7  Nhóm Backend 3, Nhóm Frontend 4, báo cáo lên trưởng nhóm.
--   Phòng Nhân sự      +4  Không chia nhóm, báo cáo thẳng lên trưởng phòng.
--   Phòng HC - Kế toán +5  Không chia nhóm, báo cáo thẳng lên trưởng phòng.
--
-- VÌ SAO CHỌN NHỮNG VAI TRÒ NÀY
--   1. BỔ SUNG CHỨ KHÔNG NHÂN BẢN. Người mới của nhóm Backend là phân tích nghiệp vụ,
--      phân tích dữ liệu và bảo mật, không thêm lập trình viên C#/ASP.NET Core hay
--      chuyên gia Oracle thứ hai. Các tình huống đã dựng ở script 22 (Cường giỏi nhưng
--      quá tải, Giang là chuyên gia cơ sở dữ liệu) vẫn còn nguyên nghĩa.
--   2. Nhóm Frontend trước chỉ có 2 người nên trưởng nhóm Frontend giao việc con chỉ
--      có 2 ứng viên. Thêm lập trình viên, người thiết kế giao diện và kiểm thử viên.
--   3. Không ai được kỹ năng Học máy: script 24 cố ý để kỹ năng này không ai sở hữu.
--   4. Không thêm nhân viên hỗ trợ máy tính vào phòng HC - Kế toán: việc cài máy,
--      sửa mạng vẫn thuộc phòng Phát triển như bộ ca vàng đang kỳ vọng.
--   5. Chưa ai có nhiệm vụ nào, nên cả 15 người là ca KHỞI ĐẦU LẠNH như Lý Minh Tuấn:
--      hiệu suất và đúng hạn dùng giá trị mặc định, xếp hạng dựa vào hồ sơ, kỹ năng,
--      thâm niên và khối lượng việc đang gánh (bằng 0).
--   6. ĐỢT TUYỂN DỤNG MỚI: cả 15 người vào làm từ 01/10 đến 16/11/2026, sau mọi
--      nhiệm vụ lịch sử của script 22. Đó là lý do họ chưa có việc nào. Năm kinh
--      nghiệm ở USER_SKILLS là kinh nghiệm nghề tích luỹ, phần lớn ở nơi làm cũ, nên
--      người mới vào vẫn có thể đạt mức 4–5. Thâm niên trong công ty thì gần như 0.
--
-- ẢNH HƯỞNG TỚI SỐ LIỆU ĐÁNH GIÁ AI
--   Bộ đánh giá trên lịch sử chỉ xét người đã vào làm trước ngày tạo nhiệm vụ. Đáp
--   án lịch sử được dựng khi 15 người này chưa có mặt, nên nếu ghi ngày vào làm sớm
--   (đã thử 2019–2025) thì AI bị tính sai mỗi lần xếp họ lên đầu: E5 trên tập hiệu
--   chỉnh tụt từ 23/29 xuống 11/29 dù mô hình không đổi gì. Vào làm từ 10/2026 thì họ
--   nằm ngoài mọi nhiệm vụ có nhãn trước đó, số liệu xếp hạng giữ nguyên.
--   Riêng hồ sơ phòng ban gộp kỹ năng và chuyên ngành của thành viên hiện tại, không
--   lọc theo ngày, nên tầng đoán phòng vẫn đổi chút ít. Đo lại bằng
--   GET /api/danh-gia/chay và BackEnd/kiem_thu/chay_ca_vang.py.
--
-- GỠ RA (chỉ được khi chưa ai trong số này được giao nhiệm vụ nào):
--   DELETE FROM USER_SKILLS WHERE USER_ID IN (SELECT ID FROM USERS WHERE USERNAME IN (...));
--   DELETE FROM USER_QUALIFICATIONS WHERE USER_ID IN (SELECT ID FROM USERS WHERE USERNAME IN (...));
--   DELETE FROM USERS WHERE USERNAME IN (...);
--   với (...) là 15 tên đăng nhập liệt kê ở dưới.
--------------------------------------------------------------------------------

SET DEFINE OFF
SET SERVEROUTPUT ON
WHENEVER SQLERROR EXIT FAILURE ROLLBACK

DECLARE
  v_hash  USERS.PASSWORD_HASH%TYPE;
  v_pt    NUMBER;  -- Phòng Phát triển phần mềm
  v_ns    NUMBER;  -- Phòng Nhân sự
  v_hc    NUMBER;  -- Phòng Hành chính - Kế toán
  v_be    NUMBER;  -- Nhóm Backend
  v_fe    NUMBER;  -- Nhóm Frontend
  v_id    NUMBER;

  FUNCTION nguoi_id(p_username VARCHAR2) RETURN NUMBER IS
    v NUMBER;
  BEGIN
    SELECT ID INTO v FROM USERS WHERE USERNAME = p_username;
    RETURN v;
  END;

  FUNCTION nv(p_username VARCHAR2, p_ten VARCHAR2, p_email VARCHAR2,
              p_phong NUMBER, p_nhom NUMBER, p_quan_ly VARCHAR2,
              p_chuc_danh VARCHAR2, p_vao_lam DATE) RETURN NUMBER IS
    v_ql NUMBER := nguoi_id(p_quan_ly);
  BEGIN
    MERGE INTO USERS u
    USING (SELECT p_username AS USERNAME FROM DUAL) x ON (u.USERNAME = x.USERNAME)
    WHEN MATCHED THEN UPDATE SET
         u.FULL_NAME = p_ten, u.EMAIL = p_email, u.USER_ROLE = 'EMPLOYEE',
         u.DEPARTMENT_ID = p_phong, u.TEAM_ID = p_nhom, u.MANAGER_ID = v_ql,
         u.JOB_TITLE = p_chuc_danh, u.HIRED_DATE = p_vao_lam,
         u.UPDATED_AT = CURRENT_TIMESTAMP
    WHEN NOT MATCHED THEN INSERT
         (USERNAME, PASSWORD_HASH, FULL_NAME, EMAIL, USER_ROLE, USER_STATUS,
          DEPARTMENT_ID, TEAM_ID, MANAGER_ID, JOB_TITLE, HIRED_DATE)
         VALUES (p_username, v_hash, p_ten, p_email, 'EMPLOYEE', 'ACTIVE',
                 p_phong, p_nhom, v_ql, p_chuc_danh, p_vao_lam);
    RETURN nguoi_id(p_username);
  END;

  PROCEDURE kn(p_uid NUMBER, p_ma VARCHAR2, p_muc NUMBER, p_nam NUMBER, p_mo_ta VARCHAR2) IS
    v_sid NUMBER;
    v_ten SKILLS.NAME%TYPE;
  BEGIN
    SELECT ID, NAME INTO v_sid, v_ten FROM SKILLS WHERE CODE = p_ma;
    MERGE INTO USER_SKILLS s
    USING (SELECT p_uid AS USER_ID, v_sid AS SKILL_ID FROM DUAL) x
       ON (s.USER_ID = x.USER_ID AND s.SKILL_ID = x.SKILL_ID)
    WHEN MATCHED THEN UPDATE SET
         s.SKILL_NAME = v_ten, s.SKILL_LEVEL = p_muc, s.YEARS_EXPERIENCE = p_nam,
         s.DESCRIPTION = p_mo_ta, s.UPDATED_AT = CURRENT_TIMESTAMP
    WHEN NOT MATCHED THEN INSERT
         (USER_ID, SKILL_ID, SKILL_NAME, SKILL_LEVEL, YEARS_EXPERIENCE, DESCRIPTION)
         VALUES (p_uid, v_sid, v_ten, p_muc, p_nam, p_mo_ta);
  END;

  PROCEDURE bang(p_uid NUMBER, p_bang VARCHAR2, p_nganh VARCHAR2, p_bac VARCHAR2,
                 p_truong VARCHAR2, p_nam NUMBER) IS
  BEGIN
    MERGE INTO USER_QUALIFICATIONS q
    USING (SELECT p_uid AS USER_ID, p_bang AS DEGREE_NAME FROM DUAL) x
       ON (q.USER_ID = x.USER_ID AND q.DEGREE_NAME = x.DEGREE_NAME)
    WHEN MATCHED THEN UPDATE SET
         q.MAJOR = p_nganh, q.DEGREE_LEVEL = p_bac, q.SCHOOL = p_truong,
         q.GRAD_YEAR = p_nam, q.UPDATED_AT = CURRENT_TIMESTAMP
    WHEN NOT MATCHED THEN INSERT
         (USER_ID, DEGREE_NAME, MAJOR, DEGREE_LEVEL, SCHOOL, GRAD_YEAR)
         VALUES (p_uid, p_bang, p_nganh, p_bac, p_truong, p_nam);
  END;

BEGIN
  SELECT PASSWORD_HASH INTO v_hash FROM USERS WHERE USERNAME = 'nv.dung';
  SELECT ID INTO v_pt FROM DEPARTMENTS WHERE CODE = 'PHAT_TRIEN';
  SELECT ID INTO v_ns FROM DEPARTMENTS WHERE CODE = 'NHAN_SU';
  SELECT ID INTO v_hc FROM DEPARTMENTS WHERE CODE = 'HANH_CHINH';
  SELECT ID INTO v_be FROM TEAMS WHERE CODE = 'BACKEND'  AND DEPARTMENT_ID = v_pt;
  SELECT ID INTO v_fe FROM TEAMS WHERE CODE = 'FRONTEND' AND DEPARTMENT_ID = v_pt;

  --============================================================================
  -- Phòng Phát triển — Nhóm Backend (báo cáo lên leader.be)
  --============================================================================
  v_id := nv('nv.thao', 'Lê Phương Thảo', 'thao.lp@congty.vn', v_pt, v_be, 'leader.be',
             'Chuyên viên phân tích nghiệp vụ', DATE '2026-10-01');
  kn(v_id, 'BUSINESS_ANALYSIS', 4, 6.2, 'Khảo sát quy trình, viết đặc tả yêu cầu và kịch bản nghiệm thu');
  kn(v_id, 'PROJECT_MGMT',      3, 4,   'Lập kế hoạch phát hành, theo dõi tiến độ các đầu việc');
  kn(v_id, 'SQL',               2, 3,   'Truy vấn kiểm tra dữ liệu nghiệp vụ');
  bang(v_id, 'Cử nhân Hệ thống thông tin quản lý', 'Hệ thống thông tin quản lý', 'DAI_HOC',
       'Học viện Ngân hàng', 2019);

  v_id := nv('nv.vinh', 'Đặng Quốc Vinh', 'vinh.dq@congty.vn', v_pt, v_be, 'leader.be',
             'Chuyên viên phân tích dữ liệu', DATE '2026-10-19');
  kn(v_id, 'DATA_ANALYSIS', 4, 3.6, 'Phân tích số liệu kinh doanh, dựng bảng điều khiển và báo cáo định kỳ');
  kn(v_id, 'SQL',           3, 3.6, 'Lấy dữ liệu phục vụ báo cáo');
  bang(v_id, 'Cử nhân Khoa học dữ liệu', 'Khoa học dữ liệu', 'DAI_HOC',
       'Đại học Kinh tế Quốc dân', 2022);

  v_id := nv('nv.son', 'Nguyễn Hoàng Sơn', 'son.nh@congty.vn', v_pt, v_be, 'leader.be',
             'Kỹ sư bảo mật', DATE '2026-10-01');
  kn(v_id, 'SECURITY', 5, 7.5, 'Kiểm thử xâm nhập, rà soát lỗ hổng theo OWASP, cấu hình HTTPS');
  kn(v_id, 'CSHARP',   3, 5,   'Rà soát mã nguồn C# để tìm và vá lỗ hổng');
  kn(v_id, 'TESTING',  3, 4,   'Kiểm thử bảo mật tự động trong quy trình tích hợp');
  bang(v_id, 'Kỹ sư An toàn thông tin', 'An toàn thông tin', 'DAI_HOC',
       'Học viện Kỹ thuật Mật mã', 2018);

  --============================================================================
  -- Phòng Phát triển — Nhóm Frontend (báo cáo lên leader.fe)
  --============================================================================
  v_id := nv('nv.trang', 'Hồ Thu Trang', 'trang.ht@congty.vn', v_pt, v_fe, 'leader.fe',
             'Lập trình viên Frontend', DATE '2026-10-05');
  kn(v_id, 'ANGULAR',    4, 5.5, 'Xây dựng màn hình quản trị bằng Angular, signals và router');
  kn(v_id, 'TYPESCRIPT', 4, 5.5, 'Lập trình kiểu chặt, xử lý luồng dữ liệu với RxJS');
  kn(v_id, 'CSS',        3, 5.5, 'Bố cục đáp ứng bằng Flexbox và Grid');
  bang(v_id, 'Kỹ sư Công nghệ thông tin', 'Công nghệ phần mềm', 'DAI_HOC',
       'Đại học Thủy lợi', 2020);

  v_id := nv('nv.quynh', 'Phan Ngọc Quỳnh', 'quynh.pn@congty.vn', v_pt, v_fe, 'leader.fe',
             'Nhà thiết kế giao diện', DATE '2026-10-05');
  kn(v_id, 'UI_DESIGN', 5, 5.9, 'Thiết kế trải nghiệm người dùng, dựng mẫu trên Figma, kiểm tra khả năng tiếp cận');
  kn(v_id, 'CSS',       4, 5.9, 'Phông chữ, màu sắc, khoảng cách và giao diện đáp ứng');
  bang(v_id, 'Cử nhân Thiết kế đồ hoạ', 'Thiết kế đồ hoạ', 'DAI_HOC',
       'Đại học Mỹ thuật Công nghiệp', 2019);

  v_id := nv('nv.long', 'Mai Đức Long', 'long.md@congty.vn', v_pt, v_fe, 'leader.fe',
             'Lập trình viên Frontend', DATE '2026-11-09');
  kn(v_id, 'ANGULAR',    2, 1.2, 'Dựng component theo mẫu có sẵn');
  kn(v_id, 'TYPESCRIPT', 2, 1.2, 'Lập trình cơ bản');
  kn(v_id, 'CSS',        3, 1.2, 'Chỉnh giao diện theo bản thiết kế');
  bang(v_id, 'Kỹ sư Công nghệ thông tin', 'Kỹ thuật phần mềm', 'DAI_HOC',
       'Đại học Công nghiệp Hà Nội', 2025);

  v_id := nv('nv.yen', 'Cao Hải Yến', 'yen.ch@congty.vn', v_pt, v_fe, 'leader.fe',
             'Kỹ sư kiểm thử', DATE '2026-10-19');
  kn(v_id, 'TESTING',    4, 3.4, 'Viết ca kiểm thử, kiểm thử hồi quy giao diện và API');
  kn(v_id, 'TYPESCRIPT', 2, 2,   'Viết kịch bản kiểm thử tự động đầu-cuối');
  kn(v_id, 'SQL',        2, 2,   'Đối chiếu dữ liệu sau kiểm thử');
  bang(v_id, 'Kỹ sư Công nghệ thông tin', 'Kỹ thuật phần mềm', 'DAI_HOC',
       'Đại học Giao thông Vận tải', 2022);

  --============================================================================
  -- Phòng Nhân sự (báo cáo lên tp.nhansu)
  --============================================================================
  v_id := nv('nv.thu', 'Lương Minh Thư', 'thu.lm@congty.vn', v_ns, NULL, 'tp.nhansu',
             'Chuyên viên tuyển dụng', DATE '2026-10-26');
  kn(v_id, 'RECRUITMENT', 4, 4.5, 'Tuyển dụng nhân sự công nghệ: lập trình viên, kiểm thử viên, phỏng vấn sơ loại');
  kn(v_id, 'HR_MGMT',     2, 3,   'Làm thủ tục tiếp nhận nhân viên mới');
  bang(v_id, 'Cử nhân Quản trị nhân lực', 'Quản trị nhân lực', 'DAI_HOC',
       'Đại học Thương mại', 2021);

  v_id := nv('nv.hieu', 'Tạ Trung Hiếu', 'hieu.tt@congty.vn', v_ns, NULL, 'tp.nhansu',
             'Chuyên viên chính sách nhân sự', DATE '2026-10-12');
  kn(v_id, 'HR_MGMT',     4, 7.1, 'Soạn hợp đồng lao động, nội quy lao động, quyết định bổ nhiệm và khen thưởng');
  kn(v_id, 'RECRUITMENT', 2, 3,   'Hỗ trợ phỏng vấn');
  bang(v_id, 'Cử nhân Luật', 'Luật lao động', 'DAI_HOC',
       'Đại học Luật Hà Nội', 2018);

  v_id := nv('nv.mai', 'Kiều Thanh Mai', 'mai.kt@congty.vn', v_ns, NULL, 'tp.nhansu',
             'Chuyên viên đào tạo', DATE '2026-11-02');
  kn(v_id, 'TRAINING', 4, 4.9, 'Xây dựng lộ trình đào tạo hội nhập, đánh giá sau đào tạo');
  kn(v_id, 'HR_MGMT',  2, 3,   'Theo dõi kết quả đánh giá năng lực hằng năm');
  bang(v_id, 'Cử nhân Quản lý giáo dục', 'Quản lý giáo dục', 'DAI_HOC',
       'Đại học Sư phạm Hà Nội', 2020);

  v_id := nv('nv.nam', 'Vương Hải Nam', 'nam.vh@congty.vn', v_ns, NULL, 'tp.nhansu',
             'Nhân viên nhân sự', DATE '2026-11-16');
  kn(v_id, 'HR_MGMT',     2, 1, 'Cập nhật hồ sơ nhân viên, chấm công');
  kn(v_id, 'RECRUITMENT', 2, 1, 'Đăng tin tuyển dụng, liên hệ ứng viên');
  bang(v_id, 'Cử nhân Quản trị nhân lực', 'Quản trị nhân lực', 'DAI_HOC',
       'Đại học Lao động - Xã hội', 2025);

  --============================================================================
  -- Phòng Hành chính - Kế toán (báo cáo lên tp.hanhchinh)
  --============================================================================
  v_id := nv('nv.hanh', 'Đoàn Thị Hạnh', 'hanh.dt@congty.vn', v_hc, NULL, 'tp.hanhchinh',
             'Kế toán thuế', DATE '2026-10-12');
  kn(v_id, 'TAX',        4, 6.4, 'Kê khai và quyết toán thuế, làm việc với cơ quan thuế');
  kn(v_id, 'ACCOUNTING', 3, 6.4, 'Đối chiếu hoá đơn đầu vào, đầu ra');
  bang(v_id, 'Cử nhân Kế toán', 'Kế toán - Kiểm toán', 'DAI_HOC',
       'Học viện Tài chính', 2019);

  v_id := nv('nv.thanh', 'Lâm Văn Thành', 'thanh.lv@congty.vn', v_hc, NULL, 'tp.hanhchinh',
             'Kế toán thanh toán', DATE '2026-11-02');
  kn(v_id, 'ACCOUNTING', 4, 4.3, 'Thanh toán công nợ nhà cung cấp, theo dõi thu chi hằng tháng');
  kn(v_id, 'PAYROLL',    3, 3,   'Chi lương và đóng bảo hiểm xã hội');
  bang(v_id, 'Cử nhân Tài chính - Ngân hàng', 'Tài chính doanh nghiệp', 'DAI_HOC',
       'Đại học Kinh tế Quốc dân', 2021);

  v_id := nv('nv.oanh', 'Châu Kim Oanh', 'oanh.ck@congty.vn', v_hc, NULL, 'tp.hanhchinh',
             'Nhân viên hành chính', DATE '2026-10-26');
  kn(v_id, 'PROCUREMENT', 4, 4.8, 'Mua sắm văn phòng phẩm, thiết bị, theo dõi hợp đồng dịch vụ');
  kn(v_id, 'EVENTS',      3, 4,   'Đặt địa điểm, lo hậu cần cho hội nghị và tiệc cuối năm');
  kn(v_id, 'RECORDS',     2, 2,   'Tiếp nhận và chuyển công văn');
  bang(v_id, 'Cử nhân Quản trị văn phòng', 'Quản trị văn phòng', 'DAI_HOC',
       'Đại học Nội vụ Hà Nội', 2021);

  v_id := nv('nv.ngoc', 'Ninh Bảo Ngọc', 'ngoc.nb@congty.vn', v_hc, NULL, 'tp.hanhchinh',
             'Thủ quỹ', DATE '2026-11-09');
  kn(v_id, 'ACCOUNTING', 3, 2.5, 'Quản lý quỹ tiền mặt, lập phiếu thu chi');
  kn(v_id, 'PAYROLL',    2, 1,   'Hỗ trợ lập bảng lương');
  bang(v_id, 'Cao đẳng Kế toán', 'Kế toán doanh nghiệp', 'CAO_DANG',
       'Cao đẳng Thương mại và Du lịch Hà Nội', 2023);

  COMMIT;
END;
/

-- Kiểm tra sau khi chạy ----------------------------------------------------------
SET LINESIZE 120 PAGESIZE 50
COLUMN PHONG FORMAT A32
SELECT d.NAME AS PHONG, COUNT(*) AS SO_NGUOI,
       SUM(CASE WHEN u.USER_ROLE = 'EMPLOYEE' THEN 1 ELSE 0 END) AS NHAN_VIEN
FROM USERS u JOIN DEPARTMENTS d ON d.ID = u.DEPARTMENT_ID
WHERE u.USER_STATUS = 'ACTIVE'
GROUP BY d.ID, d.NAME ORDER BY d.ID;
