using Microsoft.EntityFrameworkCore;
using TaskApp.Api.Common;
using TaskApp.Api.Data;
using TaskApp.Api.Dtos;
using TaskApp.Api.Entities;

namespace TaskApp.Api.Services;

/// <summary>
/// Tệp đính kèm của nhiệm vụ: tải lên, tải về, gỡ bỏ.
///
/// <para>
/// <b>Database chỉ lưu metadata</b> — tên gốc, đường dẫn, kích thước, kiểu. Nội dung nhị phân
/// nằm trên ổ đĩa máy chủ, dưới <c>App_Data/dinh-kem/</c>. Lưu tệp trong database thì mỗi lần
/// truy vấn danh sách nhiệm vụ lại kéo theo hàng megabyte không ai cần.
/// </para>
///
/// <para>
/// <b>Tên tệp trên đĩa do hệ thống sinh, KHÔNG dùng tên người dùng đặt.</b> Tên người dùng đưa
/// lên có thể chứa <c>..</c> hay dấu phân cách đường dẫn và ghi đè tệp ngoài thư mục đích. Tên
/// gốc vẫn được giữ trong cột FILE_NAME để lúc tải về trả đúng tên người dùng quen.
/// </para>
/// </summary>
public sealed class TepDinhKemService
{
    /// <summary>Trần kích thước một tệp. Lớn hơn thì từ chối ngay, không đọc vào bộ nhớ.</summary>
    public const long KichThuocToiDa = 10 * 1024 * 1024;

    /// <summary>
    /// Các đuôi tệp được phép tải lên.
    ///
    /// <para>
    /// Dùng danh sách CHO PHÉP chứ không phải danh sách cấm. Danh sách cấm luôn thiếu: chặn
    /// <c>.exe</c> thì còn <c>.scr</c>, <c>.com</c>, <c>.msi</c>, <c>.vbs</c>, <c>.ps1</c>…, và
    /// mỗi hệ điều hành lại thêm vài đuôi chạy được nữa. Liệt kê thứ cần dùng thì danh sách
    /// ngắn, đọc là hiểu, và thứ chưa nghĩ tới mặc định bị chặn thay vì mặc định lọt.
    /// </para>
    ///
    /// <para>
    /// Lúc tải về đã luôn kèm <c>Content-Disposition: attachment</c> nên trình duyệt tải xuống
    /// chứ không mở, một tệp HTML kèm mã độc không chạy được trong phiên của người xem. Danh
    /// sách này nhắm vào mối lo còn lại: dùng hệ thống làm nơi phát tán tệp thực thi cho đồng
    /// nghiệp tải về rồi mở bằng tay.
    /// </para>
    /// </summary>
    private static readonly HashSet<string> DuoiChoPhep = new(StringComparer.OrdinalIgnoreCase)
    {
        // Tài liệu
        ".pdf", ".doc", ".docx", ".odt", ".rtf", ".txt", ".md",
        // Bảng tính và trình chiếu
        ".xls", ".xlsx", ".ods", ".csv", ".ppt", ".pptx", ".odp",
        // Ảnh
        ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp",
        // Nén
        ".zip", ".rar", ".7z",
        // Nhật ký và dữ liệu, hay gặp khi đính kèm bằng chứng lỗi
        ".log", ".json", ".xml",
    };

    private const string ThuMucGoc = "App_Data/dinh-kem";

    private readonly TaskDbContext _db;
    private readonly IWebHostEnvironment _moiTruong;
    private readonly ILogger<TepDinhKemService> _log;

    public TepDinhKemService(TaskDbContext db, IWebHostEnvironment moiTruong,
                             ILogger<TepDinhKemService> log)
    {
        _db = db;
        _moiTruong = moiTruong;
        _log = log;
    }

    private string GocTuyetDoi => Path.Combine(_moiTruong.ContentRootPath, ThuMucGoc);

    /// <summary>
    /// Tải một tệp lên, gắn vào nhiệm vụ. Người gọi phải xem được nhiệm vụ đó, và nhiệm vụ phải
    /// còn mở để làm việc (<see cref="LyDoKhoaTep"/>).
    /// </summary>
    public async Task<KetQua<TepDinhKemDto>> TaiLenAsync(
        long taskId, IFormFile tep, long userId, CancellationToken ct = default)
    {
        if (tep.Length == 0)
            return KetQua<TepDinhKemDto>.DuLieuKhongHopLe("Tệp rỗng.");

        if (tep.Length > KichThuocToiDa)
        {
            return KetQua<TepDinhKemDto>.DuLieuKhongHopLe(
                $"Tệp vượt quá {KichThuocToiDa / 1024 / 1024} MB.");
        }

        var (tonTai, duocXem) = await PhamViToChuc.QuyenXemAsync(_db, taskId, userId, ct);
        if (!tonTai) return KetQua<TepDinhKemDto>.KhongTimThay($"Không tìm thấy nhiệm vụ #{taskId}.");
        if (!duocXem)
            return KetQua<TepDinhKemDto>.KhongCoQuyen("Bạn không có quyền với nhiệm vụ này.");

        // Kiểm khoá SAU quyền xem: người ngoài phạm vi chỉ nhận 403, không biết được trạng thái.
        // Và TRƯỚC khi ghi đĩa, để không để lại tệp mồ côi khi bị từ chối.
        var trangThai = await _db.Tasks.AsNoTracking()
            .Where(t => t.Id == taskId).Select(t => t.StatusCode).FirstOrDefaultAsync(ct);
        var khoa = LyDoKhoaTep(trangThai);
        if (khoa is not null)
            return KetQua<TepDinhKemDto>.ThatBai(khoa, MaLoiChung.ChuyenTrangThaiKhongHopLe);

        // Tên gốc chỉ giữ phần tên, bỏ mọi thành phần đường dẫn người dùng có thể nhét vào.
        var tenGoc = Path.GetFileName(tep.FileName);
        if (string.IsNullOrWhiteSpace(tenGoc))
            return KetQua<TepDinhKemDto>.DuLieuKhongHopLe("Tên tệp không hợp lệ.");
        if (tenGoc.Length > 255) tenGoc = tenGoc[^255..];

        var duoi = Path.GetExtension(tenGoc);
        if (!DuoiChoPhep.Contains(duoi))
        {
            return KetQua<TepDinhKemDto>.DuLieuKhongHopLe(
                string.IsNullOrEmpty(duoi)
                    ? "Tệp phải có phần mở rộng, ví dụ .pdf hoặc .docx."
                    : $"Không nhận tệp \"{duoi}\". Các loại được phép: "
                      + string.Join(", ", DuoiChoPhep.OrderBy(d => d, StringComparer.Ordinal)) + ".");
        }

        var tenTrenDia = $"{Guid.NewGuid():N}{duoi}";
        var thuMuc = Path.Combine(GocTuyetDoi, taskId.ToString());
        Directory.CreateDirectory(thuMuc);

        var duongDanDay = Path.Combine(thuMuc, tenTrenDia);
        await using (var ra = File.Create(duongDanDay))
        {
            await tep.CopyToAsync(ra, ct);
        }

        var ban = new TaskAttachment
        {
            TaskId = taskId,
            FileName = tenGoc,
            // Lưu đường dẫn TƯƠNG ĐỐI: chuyển máy hay đổi thư mục cài đặt thì không phải sửa dữ liệu.
            FilePath = $"{taskId}/{tenTrenDia}",
            FileType = string.IsNullOrWhiteSpace(tep.ContentType) ? null : tep.ContentType,
            FileSize = tep.Length,
            UploadedBy = userId,
            UploadedAt = DateTime.Now,
        };
        _db.TaskAttachments.Add(ban);
        await _db.SaveChangesAsync(ct);

        _log.LogInformation("Tải lên tệp #{Id} ({Ten}, {KichThuoc} byte) cho nhiệm vụ #{TaskId}",
            ban.Id, tenGoc, tep.Length, taskId);

        var tenNguoi = await _db.Users.AsNoTracking()
            .Where(u => u.Id == userId).Select(u => u.FullName).FirstOrDefaultAsync(ct);

        return KetQua<TepDinhKemDto>.Ok(new TepDinhKemDto
        {
            Id = ban.Id,
            ReportId = ban.ReportId,
            FileName = ban.FileName,
            FileType = ban.FileType,
            FileSize = ban.FileSize,
            UploadedBy = ban.UploadedBy,
            TenNguoiTaiLen = tenNguoi,
            UploadedAt = ban.UploadedAt,
        });
    }

    /// <summary>Mở tệp để tải về. Trả luồng đọc kèm tên gốc và kiểu nội dung.</summary>
    public async Task<KetQua<(Stream Luong, string Ten, string Kieu)>> TaiVeAsync(
        long tepId, long userId, CancellationToken ct = default)
    {
        var ban = await _db.TaskAttachments.AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == tepId, ct);
        if (ban is null)
            return KetQua<(Stream, string, string)>.KhongTimThay($"Không tìm thấy tệp #{tepId}.");

        var (_, duocXem) = await PhamViToChuc.QuyenXemAsync(_db, ban.TaskId, userId, ct);
        if (!duocXem)
            return KetQua<(Stream, string, string)>.KhongCoQuyen("Bạn không có quyền xem tệp này.");

        if (!ThuDuongDan(ban.FilePath, out var duongDanDay))
        {
            // Dữ liệu mẫu có sẵn 21 dòng trỏ tới /uploads/... — metadata có thật nhưng chưa bao
            // giờ có tệp trên đĩa. Báo đúng tình trạng thay vì ném lỗi 500.
            return KetQua<(Stream, string, string)>.ThatBai(
                "Tệp không còn trên máy chủ. Dữ liệu mẫu chỉ có phần mô tả, không kèm nội dung tệp.",
                MaLoiChung.KhongTimThay);
        }

        Stream luong = File.OpenRead(duongDanDay);
        return KetQua<(Stream, string, string)>.Ok(
            (luong, ban.FileName, ban.FileType ?? "application/octet-stream"));
    }

    /// <summary>
    /// Vì sao tệp của một nhiệm vụ ở trạng thái này không thêm hay gỡ được; <c>null</c> nếu được.
    ///
    /// <para>
    /// Tệp đính kèm là minh chứng của kết quả, nên đi theo luật chung
    /// <see cref="TrangThaiNhiemVu.MoDeLamViec"/>: chỉ đổi được khi nhiệm vụ còn mở để làm việc.
    /// Áp cho MỌI người, kể cả người tạo — cấp trên muốn gửi thêm tài liệu thì chọn
    /// "Yêu cầu bổ sung" trước, nhiệm vụ mở lại và tệp mở theo.
    /// </para>
    /// </summary>
    private static string? LyDoKhoaTep(string? trangThai)
    {
        if (TrangThaiNhiemVu.DangMoDeLamViec(trangThai)) return null;

        return trangThai switch
        {
            TrangThaiNhiemVu.ChoXacNhan =>
                "Nhiệm vụ đã trình cấp trên duyệt nên tệp đính kèm đang khoá: không thêm hay gỡ " +
                "được cho tới khi cấp trên duyệt xong. Nếu bị yêu cầu bổ sung thì sẽ mở lại.",
            TrangThaiNhiemVu.HoanThanh =>
                "Nhiệm vụ đã hoàn thành — tệp đính kèm là minh chứng đã được duyệt nên không " +
                "thay đổi được nữa.",
            TrangThaiNhiemVu.TamDung =>
                "Nhiệm vụ đang tạm dừng nên tệp đính kèm đang khoá. Mở lại nhiệm vụ rồi mới thêm " +
                "hay gỡ tệp.",
            _ =>
                $"Nhiệm vụ đang ở \"{TrangThaiNhiemVu.TenHienThi(trangThai)}\" nên không thêm hay " +
                "gỡ tệp được."
        };
    }

    /// <summary>
    /// Gỡ một tệp. Chỉ người tải lên hoặc người tạo nhiệm vụ, và chỉ khi nhiệm vụ còn mở để làm
    /// việc (<see cref="LyDoKhoaTep"/>).
    /// </summary>
    public async Task<KetQua> XoaAsync(long tepId, long userId, CancellationToken ct = default)
    {
        var ban = await _db.TaskAttachments.FirstOrDefaultAsync(a => a.Id == tepId, ct);
        if (ban is null) return KetQua.KhongTimThay($"Không tìm thấy tệp #{tepId}.");

        var nhiemVu = await _db.Tasks.AsNoTracking()
            .Where(t => t.Id == ban.TaskId)
            .Select(t => new { t.CreatorId, t.StatusCode })
            .FirstOrDefaultAsync(ct);

        if (ban.UploadedBy != userId && nhiemVu?.CreatorId != userId)
        {
            return KetQua.KhongCoQuyen(
                "Chỉ người tải tệp lên hoặc người tạo nhiệm vụ mới được gỡ tệp này.");
        }

        var khoa = LyDoKhoaTep(nhiemVu?.StatusCode);
        if (khoa is not null) return KetQua.ThatBai(khoa, MaLoiChung.ChuyenTrangThaiKhongHopLe);

        // Xoá bản ghi trước, tệp sau. Ngược lại mà lưu hỏng thì còn bản ghi trỏ vào hư không.
        _db.TaskAttachments.Remove(ban);
        await _db.SaveChangesAsync(ct);

        if (ThuDuongDan(ban.FilePath, out var duongDanDay))
        {
            try
            {
                File.Delete(duongDanDay);
            }
            catch (IOException ex)
            {
                // Mất một tệp mồ côi trên đĩa thì không đáng để hỏng cả thao tác của người dùng.
                _log.LogWarning(ex, "Không xoá được tệp trên đĩa: {DuongDan}", duongDanDay);
            }
        }

        _log.LogInformation("Gỡ tệp #{Id} khỏi nhiệm vụ #{TaskId} bởi {UserId}",
            tepId, ban.TaskId, userId);
        return KetQua.Ok();
    }

    /// <summary>
    /// Đổi đường dẫn tương đối trong database thành đường dẫn tuyệt đối, và kiểm tệp có thật.
    ///
    /// <para>
    /// Luôn kiểm đường dẫn sau khi chuẩn hoá vẫn nằm TRONG thư mục gốc. Dữ liệu trong database
    /// về nguyên tắc do hệ thống ghi, nhưng một bản ghi hỏng hay bị sửa tay mà chứa <c>..</c>
    /// thì sẽ đọc được tệp bất kỳ trên máy chủ. Rẻ hơn nhiều so với hậu quả.
    /// </para>
    /// </summary>
    private bool ThuDuongDan(string duongDanTuongDoi, out string duongDanDay)
    {
        duongDanDay = string.Empty;
        if (string.IsNullOrWhiteSpace(duongDanTuongDoi)) return false;

        var goc = Path.GetFullPath(GocTuyetDoi);
        var thu = Path.GetFullPath(Path.Combine(goc, duongDanTuongDoi.TrimStart('/', '\\')));

        if (!thu.StartsWith(goc + Path.DirectorySeparatorChar, StringComparison.Ordinal))
        {
            _log.LogWarning("Đường dẫn tệp thoát khỏi thư mục gốc, từ chối: {DuongDan}",
                duongDanTuongDoi);
            return false;
        }

        if (!File.Exists(thu)) return false;

        duongDanDay = thu;
        return true;
    }
}
