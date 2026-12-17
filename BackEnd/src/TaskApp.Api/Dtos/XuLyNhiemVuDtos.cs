namespace TaskApp.Api.Dtos;

/// <summary>Ghi một lần cập nhật tiến độ.</summary>
public sealed class CapNhatTienDoRequest
{
    /// <summary>Phần trăm hoàn thành, 0..100. Trùng ràng buộc CK_TASK_PROGRESS_PERCENT.</summary>
    public int ProgressPercent { get; set; }

    /// <summary>Mô tả công việc đã làm. Tối đa 2000 ký tự.</summary>
    public string? Content { get; set; }
}

/// <summary>Gửi báo cáo kết quả để người giao xác nhận.</summary>
public sealed class GuiBaoCaoRequest
{
    /// <summary>Nội dung báo cáo. Bắt buộc.</summary>
    public string Content { get; set; } = string.Empty;
}

/// <summary>
/// Xử lý một lần trình: người duyệt gốc xác nhận cả nhánh, hoặc người giao trực tiếp trả lại.
/// </summary>
public sealed class DuyetBaoCaoRequest
{
    /// <summary>
    /// <c>true</c> = xác nhận hoàn thành: nhiệm vụ gốc VÀ mọi phần việc đang chờ bên dưới chuyển
    /// sang HOAN_THANH. Chỉ người tạo nhiệm vụ gốc, chỉ trên nhiệm vụ gốc.
    /// <c>false</c> = trả lại, nhiệm vụ chuyển sang YEU_CAU_BO_SUNG. Người giao trực tiếp ở mọi
    /// cấp đều làm được.
    /// </summary>
    public bool XacNhan { get; set; }

    /// <summary>
    /// Ý kiến của người duyệt. <b>Bắt buộc khi từ chối</b> — người thực hiện cần biết
    /// phải sửa gì, từ chối mà không nói lý do thì họ không có căn cứ làm lại.
    /// </summary>
    public string? ReviewNote { get; set; }

    /// <summary>
    /// Chất lượng kết quả, thang 1..5. Không bắt buộc, nhưng đây là dữ liệu phần AI dùng để
    /// chấm hiệu suất lịch sử — bỏ trống thì nhiệm vụ này không góp vào điểm đó.
    /// </summary>
    public int? QualityScore { get; set; }

    /// <summary>Mức đáp ứng đủ yêu cầu, thang 1..5. Không bắt buộc.</summary>
    public int? CompletionScore { get; set; }

    /// <summary>
    /// Điểm của từng phần việc cấp dưới trong nhánh, khi xác nhận nhiệm vụ gốc. Hai trường điểm ở
    /// trên là của người nhận nhiệm vụ gốc; mỗi phần tử ở đây là của một người bên dưới. Phần việc
    /// không có trong danh sách thì vẫn hoàn thành, chỉ là không có điểm.
    /// </summary>
    public List<DiemPhanViecRequest>? DiemPhanViec { get; set; }
}

/// <summary>Điểm cho một phần việc cấp dưới, chấm lúc duyệt cả nhánh.</summary>
public sealed class DiemPhanViecRequest
{
    public long TaskId { get; set; }

    /// <summary>Chất lượng kết quả, thang 1..5.</summary>
    public int? QualityScore { get; set; }

    /// <summary>Mức đáp ứng đủ yêu cầu, thang 1..5.</summary>
    public int? CompletionScore { get; set; }
}
