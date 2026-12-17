namespace TaskApp.Api.Dtos;

/// <summary>Điều kiện lọc danh sách nhiệm vụ.</summary>
public sealed class NhiemVuLocRequest
{
    /// <summary>Lọc theo mã trạng thái, ví dụ <c>DANG_THUC_HIEN</c>. Bỏ trống = mọi trạng thái.</summary>
    public string? StatusCode { get; set; }

    /// <summary>Lọc theo mức ưu tiên: LOW / MEDIUM / HIGH.</summary>
    public string? Priority { get; set; }

    /// <summary>Lọc theo người thực hiện.</summary>
    public long? AssigneeId { get; set; }

    /// <summary>Lọc theo người tạo.</summary>
    public long? CreatorId { get; set; }

    /// <summary>Tìm trong tiêu đề, không phân biệt hoa thường.</summary>
    public string? TuKhoa { get; set; }

    /// <summary>Chỉ lấy nhiệm vụ chưa có người thực hiện.</summary>
    public bool? ChuaGiao { get; set; }

    /// <summary>Chỉ lấy nhiệm vụ quá hạn mà chưa hoàn thành.</summary>
    public bool? QuaHan { get; set; }

    public DateTime? HanTuNgay { get; set; }
    public DateTime? HanDenNgay { get; set; }

    public int Trang { get; set; } = 1;
    public int KichThuocTrang { get; set; } = 20;

    /// <summary>Sắp xếp: <c>duedate</c> | <c>priority</c> | <c>created</c> | <c>title</c>.</summary>
    public string? SapXep { get; set; }

    /// <summary>Giảm dần hay không.</summary>
    public bool GiamDan { get; set; }
}

/// <summary>Nhiệm vụ ở dạng rút gọn, dùng cho danh sách.</summary>
public class NhiemVuTomTatDto
{
    public long Id { get; set; }
    public string Title { get; set; } = string.Empty;

    public string Priority { get; set; } = string.Empty;
    public string TenUuTien { get; set; } = string.Empty;

    public string StatusCode { get; set; } = string.Empty;
    public string TenTrangThai { get; set; } = string.Empty;

    public long CreatorId { get; set; }
    public string? TenNguoiTao { get; set; }

    public long? AssigneeId { get; set; }
    public string? TenNguoiThucHien { get; set; }

    /// <summary>Phòng thực thi. Rỗng khi nhiệm vụ chưa giao và chưa được gắn phòng.</summary>
    public long? DepartmentId { get; set; }
    public string? TenPhongBan { get; set; }

    /// <summary>Nhóm phụ trách. Rỗng với phòng không chia nhóm.</summary>
    public long? TeamId { get; set; }
    public string? TenNhom { get; set; }

    public DateTime? StartDate { get; set; }
    public DateTime? DueDate { get; set; }

    /// <summary>Số ngày còn lại tới hạn. Âm là đã quá hạn. Null khi chưa đặt hạn.</summary>
    public int? SoNgayConLai { get; set; }

    /// <summary>Quá hạn mà chưa hoàn thành.</summary>
    public bool QuaHan { get; set; }

    /// <summary>
    /// Phần trăm tiến độ hiện tại: số tự báo mới nhất trong TASK_PROGRESS, hoặc — khi
    /// <see cref="LaTongHop"/> — số tổng hợp từ các việc con (Services/TienDoTongHop).
    /// </summary>
    public int? TienDoPhanTram { get; set; }

    /// <summary>
    /// Đã giao xuống cấp dưới: tiến độ là số tổng hợp từ việc con, người nhận không tự báo nữa.
    /// </summary>
    public bool LaTongHop { get; set; }

    /// <summary>Số việc con chưa huỷ. Chỉ có nghĩa khi <see cref="LaTongHop"/>.</summary>
    public int SoViecCon { get; set; }

    /// <summary>Số việc con đã được duyệt hoàn thành. Chỉ có nghĩa khi <see cref="LaTongHop"/>.</summary>
    public int SoViecConXong { get; set; }

    /// <summary>
    /// Số việc con đã trình lên (đang chờ hoặc đã hoàn thành) — đủ hết thì người nhận xác nhận
    /// tổng hợp và trình lên được. Chỉ có nghĩa khi <see cref="LaTongHop"/>.
    /// </summary>
    public int SoViecConDaTrinh { get; set; }

    public DateTime? CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

/// <summary>Nhiệm vụ đầy đủ, kèm lịch sử tiến độ và báo cáo.</summary>
/// <summary>Một nhiệm vụ con, đủ để người dừng nhiệm vụ cha biết ai đang chịu ảnh hưởng.</summary>
public sealed class NhiemVuConDto
{
    public long Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string StatusCode { get; set; } = string.Empty;
    public string TenTrangThai { get; set; } = string.Empty;
    public long? AssigneeId { get; set; }
    public string? TenNguoiThucHien { get; set; }

    /// <summary>
    /// Phần việc con này góp vào tiến độ việc cha: hoàn thành tính 100%, còn lại là tiến độ hiện
    /// tại của nó. Rỗng khi đã huỷ (không tính) hoặc chưa báo lần nào.
    /// </summary>
    public int? TienDoPhanTram { get; set; }

    /// <summary>
    /// Lần trình gần nhất của phần việc con (nội dung, lúc trình, trạng thái duyệt). Để người giao
    /// thấy ngay cấp dưới đã làm gì mà tổng hợp lên, không phải mở từng việc. Rỗng khi chưa trình.
    /// </summary>
    public string? NoiDungBaoCao { get; set; }
    public DateTime? BaoCaoLuc { get; set; }
    public string? TrangThaiBaoCao { get; set; }
}

public sealed class NhiemVuChiTietDto : NhiemVuTomTatDto
{
    public string? Description { get; set; }

    /// <summary>Lý do tạm dừng hoặc huỷ. Rỗng khi nhiệm vụ đang chạy bình thường.</summary>
    public string? LyDoDung { get; set; }

    public string? TenNguoiDung { get; set; }
    public DateTime? DungLuc { get; set; }

    /// <summary>Nhiệm vụ cha, nếu nhiệm vụ này được giao tiếp xuống từ một nhiệm vụ khác.</summary>
    public long? ParentTaskId { get; set; }
    public string? TieuDeNhiemVuCha { get; set; }

    /// <summary>
    /// Trạng thái nhiệm vụ cha. Người giao trực tiếp chỉ trả lại được phần việc cấp dưới khi việc
    /// cha còn mở — đã trình việc cha lên rồi thì phần việc bên dưới khoá theo.
    /// </summary>
    public string? TrangThaiNhiemVuCha { get; set; }

    /// <summary>
    /// Người DUYỆT kết quả của cả chuỗi: người tạo nhiệm vụ gốc (thường là Giám đốc). Cấp giữa
    /// chỉ tổng hợp và trình lên; xác nhận hoàn thành chỉ người này làm, một lần cho cả nhánh.
    /// </summary>
    public long NguoiDuyetId { get; set; }
    public string? TenNguoiDuyet { get; set; }

    /// <summary>Các nhiệm vụ con đã giao tiếp xuống.</summary>
    public IReadOnlyList<NhiemVuConDto> NhiemVuCon { get; set; } = Array.Empty<NhiemVuConDto>();

    /// <summary>
    /// Mọi phần việc bên dưới (mọi cấp, trừ nhánh đã huỷ), kèm lần trình đang chờ của từng phần.
    /// Chỉ điền cho nhiệm vụ GỐC đang chờ duyệt: người duyệt đọc báo cáo và chấm điểm từng người
    /// trước khi xác nhận cả nhánh. Rỗng ở mọi trường hợp khác.
    /// </summary>
    public IReadOnlyList<PhanViecTrongNhanhDto> PhanViecTrongNhanh { get; set; } =
        Array.Empty<PhanViecTrongNhanhDto>();

    /// <summary>Các trạng thái hợp lệ có thể chuyển tới từ trạng thái hiện tại.</summary>
    public IReadOnlyList<string> TrangThaiKeTiep { get; set; } = Array.Empty<string>();

    public IReadOnlyList<TienDoDto> LichSuTienDo { get; set; } = Array.Empty<TienDoDto>();
    public IReadOnlyList<BaoCaoDto> DanhSachBaoCao { get; set; } = Array.Empty<BaoCaoDto>();
    public IReadOnlyList<TepDinhKemDto> TepDinhKem { get; set; } = Array.Empty<TepDinhKemDto>();
}

/// <summary>Một phần việc trong nhánh dưới nhiệm vụ gốc — một dòng ở màn duyệt cả nhánh.</summary>
public sealed class PhanViecTrongNhanhDto
{
    public long TaskId { get; set; }
    public long? ParentTaskId { get; set; }

    /// <summary>Cách nhiệm vụ gốc mấy cấp: con trực tiếp là 1, cháu là 2.</summary>
    public int Cap { get; set; }

    public string Title { get; set; } = string.Empty;
    public string StatusCode { get; set; } = string.Empty;
    public string TenTrangThai { get; set; } = string.Empty;
    public long? AssigneeId { get; set; }
    public string? TenNguoiThucHien { get; set; }

    /// <summary>Còn việc con bên dưới — phần việc này là bản tổng hợp của cấp dưới.</summary>
    public bool LaTongHop { get; set; }

    /// <summary>Lần trình đang chờ. Rỗng nếu phần việc chưa trình hoặc đã hoàn thành.</summary>
    public long? BaoCaoId { get; set; }
    public string? NoiDungBaoCao { get; set; }
    public DateTime? TrinhLuc { get; set; }
}

/// <summary>Một lần cập nhật tiến độ.</summary>
public sealed class TienDoDto
{
    public long Id { get; set; }
    public long UserId { get; set; }
    public string? TenNguoiCapNhat { get; set; }
    public int ProgressPercent { get; set; }
    public string? Content { get; set; }
    public DateTime? CreatedAt { get; set; }
}

/// <summary>Một bản báo cáo kết quả.</summary>
public sealed class BaoCaoDto
{
    public long Id { get; set; }
    public long ReporterId { get; set; }
    public string? TenNguoiBaoCao { get; set; }
    public string Content { get; set; } = string.Empty;

    /// <summary>CHO_XAC_NHAN / DA_XAC_NHAN / TU_CHOI. Cột REPORT_STATUS.</summary>
    public string ReportStatus { get; set; } = string.Empty;
    public string TenTrangThaiBaoCao { get; set; } = string.Empty;

    public long? ReviewerId { get; set; }
    public string? TenNguoiDuyet { get; set; }
    public string? ReviewNote { get; set; }

    /// <summary>Chất lượng kết quả, thang 1..5. Rỗng khi chưa duyệt.</summary>
    public int? QualityScore { get; set; }

    /// <summary>Mức đáp ứng đủ yêu cầu, thang 1..5. Rỗng khi chưa duyệt.</summary>
    public int? CompletionScore { get; set; }
    public DateTime? CreatedAt { get; set; }
    public DateTime? ReviewedAt { get; set; }
}

/// <summary>Tệp đính kèm (chỉ metadata, không chứa nội dung tệp).</summary>
public sealed class TepDinhKemDto
{
    public long Id { get; set; }
    public long? ReportId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string? FileType { get; set; }
    public long? FileSize { get; set; }
    public long UploadedBy { get; set; }
    public string? TenNguoiTaiLen { get; set; }
    public DateTime? UploadedAt { get; set; }
}

/// <summary>Tạo nhiệm vụ mới. Trạng thái khởi tạo luôn là MOI_TAO do server đặt.</summary>
public sealed class TaoNhiemVuRequest
{
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }

    /// <summary>LOW / MEDIUM / HIGH. Bỏ trống thì mặc định MEDIUM.</summary>
    public string? Priority { get; set; }

    public DateTime? StartDate { get; set; }
    public DateTime? DueDate { get; set; }

    /// <summary>
    /// Giao luôn cho người này khi tạo. Bỏ trống thì nhiệm vụ ở MOI_TAO, giao sau.
    /// Có giá trị thì nhiệm vụ được tạo thẳng ở trạng thái DA_GIAO.
    /// </summary>
    public long? AssigneeId { get; set; }
}

/// <summary>Sửa nhiệm vụ. Chỉ cho phép khi trạng thái là MOI_TAO hoặc DA_GIAO.</summary>
public sealed class SuaNhiemVuRequest
{
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Priority { get; set; }
    public DateTime? StartDate { get; set; }
    public DateTime? DueDate { get; set; }
}

/// <summary>Giao nhiệm vụ cho một người thực hiện.</summary>
public sealed class GiaoNhiemVuRequest
{
    public long AssigneeId { get; set; }
}

/// <summary>Tạm dừng hoặc huỷ nhiệm vụ. Lý do là bắt buộc.</summary>
public sealed class DungNhiemVuRequest
{
    /// <summary>
    /// Vì sao dừng. Bắt buộc, vì người đang làm dở cần biết lý do — nếu không họ sẽ đi hỏi
    /// lại, và người giao phải giải thích cho từng người một.
    /// </summary>
    public string LyDo { get; set; } = string.Empty;

    /// <summary>Dừng theo cả các nhiệm vụ con đang chạy ở cấp dưới.</summary>
    public bool KemNhiemVuCon { get; set; } = true;
}

/// <summary>Giao tiếp một nhiệm vụ đang nhận xuống cấp dưới, tạo ra một nhiệm vụ con.</summary>
public sealed class GiaoTiepXuongRequest
{
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Priority { get; set; }
    public DateTime? StartDate { get; set; }
    public DateTime? DueDate { get; set; }
    public long AssigneeId { get; set; }
}
