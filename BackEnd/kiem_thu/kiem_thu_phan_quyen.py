"""Kiểm thử phân quyền theo cơ cấu tổ chức trên API thật.

Số liệu mong đợi lấy từ truy vấn SQL độc lập (kt10.sql), không suy từ code đang kiểm.
Bộ này CÓ ghi dữ liệu (tạo nhiệm vụ, duyệt báo cáo) — chạy xong phải nạp lại 22 rồi 24.
"""
import sys
import uuid

from chung import MAT_KHAU, cho_api, dang_nhap, goi, goi_tep, loi, tai_tep_ve

KET_QUA: list[tuple[bool, str, str]] = []

# Mọi nhiệm vụ bộ này tạo ra, để cuối buổi dọn đi. Không dọn thì chúng nằm lại ở trạng thái MỞ
# và cộng vào khối lượng việc đang gánh của người nhận — mà khối lượng là một thành phần chấm
# điểm, nên rác tích lại sẽ bóp méo cả thứ hạng gợi ý lẫn số liệu đánh giá mô hình.
DA_TAO: list[tuple[int, str]] = []


def kiem(ten, dat, chi_tiet=""):
    KET_QUA.append((bool(dat), ten, str(chi_tiet)))


def tao_thang(u, than):
    """Tạo nhiệm vụ và ghi vào sổ dọn dẹp. Dùng cho những chỗ gọi thẳng POST /api/nhiem-vu."""
    st, b = goi("POST", "/api/nhiem-vu", tk[u], than)
    if st == 201 and isinstance(b, dict) and b.get("id"):
        DA_TAO.append((b["id"], u))
    return st, b


def don_dep():
    """Xoá những nhiệm vụ bộ này vừa tạo.

    API chỉ cho xoá khi nhiệm vụ còn "Mới tạo" và chưa có dữ liệu con, nên những việc đã giao
    thành công thì phải dọn bằng BackEnd/db/25_don_rac_kiem_thu.sql.
    """
    xoa, con = 0, []
    for tid, u in DA_TAO:
        st, _ = goi("DELETE", f"/api/nhiem-vu/{tid}", tk[u])
        if st == 204:
            xoa += 1
        else:
            con.append(tid)
    print()
    print(f"Dọn dẹp: đã xoá {xoa}/{len(DA_TAO)} nhiệm vụ do bộ kiểm thử tạo.")
    if con:
        print(f"   Còn {len(con)} việc đã giao nên API không xoá được: {con}")
        print("   Chạy BackEnd/db/25_don_rac_kiem_thu.sql để dọn nốt.")


def tong_so(trang):
    for k in ("tongSoDong", "tongSo", "totalCount"):
        if k in trang:
            return trang[k]
    raise KeyError(f"không thấy trường tổng số trong {list(trang)}")



cho_api()
tk = {u: dang_nhap(u) for u in
      ["giamdoc", "tp.phattrien", "tp.nhansu", "leader.be", "leader.fe", "nv.cuong", "nv.dung",
       "nv.tuan"]}

# ---------------------------------------------------------------------------
# Kiểm dịch vụ nhúng trước khi chạy
# ---------------------------------------------------------------------------
# Thiếu dịch vụ nhúng thì backend vẫn chạy bằng TF-IDF dự phòng — đúng thiết kế, nhưng phần
# đoán phòng kém chính xác hơn hẳn và vài ca mục G sẽ trượt. Không báo thì người chạy mất công
# đi tìm lỗi trong mã, trong khi nguyên nhân chỉ là một dịch vụ chưa bật.
st, _cau_hinh = goi("GET", "/api/goi-y/cau-hinh", tk["giamdoc"])
CO_NHUNG = st == 200 and _cau_hinh.get("dichVuNhung", {}).get("sanSang") is True
if not CO_NHUNG:
    ly_do = _cau_hinh.get("dichVuNhung", {}).get("loi") if st == 200 else f"HTTP {st}"
    print()
    print("!! DỊCH VỤ NHÚNG KHÔNG SẴN SÀNG — đang chạy bằng TF-IDF dự phòng.")
    print(f"   Lý do: {ly_do}")
    print("   Các ca đoán phòng ở mục G nhiều khả năng sẽ trượt. Đây KHÔNG phải lỗi mã nguồn.")
    print("   Bật lại: cd BackEnd/ai && .venv/Scripts/python -m uvicorn app:app --port 8000")
    print()

# ---------------------------------------------------------------------------
# A. Mỗi người thấy bao nhiêu nhiệm vụ — so với SQL độc lập
# ---------------------------------------------------------------------------
# Danh sách chỉ hiện VIỆC CỦA CHÍNH MÌNH: mình tạo, hoặc giao cho mình. Không còn phạm vi theo
# phòng hay theo nhóm — giám đốc cũng chỉ thấy việc của giám đốc.
#
# Số liệu nền đếm độc lập bằng SQL trên 90 nhiệm vụ mẫu:
#   SELECT u.USERNAME, COUNT(*) FROM TASKS t
#     JOIN USERS u ON u.ID = t.CREATOR_ID OR u.ID = t.ASSIGNEE_ID
#    WHERE t.ID <= 90 GROUP BY u.USERNAME;
#
# Việc tạo thêm qua giao diện cũng phải được đếm, nên mỗi kỳ vọng được cộng thêm đúng số việc
# ngoài dữ liệu mẫu (id > 90) mà CHÍNH người đó nhìn thấy. Nhờ vậy bộ kiểm thử vẫn kiểm đúng quy
# tắc phạm vi mà không sai mỗi khi có người dùng thật tạo một nhiệm vụ mới.
MAU_CUOI = 90
mong_doi = {"giamdoc": 7, "tp.phattrien": 16, "tp.nhansu": 16, "leader.be": 33,
            "leader.fe": 19, "nv.cuong": 13, "nv.tuan": 0}

for u, n in mong_doi.items():
    st, b = goi("GET", "/api/nhiem-vu?kichThuocTrang=500", tk[u])
    thuc = tong_so(b) if st == 200 else f"HTTP {st}"
    bu = len([t for t in (b["danhSach"] if st == 200 else []) if t["id"] > MAU_CUOI])
    kiem(f"A  {u:<13} thấy {n} nhiệm vụ mẫu" + (f" + {bu} ngoài mẫu" if bu else ""),
         thuc == n + bu, f"thực tế {thuc}")

# ---------------------------------------------------------------------------
# B. Danh sách người nhận được việc
# ---------------------------------------------------------------------------
# 17–31 là 15 nhân viên thêm bằng 29_them_nhan_vien.sql (đợt tuyển 10–11/2026): Backend 17–19,
# Frontend 20–23, Nhân sự 24–27, Hành chính - Kế toán 28–31.
NV_MOI_BE, NV_MOI_FE = {17, 18, 19}, {20, 21, 22, 23}
NV_MOI_NS, NV_MOI_HC = {24, 25, 26, 27}, {28, 29, 30, 31}
nhan = {"giamdoc": set(range(2, 32)),
        "tp.phattrien": {5, 6, 7, 8, 9, 10, 11, 16} | NV_MOI_BE | NV_MOI_FE,
        "leader.be": {7, 8, 9, 16} | NV_MOI_BE}
for u, ds in nhan.items():
    st, b = goi("GET", "/api/nguoi-dung/nhan-vien", tk[u])
    thuc = {x["id"] for x in b} if st == 200 else f"HTTP {st}"
    kiem(f"B  {u:<13} giao được cho {sorted(ds)}", thuc == ds, f"thực tế {sorted(thuc) if isinstance(thuc, set) else thuc}")

st, b = goi("GET", "/api/nguoi-dung/nhan-vien", tk["leader.be"])
co_nhom = all(x.get("tenNhom") == "Nhóm Backend" for x in b) if st == 200 else False
kiem("B  danh sách người nhận có kèm tên nhóm", co_nhom, [x.get("tenNhom") for x in b] if st == 200 else st)

st, _ = goi("GET", "/api/nguoi-dung/nhan-vien", tk["nv.cuong"])
kiem("B  nhân viên không gọi được danh sách người nhận", st == 403, f"HTTP {st}")

# ---------------------------------------------------------------------------
# C. Xem chi tiết
# ---------------------------------------------------------------------------
# #1: leader.be tạo, nv.cuong nhận. #55: leader.be tạo, chưa giao ai.
# Trưởng phòng Phát triển không dính tới cả hai nên không xem được nữa, dù cùng phòng.
for u, id_, ma in [("leader.fe", 1, 403), ("tp.nhansu", 1, 403), ("nv.cuong", 2, 403),
                   ("tp.phattrien", 1, 403), ("tp.phattrien", 55, 403), ("leader.be", 1, 200),
                   ("nv.cuong", 1, 200), ("giamdoc", 1, 403),
                   ("giamdoc", 9999, 404)]:
    st, _ = goi("GET", f"/api/nhiem-vu/{id_}", tk[u])
    kiem(f"C  {u:<13} xem #{id_} -> {ma}", st == ma, f"HTTP {st}")

st, b = goi("GET", "/api/nhiem-vu/1", tk["leader.be"])
kiem("C  chi tiết #1 có phòng và nhóm",
     st == 200 and b.get("tenPhongBan") == "Phòng Phát triển phần mềm" and b.get("tenNhom") == "Nhóm Backend",
     f"{b.get('tenPhongBan')} / {b.get('tenNhom')}" if st == 200 else st)

for u, ma in [("leader.fe", 403), ("leader.be", 200)]:
    st, _ = goi("GET", "/api/nhiem-vu/1/tien-do", tk[u])
    kiem(f"C  {u:<13} xem tiến độ #1 -> {ma}", st == ma, f"HTTP {st}")
    st, _ = goi("GET", "/api/nhiem-vu/1/bao-cao", tk[u])
    kiem(f"C  {u:<13} xem báo cáo #1 -> {ma}", st == ma, f"HTTP {st}")

# ---------------------------------------------------------------------------
# D. Quy tắc giao việc
# ---------------------------------------------------------------------------
def tao(u, assignee=None, tieu_de="Kiểm thử phân quyền"):
    than = {"title": tieu_de, "description": "Dữ liệu kiểm thử, sẽ bị xoá khi nạp lại.", "priority": "LOW"}
    if assignee is not None:
        than["assigneeId"] = assignee
    st, b = goi("POST", "/api/nhiem-vu", tk[u], than)
    if st == 201 and isinstance(b, dict) and b.get("id"):
        DA_TAO.append((b["id"], u))
    return st, b

# Từ 16/12/2026 chỉ Giám đốc tạo nhiệm vụ gốc (VaiTro.NhomTaoViec). Cấp giữa giao việc bằng
# giao tiếp xuống từ việc mình nhận, nên phạm vi giao việc của họ kiểm qua đường đó.
st, b = tao("leader.be", 8)
kiem("D  trưởng nhóm tạo nhiệm vụ gốc -> 403 (chỉ Giám đốc tạo)", st == 403, f"HTTP {st}: {loi(b)}")

st, b = tao("tp.phattrien", 7)
kiem("D  trưởng phòng tạo nhiệm vụ gốc -> 403", st == 403, f"HTTP {st}: {loi(b)}")


def giao_tiep(u, cha_id, assignee, tieu_de="Kiểm thử phân quyền"):
    st, b = goi("POST", f"/api/nhiem-vu/{cha_id}/giao-tiep-xuong", tk[u],
                {"title": tieu_de, "description": "Dữ liệu kiểm thử, sẽ bị xoá khi nạp lại.",
                 "priority": "LOW", "assigneeId": assignee})
    if st == 201 and isinstance(b, dict) and b.get("id"):
        DA_TAO.append((b["id"], u))
    return st, b


st, b = tao("giamdoc", 2)
id_pt = b["id"] if st == 201 else None
if id_pt:
    st, b = giao_tiep("tp.phattrien", id_pt, 12)
    kiem("D  trưởng phòng Phát triển giao tiếp cho người phòng Nhân sự -> 400",
         st == 400 and "phòng khác" in loi(b), f"HTTP {st}: {loi(b)}")

    st, b = giao_tiep("tp.phattrien", id_pt, 5)
    id_be = b["id"] if st == 201 else None
    kiem("D  trưởng phòng Phát triển giao tiếp cho trưởng nhóm Backend -> 201", st == 201,
         f"HTTP {st}: {loi(b)}")

    if id_be:
        st, b = giao_tiep("leader.be", id_be, 10)
        kiem("D  trưởng nhóm Backend giao tiếp cho người nhóm Frontend -> 400",
             st == 400 and "trong nhóm mình" in loi(b), f"HTTP {st}: {loi(b)}")

        st, b = giao_tiep("leader.be", id_be, 2)
        kiem("D  trưởng nhóm giao ngược lên trưởng phòng -> 400",
             st == 400 and "cấp dưới" in loi(b), f"HTTP {st}: {loi(b)}")

        st, b = giao_tiep("leader.be", id_be, 8)
        kiem("D  trưởng nhóm Backend giao tiếp cho Dung -> 201, tự gắn phòng 2 nhóm 1",
             st == 201 and b["departmentId"] == 2 and b["teamId"] == 1 and b["statusCode"] == "DA_GIAO",
             f"HTTP {st}" + (f", phòng {b.get('departmentId')} nhóm {b.get('teamId')} {b.get('statusCode')}" if st == 201 else f": {loi(b)}"))

st, b = tao("giamdoc", 3)
id_gd = b["id"] if st == 201 else None
kiem("D  Giám đốc giao cho trưởng phòng Nhân sự -> 201, phòng 3, không nhóm",
     st == 201 and b["departmentId"] == 3 and b["teamId"] is None,
     f"HTTP {st}" + (f", phòng {b.get('departmentId')} nhóm {b.get('teamId')}" if st == 201 else f": {loi(b)}"))

if id_gd:
    st, b = goi("POST", f"/api/nhiem-vu/{id_gd}/giao", tk["giamdoc"], {"assigneeId": 14})
    kiem("D  đổi người khi còn DA_GIAO sang phòng khác -> phòng thực thi đổi theo",
         st == 200 and b["departmentId"] == 4 and b["assigneeId"] == 14,
         f"HTTP {st}" + (f", phòng {b.get('departmentId')}" if st == 200 else f": {loi(b)}"))

st, b = tao("giamdoc")
id_nhap = b["id"] if st == 201 else None
kiem("D  tạo không giao -> MOI_TAO", st == 201 and b["statusCode"] == "MOI_TAO", f"HTTP {st}")
if id_nhap:
    st, b = goi("POST", f"/api/nhiem-vu/{id_nhap}/giao", tk["giamdoc"], {"assigneeId": 1})
    kiem("D  giao nhiệm vụ nháp cho chính mình -> 400", st == 400 and "cấp dưới" in loi(b),
         f"HTTP {st}: {loi(b)}")
    st, b = goi("POST", f"/api/nhiem-vu/{id_nhap}/giao", tk["giamdoc"], {"assigneeId": 9})
    kiem("D  giao nhiệm vụ nháp cho Giang -> 200, phòng 2 nhóm 1",
         st == 200 and b["departmentId"] == 2 and b["teamId"] == 1, f"HTTP {st}")

# ---------------------------------------------------------------------------
# E. Tập ứng viên của AI khớp đúng phạm vi giao việc
# ---------------------------------------------------------------------------
for u, n, pham_vi in [("leader.be", 7, {7, 8, 9, 16} | NV_MOI_BE),
                      ("tp.nhansu", 6, {12, 13} | NV_MOI_NS),
                      ("giamdoc", 30, set(range(2, 32)))]:
    st, b = goi("POST", "/api/goi-y/nguoi-thuc-hien", tk[u],
                {"title": "Xây dựng API quản lý danh mục", "description": "ASP.NET Core và Oracle", "soLuong": 50})
    if st != 200:
        kiem(f"E  {u:<13} AI xét {n} ứng viên", False, f"HTTP {st}: {loi(b)}")
        continue
    ids = {x["userId"] for x in b["ungVien"]}
    kiem(f"E  {u:<13} phạm vi {n} người, ứng viên AI trả về đều trong phạm vi",
         b["soUngVienTrongPhamVi"] == n and ids <= pham_vi,
         f"phạm vi {b['soUngVienTrongPhamVi']}, xét {b['soUngVienDaXet']}, id {sorted(ids)}")
    if u == "giamdoc":
        phong_pt = {2, 5, 6, 7, 8, 9, 10, 11, 16} | NV_MOI_BE | NV_MOI_FE
        kiem("E  giamdoc: tầng 1 đoán việc ASP.NET Core thuộc phòng Phát triển, chỉ xét người phòng đó",
             b["suyLuanPhongBan"]["ketLuan"] == "CHAC_CHAN" and ids <= phong_pt and b["soUngVienDaXet"] < n,
             f"{b['suyLuanPhongBan']['ketLuan']}, xét {b['soUngVienDaXet']}, id {sorted(ids)}")

# ---------------------------------------------------------------------------
# F. Duyệt báo cáo kèm điểm
# ---------------------------------------------------------------------------
def bao_cao_dang_cho(task_id, u):
    """Báo cáo còn chờ duyệt của một nhiệm vụ, hoặc None nếu lần chạy trước đã duyệt mất.

    Bộ này ghi dữ liệu nên chạy lần hai mà chưa nạp lại 22/24 thì fixture không còn. Trả None
    để phần F báo đúng lý do, thay vì ném StopIteration làm sập cả bộ ở giữa chừng và giấu mất
    kết quả của tất cả những phần sau.
    """
    st, b = goi("GET", f"/api/nhiem-vu/{task_id}", tk[u])
    if st != 200:
        return None
    return next((x["id"] for x in b["danhSachBaoCao"] if x["reportStatus"] == "CHO_XAC_NHAN"), None)

bc33 = bao_cao_dang_cho(33, "leader.be")
bc68 = bao_cao_dang_cho(68, "tp.nhansu")
con_fixture = bc33 is not None and bc68 is not None
if not con_fixture:
    thieu = ", ".join(n for n, v in (("#33", bc33), ("#68", bc68)) if v is None)
    print()
    print(f"!! BỎ QUA phần F: {thieu} không còn báo cáo chờ duyệt — lần chạy trước đã duyệt mất.")
    print("   Nạp lại 22_seed_nhiem_vu.sql rồi 24_seed_v2.sql để chạy được đủ bộ.")
    print()
if con_fixture:
    st, b = goi("POST", f"/api/bao-cao/{bc33}/duyet", tk["leader.be"], {"xacNhan": True, "qualityScore": 7})
    kiem("F  điểm chất lượng 7 -> 400", st == 400, f"HTTP {st}: {loi(b)}")

    st, b = goi("POST", f"/api/bao-cao/{bc68}/duyet", tk["tp.phattrien"], {"xacNhan": True, "qualityScore": 4})
    kiem("F  trưởng phòng khác duyệt báo cáo không phải mình giao -> 403", st == 403, f"HTTP {st}")

    st, b = goi("POST", f"/api/bao-cao/{bc33}/duyet", tk["leader.be"],
                {"xacNhan": True, "reviewNote": "Kịch bản khôi phục rõ ràng.", "qualityScore": 5, "completionScore": 4})
    kiem("F  duyệt báo cáo đang chờ của #33 kèm điểm 5/4 -> 200",
         st == 200 and b.get("qualityScore") == 5 and b.get("completionScore") == 4, f"HTTP {st}: {b if st != 200 else ''}")

    st, b = goi("GET", "/api/nhiem-vu/33", tk["leader.be"])
    bc = next((x for x in b.get("danhSachBaoCao", []) if x["id"] == bc33), {}) if st == 200 else {}
    kiem("F  nhiệm vụ #33 thành HOAN_THANH, điểm lưu xuống DB",
         st == 200 and b["statusCode"] == "HOAN_THANH" and bc.get("qualityScore") == 5,
         f"{b.get('statusCode')} / điểm {bc.get('qualityScore')}" if st == 200 else st)


# ---------------------------------------------------------------------------
# G. AI tự đoán phòng khi tạo nhiệm vụ chưa giao
# ---------------------------------------------------------------------------
bang_luong = {"title": "Lập bảng lương và bảo hiểm tháng 10",
              "description": "Tính lương theo bảng chấm công tháng 10, khấu trừ thuế thu nhập cá nhân và đóng bảo hiểm xã hội.",
              "priority": "HIGH"}
st, b = tao_thang("giamdoc", bang_luong)
kiem("G  Giám đốc tạo việc bảng lương chưa giao -> AI gắn phòng Hành chính (4)",
     st == 201 and b["departmentId"] == 4, f"HTTP {st}, phòng {b.get('departmentId') if st == 201 else loi(b)}")

# Trưởng nhóm không còn tạo được nhiệm vụ gốc, nên nhánh "phòng đoán ra ngoài phạm vi người tạo"
# không còn đường vào từ API — Giám đốc thấy cả công ty.
st, b = tao_thang("leader.be", bang_luong)
kiem("G  Trưởng nhóm Backend tạo việc bảng lương -> 403 (chỉ Giám đốc tạo)",
     st == 403, f"HTTP {st}: {loi(b)}")

st, b = tao_thang("giamdoc",
            {"title": "Tối ưu truy vấn báo cáo doanh thu trên Oracle",
             "description": "Câu truy vấn tổng hợp chạy chậm, cần xem kế hoạch thực thi và bổ sung chỉ mục."})
kiem("G  Giám đốc tạo việc Oracle -> gắn phòng 2 (nhóm Backend hoặc để trống)",
     st == 201 and b["departmentId"] == 2 and b["teamId"] in (None, 1),
     f"HTTP {st}, phòng {b.get('departmentId')} nhóm {b.get('teamId')}" if st == 201 else loi(b))
if st == 201:
    st2, g = goi("POST", "/api/goi-y/nguoi-thuc-hien", tk["giamdoc"], {"taskId": b["id"], "soLuong": 3})
    kiem("G  kỹ năng AI trích lúc tạo được lưu lại và dùng khi gợi ý",
         st2 == 200 and len(g["kyNangYeuCau"]) > 0 and all(k["nguon"] == "AI" for k in g["kyNangYeuCau"]),
         [k["ten"] + "/" + k["nguon"] for k in g["kyNangYeuCau"]] if st2 == 200 else st2)
    kiem("G  gợi ý cho việc Oracle -> Giang đứng đầu",
         st2 == 200 and g["ungVien"][0]["userId"] == 9, g["ungVien"][0]["fullName"] if st2 == 200 else st2)

# ---------------------------------------------------------------------------
# H. Chuỗi giao việc: danh sách hẹp, quyền xem thông cả hai chiều
# ---------------------------------------------------------------------------
# Giám đốc giao xuống trưởng phòng, trưởng phòng giao tiếp xuống nhân viên. Việc con KHÔNG hiện
# trong danh sách của giám đốc, nhưng giám đốc vẫn mở được chi tiết để biết lệnh của mình đang
# nằm ở tay ai. Ngược lại nhân viên bấm lên được nhiệm vụ cha — nếu chặn chiều này thì chính
# khối "Chuỗi giao việc" trên màn hình của họ lại dẫn tới trang báo không có quyền.
st, cha_h = tao_thang("giamdoc", {
    "title": "Kiểm thử chuỗi giao việc", "description": "Việc gốc do giám đốc giao",
    "priority": "MEDIUM", "assigneeId": 2})

if st == 201:
    st, con_h = goi("POST", f"/api/nhiem-vu/{cha_h['id']}/giao-tiep-xuong", tk["tp.phattrien"], {
        "title": "Kiểm thử chuỗi giao việc — phần con", "priority": "MEDIUM", "assigneeId": 7})
    kiem("H  trưởng phòng giao tiếp xuống nhân viên -> 201", st == 201,
         f"HTTP {st}: {loi(con_h)}")

    if st == 201:
        DA_TAO.append((con_h["id"], "tp.phattrien"))

        st, b = goi("GET", "/api/nhiem-vu?kichThuocTrang=500", tk["giamdoc"])
        trong_ds = any(t["id"] == con_h["id"] for t in (b["danhSach"] if st == 200 else []))
        kiem("H  nhiệm vụ con KHÔNG hiện trong danh sách của giám đốc", not trong_ds,
             f"có trong danh sách: {trong_ds}")

        st, _ = goi("GET", f"/api/nhiem-vu/{con_h['id']}", tk["giamdoc"])
        kiem("H  giám đốc mở được chi tiết nhiệm vụ con (xuôi theo chuỗi) -> 200",
             st == 200, f"HTTP {st}")

        st, _ = goi("GET", f"/api/nhiem-vu/{cha_h['id']}", tk["nv.cuong"])
        kiem("H  nhân viên mở được nhiệm vụ cha (ngược theo chuỗi) -> 200",
             st == 200, f"HTTP {st}")

        st, b = goi("GET", "/api/nhiem-vu?kichThuocTrang=500", tk["nv.cuong"])
        trong_ds = any(t["id"] == cha_h["id"] for t in (b["danhSach"] if st == 200 else []))
        kiem("H  nhiệm vụ cha KHÔNG hiện trong danh sách của nhân viên", not trong_ds,
             f"có trong danh sách: {trong_ds}")

        st, _ = goi("GET", f"/api/nhiem-vu/{con_h['id']}", tk["tp.nhansu"])
        kiem("H  người ngoài chuỗi không mở được -> 403", st == 403, f"HTTP {st}")

# ---------------------------------------------------------------------------
# I. Dừng, huỷ và giao tiếp xuống — ranh giới giữa hai thao tác
# ---------------------------------------------------------------------------
# Khoá lại một lỗi thật: trước 06/10/2026, DungDuoc() dùng chung cho cả tạm dừng lẫn huỷ, nên
# tạm dừng HAI LẦN ghi đè PREV_STATUS_CODE bằng chính TAM_DUNG. Mở lại sau đó đặt
# StatusCode = TAM_DUNG với StopReason = NULL, vi phạm CK_TASKS_LY_DO_DUNG, và nhiệm vụ KẸT
# VĨNH VIỄN — lần nào mở cũng HTTP 409.
#
# Bốn ca đầu kiểm cái đã sửa; bốn ca sau kiểm những thứ PHẢI VẪN CHẠY, vì chỗ sửa nằm đúng
# trên đường đi của chúng.


def _tao_da_nhan(hau_to):
    """Tạo nhiệm vụ giao trưởng phòng Phát triển rồi cho tiếp nhận, trả về id."""
    st, b = tao_thang("giamdoc", {
        "title": "Kiểm thử dừng " + hau_to, "description": "ranh giới dừng/huỷ",
        "priority": "MEDIUM", "assigneeId": 2})
    if st != 201:
        return None
    goi("POST", f"/api/nhiem-vu/{b['id']}/tiep-nhan", tk["tp.phattrien"])
    return b["id"]


_a = _tao_da_nhan("chồng dừng")
if _a:
    goi("POST", f"/api/nhiem-vu/{_a}/tam-dung", tk["giamdoc"],
        {"lyDo": "Lần một.", "kemNhiemVuCon": False})
    st, b = goi("POST", f"/api/nhiem-vu/{_a}/tam-dung", tk["giamdoc"],
                {"lyDo": "Lần hai.", "kemNhiemVuCon": False})
    kiem("I  tạm dừng việc ĐANG tạm dừng -> 400", st == 400, f"HTTP {st}: {loi(b)[:60]}")

    st, b = goi("POST", f"/api/nhiem-vu/{_a}/mo-lai", tk["giamdoc"])
    kiem("I  mở lại về đúng trạng thái trước khi dừng",
         st == 200 and b.get("tenTrangThai") == "Đang thực hiện",
         b.get("tenTrangThai") if st == 200 else f"HTTP {st}: {loi(b)[:50]}")

_b = _tao_da_nhan("huỷ khi đang dừng")
if _b:
    goi("POST", f"/api/nhiem-vu/{_b}/tam-dung", tk["giamdoc"],
        {"lyDo": "Dừng để cân nhắc.", "kemNhiemVuCon": False})
    st, b = goi("POST", f"/api/nhiem-vu/{_b}/huy", tk["giamdoc"],
                {"lyDo": "Cân nhắc xong, bỏ hẳn.", "kemNhiemVuCon": False})
    kiem("I  huỷ hẳn việc đang tạm dừng -> VẪN được",
         st == 200 and b.get("tenTrangThai") == "Đã huỷ",
         b.get("tenTrangThai") if st == 200 else f"HTTP {st}: {loi(b)[:50]}")

_c = _tao_da_nhan("giao tiếp khi dừng")
if _c:
    goi("POST", f"/api/nhiem-vu/{_c}/tam-dung", tk["giamdoc"],
        {"lyDo": "Hoãn.", "kemNhiemVuCon": False})
    st, b = goi("POST", f"/api/nhiem-vu/{_c}/giao-tiep-xuong", tk["tp.phattrien"],
                {"title": "Kiểm thử dừng con", "priority": "MEDIUM", "assigneeId": 7})
    kiem("I  giao tiếp xuống khi nhiệm vụ cha đang dừng -> 400", st == 400,
         f"HTTP {st}: {loi(b)[:60]}")

    goi("POST", f"/api/nhiem-vu/{_c}/mo-lai", tk["giamdoc"])
    st, b = goi("POST", f"/api/nhiem-vu/{_c}/giao-tiep-xuong", tk["tp.phattrien"],
                {"title": "Kiểm thử dừng con", "priority": "MEDIUM", "assigneeId": 7})
    kiem("I  mở lại rồi giao tiếp xuống -> 201", st == 201, f"HTTP {st}: {loi(b)[:60]}")
    _con = b.get("id") if st == 201 else None

    if _con:
        DA_TAO.append((_con, "tp.phattrien"))
        goi("POST", f"/api/nhiem-vu/{_con}/tiep-nhan", tk["nv.cuong"])
        goi("POST", f"/api/nhiem-vu/{_con}/tam-dung", tk["tp.phattrien"],
            {"lyDo": "Trưởng phòng tự dừng vì lý do riêng.", "kemNhiemVuCon": False})

        goi("POST", f"/api/nhiem-vu/{_c}/tam-dung", tk["giamdoc"],
            {"lyDo": "Giám đốc dừng.", "kemNhiemVuCon": True})
        st, b = goi("GET", f"/api/nhiem-vu/{_con}", tk["tp.phattrien"])
        kiem("I  tạm dừng cha KHÔNG ghi đè lý do riêng của con",
             st == 200 and "lý do riêng" in str(b.get("lyDoDung", "")),
             str(b.get("lyDoDung"))[:60] if st == 200 else f"HTTP {st}")

        goi("POST", f"/api/nhiem-vu/{_c}/mo-lai", tk["giamdoc"])
        st, b = goi("GET", f"/api/nhiem-vu/{_con}", tk["tp.phattrien"])
        kiem("I  mở lại cha KHÔNG mở nhầm con tự dừng",
             st == 200 and b.get("tenTrangThai") == "Tạm dừng",
             b.get("tenTrangThai") if st == 200 else f"HTTP {st}")

        goi("POST", f"/api/nhiem-vu/{_c}/huy", tk["giamdoc"],
            {"lyDo": "Bỏ hẳn nhánh này.", "kemNhiemVuCon": True})
        st, b = goi("GET", f"/api/nhiem-vu/{_con}", tk["tp.phattrien"])
        kiem("I  huỷ cha -> con đang tạm dừng cũng bị huỷ theo",
             st == 200 and b.get("tenTrangThai") == "Đã huỷ",
             b.get("tenTrangThai") if st == 200 else f"HTTP {st}")

# ---------------------------------------------------------------------------
# J. Sửa và xoá nhiệm vụ — ranh giới theo trạng thái và theo người
# ---------------------------------------------------------------------------
# Hai chức năng này có ở backend từ đầu nhưng GIAO DIỆN chưa bao giờ gọi tới, nên không ai phát
# hiện là chúng chưa được kiểm. Nối vào màn chi tiết ngày 18/11/2026; mục này khoá lại đúng
# những điều kiện mà NhiemVuService.SuaAsync và XoaAsync đặt ra, để giao diện và backend không
# lệch nhau về sau.


def _tao_j(hau_to, giao=False):
    than = {"title": "Kiểm thử sửa " + hau_to, "description": "nội dung ban đầu",
            "priority": "LOW"}
    if giao:
        than["assigneeId"] = 2
    st, b = tao_thang("giamdoc", than)
    return b["id"] if st == 201 else None


_a = _tao_j("khi mới tạo")
if _a:
    st, b = goi("PUT", f"/api/nhiem-vu/{_a}", tk["giamdoc"],
                {"title": "Kiểm thử sửa khi mới tạo (đã sửa)", "description": "nội dung mới",
                 "priority": "HIGH"})
    kiem("J  sửa khi Mới tạo -> 200, nội dung đổi theo",
         st == 200 and b.get("priority") == "HIGH" and "đã sửa" in b.get("title", ""),
         f"HTTP {st}: {b.get('title') if st == 200 else loi(b)[:50]}")

    st, b = goi("PUT", f"/api/nhiem-vu/{_a}", tk["tp.phattrien"], {"title": "cướp quyền"})
    kiem("J  người không phải người tạo sửa -> 403", st == 403, f"HTTP {st}")

_b = _tao_j("khi đã giao", giao=True)
if _b:
    st, b = goi("PUT", f"/api/nhiem-vu/{_b}", tk["giamdoc"],
                {"title": "Kiểm thử sửa khi đã giao (đã sửa)", "priority": "MEDIUM"})
    kiem("J  sửa khi Đã giao -> VẪN được", st == 200, f"HTTP {st}: {loi(b)[:50]}")

    goi("POST", f"/api/nhiem-vu/{_b}/tiep-nhan", tk["tp.phattrien"])
    st, b = goi("PUT", f"/api/nhiem-vu/{_b}", tk["giamdoc"], {"title": "sửa lần hai"})
    kiem("J  sửa khi Đang thực hiện -> 400", st == 400, f"HTTP {st}: {loi(b)[:50]}")

    st, _ = goi("DELETE", f"/api/nhiem-vu/{_b}", tk["giamdoc"])
    kiem("J  xoá khi đã có tiến độ -> 400", st == 400, f"HTTP {st}")

_c = _tao_j("rồi xoá")
if _c:
    st, _ = goi("DELETE", f"/api/nhiem-vu/{_c}", tk["giamdoc"])
    kiem("J  xoá khi Mới tạo, chưa có dữ liệu con -> 204", st == 204, f"HTTP {st}")
    st, _ = goi("GET", f"/api/nhiem-vu/{_c}", tk["giamdoc"])
    kiem("J  xoá rồi thì không mở được nữa -> 404", st == 404, f"HTTP {st}")

# ---------------------------------------------------------------------------
# K. Tệp đính kèm — quyền đi theo quyền xem nhiệm vụ
# ---------------------------------------------------------------------------
# Bảng TASK_ATTACHMENTS, entity và DTO có từ đầu nhưng KHÔNG có endpoint nào, nên chức năng
# này chưa bao giờ dùng được. Nối vào ngày 18/11/2026. Mục này khoá lại phần bảo mật: ai mở
# được nhiệm vụ thì tải lên và tải về được, ai không thì 403; tên tệp người dùng đặt không
# được dùng làm tên trên đĩa.

_NOI_DUNG = "Nội dung tệp thử — có tiếng Việt có dấu.\n".encode("utf-8") * 20
st, _k = tao_thang("giamdoc", {"title": "Kiểm thử tệp đính kèm", "description": "thử tệp",
                               "priority": "LOW"})
if st == 201:
    _kid = _k["id"]
    st, b = goi_tep(f"/api/nhiem-vu/{_kid}/tep", tk["giamdoc"], "bao cáo quý 3.txt",
                    _NOI_DUNG, "text/plain")
    kiem("K  tải tệp lên -> 200, giữ đúng tên gốc có dấu",
         st == 200 and b.get("fileName") == "bao cáo quý 3.txt",
         f"HTTP {st}: {b.get('fileName') or b.get('detail', '')[:40]}")
    _tep = b.get("id") if st == 200 else None

    if _tep:
        st, b = goi("GET", f"/api/nhiem-vu/{_kid}", tk["giamdoc"])
        kiem("K  tệp hiện trong chi tiết nhiệm vụ",
             st == 200 and any(t["id"] == _tep for t in b.get("tepDinhKem", [])),
             f"{len(b.get('tepDinhKem', []))} tệp")

        st, du_lieu, cd = tai_tep_ve(f"/api/tep/{_tep}", tk["giamdoc"])
        kiem("K  tải về -> nội dung khớp từng byte", st == 200 and du_lieu == _NOI_DUNG,
             f"HTTP {st}, {len(du_lieu)}/{len(_NOI_DUNG)} byte")

        st, _, _ = tai_tep_ve(f"/api/tep/{_tep}", tk["tp.nhansu"])
        kiem("K  người không xem được nhiệm vụ tải về -> 403", st == 403, f"HTTP {st}")

        st, b = goi_tep(f"/api/nhiem-vu/{_kid}/tep", tk["tp.nhansu"], "chen.txt", b"x")
        kiem("K  người ngoài phạm vi tải lên -> 403", st == 403, f"HTTP {st}")

        st, b = goi_tep(f"/api/nhiem-vu/{_kid}/tep", tk["giamdoc"], "rong.txt", b"")
        kiem("K  tệp rỗng -> 400", st == 400, f"HTTP {st}")

        st, b = goi("DELETE", f"/api/nhiem-vu/{_kid}", tk["giamdoc"])
        kiem("K  nhiệm vụ còn tệp đính kèm -> không xoá được", st == 400, f"HTTP {st}")

        st, _ = goi("DELETE", f"/api/tep/{_tep}", tk["giamdoc"])
        kiem("K  gỡ tệp -> 204", st == 204, f"HTTP {st}")

        st, _, _ = tai_tep_ve(f"/api/tep/{_tep}", tk["giamdoc"])
        kiem("K  gỡ rồi thì tải về -> 404", st == 404, f"HTTP {st}")

# Dòng dữ liệu mẫu có metadata nhưng chưa bao giờ có tệp trên đĩa — phải báo lỗi rõ chứ không 500.
st, _, _ = tai_tep_ve("/api/tep/1", tk["giamdoc"])
kiem("K  dòng mẫu không có tệp thật -> báo lỗi rõ, không phải 500",
     st in (403, 404), f"HTTP {st}")

# ---------------------------------------------------------------------------
# L. Chặn dò mật khẩu — sai nhiều lần liên tiếp thì tạm khoá
# ---------------------------------------------------------------------------
# Thêm ngày 15/12/2026. BCrypt hệ số 11 làm mỗi lần thử mất khoảng một phần mười giây, nhưng
# chậm không phải là chặn — để nguyên thì vẫn dò được vài trăm nghìn mật khẩu mỗi ngày.
#
# Dùng tên KHÔNG CÓ THẬT để thử. Thử bằng tài khoản thật thì chính nó bị khoá một phút, và mọi
# ca phía sau trong cùng lần chạy sẽ hỏng theo — bộ đếm khoá theo cặp (tên + địa chỉ IP) nên
# một tên giả không đụng tới tài khoản nào đang dùng.
# Tên khác nhau mỗi lần chạy. Dùng một tên cố định thì chạy bộ này hai lần trong vòng một
# phút sẽ thấy ngay năm lần sai đầu đã trả 429 — vì lần chạy trước còn để lại lệnh chặn chưa
# hết hạn — và mục L trượt oan. Bộ đếm khoá theo cặp (tên + IP) nên tên mới là bộ đếm mới.
_TEN_GIA = f"khong.ton.tai.{uuid.uuid4().hex[:12]}"
_ma_dang_nhap = []
for _i in range(6):
    _st, _ = goi("POST", "/api/auth/login",
                 than={"username": _TEN_GIA, "password": f"saibet{_i}"})
    _ma_dang_nhap.append(_st)

kiem("L  năm lần sai đầu đều trả 401",
     all(m == 401 for m in _ma_dang_nhap[:5]), f"{_ma_dang_nhap[:5]}")
kiem("L  lần thứ sáu bị chặn -> 429", _ma_dang_nhap[5] == 429, f"HTTP {_ma_dang_nhap[5]}")

_st, _b = goi("POST", "/api/auth/login",
              than={"username": _TEN_GIA, "password": f"saibet{_i}"})
kiem("L  thông báo chặn có nói rõ phải chờ bao lâu",
     _st == 429 and "giây" in loi(_b), f"HTTP {_st}: {loi(_b)[:60]}")

# Khoá theo cặp tên + IP, nên một tên bị chặn không kéo theo tên khác từ cùng máy.
_st, _ = goi("POST", "/api/auth/login",
             than={"username": "nv.tuan", "password": MAT_KHAU})
kiem("L  tên khác từ cùng máy KHÔNG bị vạ lây -> 200", _st == 200, f"HTTP {_st}")

# Gõ nhầm rồi gõ đúng là chuyện thường ngày: lần đúng phải xoá sạch bộ đếm, nếu không người
# dùng bình thường sẽ bị chặn oan sau vài ngày cộng dồn.
for _ in range(3):
    goi("POST", "/api/auth/login", than={"username": "nv.hoa", "password": "gonham"})
_st, _ = goi("POST", "/api/auth/login", than={"username": "nv.hoa", "password": MAT_KHAU})
kiem("L  sai ba lần rồi đúng -> vẫn vào được", _st == 200, f"HTTP {_st}")
for _ in range(4):
    goi("POST", "/api/auth/login", than={"username": "nv.hoa", "password": "gonham"})
_st, _ = goi("POST", "/api/auth/login", than={"username": "nv.hoa", "password": MAT_KHAU})
kiem("L  lần đúng đã xoá bộ đếm, bốn lần sai tiếp theo chưa chạm ngưỡng",
     _st == 200, f"HTTP {_st}")

# ---------------------------------------------------------------------------
# M. Lọc đuôi tệp đính kèm — danh sách cho phép
# ---------------------------------------------------------------------------
# Thêm ngày 15/12/2026. Trước đó chỉ chặn tệp rỗng và tệp quá 10 MB, nên hệ thống có thể bị
# dùng làm nơi phát tán tệp thực thi cho đồng nghiệp tải về rồi mở bằng tay.

st, _m = tao_thang("giamdoc", {"title": "Kiểm thử lọc đuôi tệp", "description": "thử đuôi",
                               "priority": "LOW"})
if st == 201:
    _mid = _m["id"]
    _tep_da_tao = []

    st, b = goi_tep(f"/api/nhiem-vu/{_mid}/tep", tk["giamdoc"], "virus.exe", b"MZ\x90\x00")
    kiem("M  tệp .exe bị từ chối -> 400", st == 400, f"HTTP {st}")
    kiem("M  thông báo có liệt kê các đuôi được phép",
         st == 400 and ".pdf" in loi(b), loi(b)[:60])

    st, _ = goi_tep(f"/api/nhiem-vu/{_mid}/tep", tk["giamdoc"], "chay.bat", b"echo hi")
    kiem("M  tệp .bat bị từ chối -> 400", st == 400, f"HTTP {st}")

    st, _ = goi_tep(f"/api/nhiem-vu/{_mid}/tep", tk["giamdoc"], "khongcoduoi", b"abc")
    kiem("M  tệp không có phần mở rộng bị từ chối -> 400", st == 400, f"HTTP {st}")

    # Đuôi viết hoa vẫn phải nhận: người dùng Windows hay có tệp .PDF, .JPG.
    st, b = goi_tep(f"/api/nhiem-vu/{_mid}/tep", tk["giamdoc"], "ke hoach.PDF", b"%PDF-1.4")
    kiem("M  đuôi viết hoa .PDF vẫn nhận -> 200", st == 200, f"HTTP {st}")
    if st == 200 and b.get("id"):
        _tep_da_tao.append(b["id"])

    st, b = goi_tep(f"/api/nhiem-vu/{_mid}/tep", tk["giamdoc"], "bang luong.xlsx", b"PK\x03\x04")
    kiem("M  tệp .xlsx vẫn nhận -> 200", st == 200, f"HTTP {st}")
    if st == 200 and b.get("id"):
        _tep_da_tao.append(b["id"])

    # Gỡ hết tệp, nếu không thì don_dep() không xoá được nhiệm vụ này.
    for _t in _tep_da_tao:
        goi("DELETE", f"/api/tep/{_t}", tk["giamdoc"])

# ---------------------------------------------------------------------------
# N. Ai duyệt: cấp giữa tổng hợp rồi trình lên, người giao gốc duyệt cả nhánh
# ---------------------------------------------------------------------------
# Luật từ 16/12/2026. Trước đó người giao trực tiếp xác nhận luôn, nên trưởng phòng duyệt và chấm
# điểm việc của nhân viên, còn Giám đốc chỉ duyệt bản tổng hợp. Nay:
#   - cấp giữa KHÔNG xác nhận phần việc cấp dưới, chỉ trả lại được (khi việc cha còn mở);
#   - cấp giữa trình việc của mình khi mọi việc con đã TRÌNH — chưa cần hoàn thành;
#   - người giao gốc xác nhận một lần: cả nhánh hoàn thành, mỗi người một điểm riêng.
# Chuỗi dựng ở đây: giám đốc -> tp.phattrien -> {Cường; leader.be -> Dung}.
#
# Các việc này có tiến độ và báo cáo nên API không xoá được. Tiêu đề bắt đầu bằng "Kiểm thử duyệt
# nhánh" để 25_don_rac_kiem_thu.sql dọn cả dữ liệu con — để lại thì việc hoàn thành có điểm lọt
# vào lịch sử mà phần AI dùng để chấm hiệu suất.


def _trinh(task_id, u, noi_dung="Đã xong phần việc, kèm cách kiểm chứng."):
    """Báo tiến độ 100% rồi trình lên."""
    goi("POST", f"/api/nhiem-vu/{task_id}/tien-do", tk[u], {"progressPercent": 100, "content": "Xong."})
    return goi("POST", f"/api/nhiem-vu/{task_id}/bao-cao", tk[u], {"content": noi_dung})


def _chi_tiet(task_id, u):
    """Chi tiết nhiệm vụ và id lần trình đang chờ (None nếu không có)."""
    st, b = goi("GET", f"/api/nhiem-vu/{task_id}", tk[u])
    if st != 200:
        return {}, None
    return b, next((x["id"] for x in b["danhSachBaoCao"] if x["reportStatus"] == "CHO_XAC_NHAN"), None)


st, b = tao_thang("giamdoc", {"title": "Kiểm thử duyệt nhánh — gốc", "description": "luồng duyệt mới",
                              "priority": "MEDIUM", "assigneeId": 2})
_g = b["id"] if st == 201 else None
_c1 = _c2 = _ch = None
if _g:
    st, b = goi("POST", f"/api/nhiem-vu/{_g}/giao-tiep-xuong", tk["tp.phattrien"],
                {"title": "Kiểm thử duyệt nhánh — phần Cường", "priority": "MEDIUM", "assigneeId": 7})
    _c1 = b.get("id") if st == 201 else None
    st, b = goi("POST", f"/api/nhiem-vu/{_g}/giao-tiep-xuong", tk["tp.phattrien"],
                {"title": "Kiểm thử duyệt nhánh — phần nhóm Backend", "priority": "MEDIUM", "assigneeId": 5})
    _c2 = b.get("id") if st == 201 else None
    if _c2:
        st, b = goi("POST", f"/api/nhiem-vu/{_c2}/giao-tiep-xuong", tk["leader.be"],
                    {"title": "Kiểm thử duyệt nhánh — phần Dung", "priority": "MEDIUM", "assigneeId": 8})
        _ch = b.get("id") if st == 201 else None
    kiem("N  dựng chuỗi giám đốc -> trưởng phòng -> {Cường; trưởng nhóm -> Dung}",
         all((_c1, _c2, _ch)), f"con {_c1}, {_c2}, cháu {_ch}")

if all((_g, _c1, _c2, _ch)):
    goi("POST", f"/api/nhiem-vu/{_c1}/tiep-nhan", tk["nv.cuong"])
    st, b = _trinh(_c1, "nv.cuong")
    kiem("N  nhân viên đạt 100% rồi trình lên trưởng phòng -> 200", st == 200, f"HTTP {st}: {loi(b)[:60]}")

    _, _bc1 = _chi_tiet(_c1, "tp.phattrien")
    st, b = goi("POST", f"/api/bao-cao/{_bc1}/duyet", tk["tp.phattrien"], {"xacNhan": True, "qualityScore": 5})
    kiem("N  trưởng phòng xác nhận hoàn thành việc của nhân viên -> 400 (duyệt cùng cả nhánh)",
         st == 400 and "duyệt cùng cả nhánh" in loi(b), f"HTTP {st}: {loi(b)[:60]}")

    st, b = goi("POST", f"/api/bao-cao/{_bc1}/duyet", tk["giamdoc"], {"xacNhan": True, "qualityScore": 5})
    kiem("N  giám đốc duyệt thẳng việc con do người khác giao -> 403", st == 403, f"HTTP {st}")

    st, b = goi("POST", f"/api/nhiem-vu/{_g}/bao-cao", tk["tp.phattrien"], {"content": "Tổng hợp."})
    kiem("N  trưởng phòng trình khi nhánh nhóm Backend chưa trình -> 400",
         st == 400 and "chưa trình lên" in loi(b), f"HTTP {st}: {loi(b)[:60]}")

    goi("POST", f"/api/nhiem-vu/{_ch}/tiep-nhan", tk["nv.dung"])
    _trinh(_ch, "nv.dung")
    st, b = goi("POST", f"/api/nhiem-vu/{_c2}/tien-do", tk["leader.be"], {"progressPercent": 100})
    kiem("N  trưởng nhóm tự báo tiến độ việc đã giao xuống -> 400", st == 400, f"HTTP {st}")
    st, b = goi("POST", f"/api/nhiem-vu/{_c2}/bao-cao", tk["leader.be"], {"content": "Nhóm Backend xong."})
    kiem("N  trưởng nhóm xác nhận tổng hợp khi việc con mới CHỜ, chưa hoàn thành -> 200",
         st == 200, f"HTTP {st}: {loi(b)[:60]}")

    st, b = goi("POST", f"/api/bao-cao/{_bc1}/duyet", tk["tp.phattrien"], {"xacNhan": False})
    kiem("N  trả lại mà không nêu lý do -> 400", st == 400, f"HTTP {st}")
    st, b = goi("POST", f"/api/bao-cao/{_bc1}/duyet", tk["tp.phattrien"],
                {"xacNhan": False, "reviewNote": "Thiếu phần kiểm chứng."})
    d, _ = _chi_tiet(_c1, "nv.cuong")
    kiem("N  trưởng phòng trả lại phần việc nhân viên -> 200, việc con mở lại",
         st == 200 and d.get("statusCode") == "YEU_CAU_BO_SUNG", f"HTTP {st}, {d.get('statusCode')}")
    _trinh(_c1, "nv.cuong", "Đã bổ sung phần kiểm chứng.")

    st, b = goi("POST", f"/api/nhiem-vu/{_g}/bao-cao", tk["tp.phattrien"], {"content": "Tổng hợp hai nhánh."})
    kiem("N  trưởng phòng xác nhận tổng hợp và trình giám đốc -> 200", st == 200, f"HTTP {st}: {loi(b)[:60]}")

    _, _bc1b = _chi_tiet(_c1, "tp.phattrien")
    st, b = goi("POST", f"/api/bao-cao/{_bc1b}/duyet", tk["tp.phattrien"],
                {"xacNhan": False, "reviewNote": "Trả lại sau khi đã trình."})
    kiem("N  đã trình việc cha thì không trả lại phần việc bên dưới được -> 400",
         st == 400 and "khoá theo" in loi(b), f"HTTP {st}: {loi(b)[:60]}")

    d, _bcg = _chi_tiet(_g, "giamdoc")
    pv = {x["taskId"]: x for x in d.get("phanViecTrongNhanh", [])}
    kiem("N  chi tiết việc gốc liệt kê đủ ba phần việc của nhánh, đúng cấp, người duyệt là giám đốc",
         set(pv) == {_c1, _c2, _ch} and pv[_c1]["cap"] == 1 and pv[_ch]["cap"] == 2
         and all(x.get("baoCaoId") for x in pv.values()) and d.get("nguoiDuyetId") == 1,
         f"{sorted(pv)}, người duyệt {d.get('nguoiDuyetId')}")

    st, b = goi("POST", f"/api/bao-cao/{_bcg}/duyet", tk["giamdoc"],
                {"xacNhan": True, "qualityScore": 5, "diemPhanViec": [{"taskId": 1, "qualityScore": 3}]})
    kiem("N  chấm điểm cho nhiệm vụ ngoài nhánh -> 400", st == 400, f"HTTP {st}: {loi(b)[:60]}")

    _diem = {_g: (5, 5), _c1: (4, 4), _c2: (3, 5), _ch: (5, 3)}
    st, b = goi("POST", f"/api/bao-cao/{_bcg}/duyet", tk["giamdoc"],
                {"xacNhan": True, "reviewNote": "Đạt.", "qualityScore": 5, "completionScore": 5,
                 "diemPhanViec": [{"taskId": t, "qualityScore": q, "completionScore": c}
                                  for t, (q, c) in _diem.items() if t != _g]})
    kiem("N  giám đốc xác nhận cả nhánh -> 200", st == 200, f"HTTP {st}: {loi(b)[:60]}")

    _ket = {}
    for _t, (_q, _c) in _diem.items():
        d, _ = _chi_tiet(_t, "giamdoc")
        bc = next((x for x in d.get("danhSachBaoCao", []) if x["reportStatus"] == "DA_XAC_NHAN"), {})
        _ket[_t] = (d.get("statusCode"), bc.get("qualityScore"), bc.get("completionScore"), bc.get("reviewerId"))
    kiem("N  cả bốn phần việc HOAN_THANH, mỗi người đúng điểm của mình, người duyệt là giám đốc",
         all(_ket[_t] == ("HOAN_THANH", q, c, 1) for _t, (q, c) in _diem.items()), _ket)

# Đường trả lại từ trên xuống: giám đốc trả việc gốc, phần việc bên dưới vẫn khoá ở trạng thái chờ
# cho tới khi trưởng phòng quyết định trả tiếp phần nào.
st, b = tao_thang("giamdoc", {"title": "Kiểm thử duyệt nhánh — trả lại", "description": "trả lại từ trên",
                              "priority": "LOW", "assigneeId": 2})
_r = b["id"] if st == 201 else None
if _r:
    st, b = goi("POST", f"/api/nhiem-vu/{_r}/giao-tiep-xuong", tk["tp.phattrien"],
                {"title": "Kiểm thử duyệt nhánh — trả lại, phần Cường", "priority": "LOW", "assigneeId": 7})
    _cr = b.get("id") if st == 201 else None
    if _cr:
        goi("POST", f"/api/nhiem-vu/{_cr}/tiep-nhan", tk["nv.cuong"])
        _trinh(_cr, "nv.cuong")
        goi("POST", f"/api/nhiem-vu/{_r}/bao-cao", tk["tp.phattrien"], {"content": "Tổng hợp."})
        _, _bcr = _chi_tiet(_r, "giamdoc")
        st, b = goi("POST", f"/api/bao-cao/{_bcr}/duyet", tk["giamdoc"],
                    {"xacNhan": False, "reviewNote": "Phần của Cường chưa đạt."})
        d_r, _ = _chi_tiet(_r, "giamdoc")
        d_c, _bccr = _chi_tiet(_cr, "tp.phattrien")
        kiem("N  giám đốc yêu cầu bổ sung -> việc gốc mở lại, phần việc bên dưới vẫn chờ",
             st == 200 and d_r.get("statusCode") == "YEU_CAU_BO_SUNG" and d_c.get("statusCode") == "CHO_XAC_NHAN",
             f"HTTP {st}, gốc {d_r.get('statusCode')}, con {d_c.get('statusCode')}")
        st, b = goi("POST", f"/api/bao-cao/{_bccr}/duyet", tk["tp.phattrien"],
                    {"xacNhan": False, "reviewNote": "Giám đốc yêu cầu làm lại."})
        kiem("N  việc gốc mở lại thì trưởng phòng trả tiếp xuống nhân viên được -> 200",
             st == 200, f"HTTP {st}: {loi(b)[:60]}")
    # Huỷ cả nhánh: lỡ chưa chạy script dọn thì việc dở cũng không cộng vào khối lượng của ai.
    goi("POST", f"/api/nhiem-vu/{_r}/huy", tk["giamdoc"], {"lyDo": "Dọn sau kiểm thử.", "kemNhiemVuCon": True})

# ---------------------------------------------------------------------------
dat = sum(1 for d, _, _ in KET_QUA if d)
for d, ten, ct in KET_QUA:
    print(f"{'ĐẠT ' if d else 'LỖI'}  {ten}" + ("" if d else f"   <-- {ct}"))
don_dep()
print(f"\n{dat}/{len(KET_QUA)} đạt")
if not CO_NHUNG:
    print("Chạy không có dịch vụ nhúng — các ca đoán phòng mục G trượt vì lý do này,")
    print("không phải vì mã nguồn hỏng. Bật dịch vụ rồi chạy lại để có con số thật.")
sys.exit(0 if dat == len(KET_QUA) else 1)
