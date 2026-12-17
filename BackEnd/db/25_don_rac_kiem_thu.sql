-- ---------------------------------------------------------------------------
-- 25_don_rac_kiem_thu.sql — xoá nhiệm vụ do bộ kiểm thử tự động sinh ra
--
-- Vì sao cần: kiem_thu_phan_quyen.py và tao_nhiem_vu_thu.py tạo nhiệm vụ thật.
-- Những việc giao thành công thì ở lại DB, và vì chúng đang MỞ nên cộng vào khối
-- lượng việc đang gánh của người nhận. Khối lượng là một thành phần chấm điểm của
-- mô hình gợi ý, nên rác này làm lệch thứ hạng ứng viên và lệch cả số liệu đánh giá.
--
-- Xoá cả nhiệm vụ do tao_nhiem_vu_thu.py dựng để thử tay (tiền tố [THỬ]).
-- Mục H của kiem_thu_phan_quyen.py dựng một chuỗi cha - con; cả hai mắt xích đều nằm
-- trong danh sách dưới đây, vì việc đã giao thì API không xoá được.
-- Chỉ xoá theo ĐÚNG tiêu đề công cụ kiểm thử dùng, và chỉ những việc chưa từng có
-- tiến độ hay báo cáo — để không bao giờ chạm vào dữ liệu nghiệp vụ thật.
--
-- Cách chạy:
--   set NLS_LANG=.AL32UTF8
--   sqlplus -S TASK_APP/<mat_khau>@localhost:1521/XEPDB1 @25_don_rac_kiem_thu.sql
-- ---------------------------------------------------------------------------
SET SERVEROUTPUT ON
SET FEEDBACK OFF

DECLARE
  so_truoc   NUMBER;
  so_xoa     NUMBER;
  so_ky_nang NUMBER;
BEGIN
  SELECT COUNT(*) INTO so_truoc FROM TASKS;

  -- Xem trước: liệt kê đúng những gì sắp xoá.
  DBMS_OUTPUT.PUT_LINE('Nhiem vu se xoa:');
  FOR r IN (
    SELECT t.ID, t.TITLE, t.STATUS_CODE, t.ASSIGNEE_ID
    FROM   TASKS t
    WHERE  (t.TITLE IN ('Kiểm thử phân quyền',
                        'Kiểm thử chuỗi giao việc',
                        'Kiểm thử chuỗi giao việc — phần con',
                        'Lập bảng lương và bảo hiểm tháng 10',
                        'Tối ưu truy vấn báo cáo doanh thu trên Oracle')
            OR t.TITLE LIKE '[THỬ]%'
            OR t.TITLE LIKE 'Kiểm thử dừng %'
            OR t.TITLE LIKE 'Kiểm thử sửa %'
            OR t.TITLE LIKE 'Kiểm thử tệp %'
            OR t.TITLE LIKE 'Kiểm thử lọc %')
      AND  NOT EXISTS (SELECT 1 FROM TASK_PROGRESS p WHERE p.TASK_ID = t.ID)
      AND  NOT EXISTS (SELECT 1 FROM TASK_REPORTS  b WHERE b.TASK_ID = t.ID)
    ORDER BY t.ID
  ) LOOP
    DBMS_OUTPUT.PUT_LINE('  #' || r.ID || '  [' || r.STATUS_CODE || ']  ' || r.TITLE);
  END LOOP;

  DELETE FROM TASK_REQUIRED_SKILLS k
  WHERE  k.TASK_ID IN (
    SELECT t.ID FROM TASKS t
    WHERE  (t.TITLE IN ('Kiểm thử phân quyền',
                        'Kiểm thử chuỗi giao việc',
                        'Kiểm thử chuỗi giao việc — phần con',
                        'Lập bảng lương và bảo hiểm tháng 10',
                        'Tối ưu truy vấn báo cáo doanh thu trên Oracle')
            OR t.TITLE LIKE '[THỬ]%'
            OR t.TITLE LIKE 'Kiểm thử dừng %'
            OR t.TITLE LIKE 'Kiểm thử sửa %'
            OR t.TITLE LIKE 'Kiểm thử tệp %'
            OR t.TITLE LIKE 'Kiểm thử lọc %')
      AND  NOT EXISTS (SELECT 1 FROM TASK_PROGRESS p WHERE p.TASK_ID = t.ID)
      AND  NOT EXISTS (SELECT 1 FROM TASK_REPORTS  b WHERE b.TASK_ID = t.ID));
  so_ky_nang := SQL%ROWCOUNT;

  DELETE FROM TASKS t
  WHERE  (t.TITLE IN ('Kiểm thử phân quyền',
                        'Kiểm thử chuỗi giao việc',
                        'Kiểm thử chuỗi giao việc — phần con',
                      'Lập bảng lương và bảo hiểm tháng 10',
                      'Tối ưu truy vấn báo cáo doanh thu trên Oracle')
          OR t.TITLE LIKE '[THỬ]%'
          OR t.TITLE LIKE 'Kiểm thử dừng %'
          OR t.TITLE LIKE 'Kiểm thử sửa %'
          OR t.TITLE LIKE 'Kiểm thử tệp %'
            OR t.TITLE LIKE 'Kiểm thử lọc %')
    AND  NOT EXISTS (SELECT 1 FROM TASK_PROGRESS p WHERE p.TASK_ID = t.ID)
    AND  NOT EXISTS (SELECT 1 FROM TASK_REPORTS  b WHERE b.TASK_ID = t.ID);
  so_xoa := SQL%ROWCOUNT;

  COMMIT;
  DBMS_OUTPUT.PUT_LINE('Da xoa ' || so_xoa || ' nhiem vu va ' || so_ky_nang ||
                       ' dong ky nang yeu cau. Con lai ' || (so_truoc - so_xoa) || ' nhiem vu.');
END;
/

-- ---------------------------------------------------------------------------
-- Mục N của kiem_thu_phan_quyen.py (thêm 16/12/2026) đi hết luồng duyệt: có tiến độ, báo cáo,
-- điểm duyệt — nên khối trên không với tới. Những việc này xoá CẢ dữ liệu con, và bù lại chỉ
-- khớp đúng tiền tố "Kiểm thử duyệt nhánh" mà riêng mục N dùng. Để lại thì việc hoàn thành có
-- điểm lọt vào lịch sử mà phần AI dùng để chấm hiệu suất.
-- Thứ tự xoá giữa cha và con không quan trọng: FK_TASKS_PARENT là ON DELETE SET NULL.
-- ---------------------------------------------------------------------------
DECLARE
  TYPE t_id IS TABLE OF NUMBER;
  ids t_id;
  so_nv NUMBER := 0;
BEGIN
  SELECT t.ID BULK COLLECT INTO ids
  FROM   TASKS t
  WHERE  t.TITLE LIKE 'Kiểm thử duyệt nhánh%'
  ORDER BY t.ID;

  IF ids.COUNT = 0 THEN
    DBMS_OUTPUT.PUT_LINE('Khong co nhiem vu nao cua muc N.');
    RETURN;
  END IF;

  FORALL i IN 1 .. ids.COUNT DELETE FROM TASK_ATTACHMENTS     WHERE TASK_ID = ids(i);
  FORALL i IN 1 .. ids.COUNT DELETE FROM TASK_REPORTS         WHERE TASK_ID = ids(i);
  FORALL i IN 1 .. ids.COUNT DELETE FROM TASK_PROGRESS        WHERE TASK_ID = ids(i);
  FORALL i IN 1 .. ids.COUNT DELETE FROM TASK_REQUIRED_SKILLS WHERE TASK_ID = ids(i);
  FORALL i IN 1 .. ids.COUNT DELETE FROM TASKS                WHERE ID      = ids(i);
  FOR i IN 1 .. ids.COUNT LOOP so_nv := so_nv + SQL%BULK_ROWCOUNT(i); END LOOP;

  COMMIT;
  DBMS_OUTPUT.PUT_LINE('Muc N: da xoa ' || so_nv || ' nhiem vu cung tien do, bao cao, tep.');
END;
/
EXIT
