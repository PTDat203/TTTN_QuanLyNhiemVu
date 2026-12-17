using Microsoft.EntityFrameworkCore;
using TaskApp.Api.Common;
using TaskApp.Api.Data;
using TaskApp.Api.Dtos;
using TaskApp.Api.Entities;

namespace TaskApp.Api.Services;

/// <summary>
/// Nửa sau của vòng nghiệp vụ: báo cáo tiến độ, trình lên, tổng hợp, duyệt.
///
/// <para>Vòng đời đầy đủ (mục 7 của DATABASE_SOURCE_OF_TRUTH):</para>
/// <code>
/// DANG_THUC_HIEN --trình lên--> CHO_XAC_NHAN --người giao gốc xác nhận--> HOAN_THANH
///                                      |
///                                  trả lại
///                                      v
///                              YEU_CAU_BO_SUNG --báo cáo tiến độ--> DANG_THUC_HIEN
/// </code>
///
/// <para>
/// <b>Ai duyệt</b> (từ 16/12/2026). Chuỗi Giám đốc → trưởng phòng → (trưởng nhóm →) nhân viên:
/// </para>
/// <list type="number">
///   <item>Người làm thật báo tiến độ, đạt 100% thì trình lên người giao trực tiếp.</item>
///   <item>Cấp giữa KHÔNG duyệt: họ xem lại, thiếu thì trả lại; mọi phần việc đã trình thì xác
///         nhận tổng hợp — tức trình chính nhiệm vụ của mình lên cấp trên.</item>
///   <item>Người tạo nhiệm vụ gốc (Giám đốc) duyệt MỘT LẦN cho cả nhánh: xác nhận thì mọi phần
///         việc đang chờ bên dưới cùng hoàn thành, mỗi người một điểm riêng; trả lại thì nhiệm vụ
///         gốc mở lại, trưởng phòng trả tiếp phần nào cần sửa xuống dưới.</item>
/// </list>
/// <para>
/// Trước đó người giao trực tiếp xác nhận luôn, nên trưởng phòng duyệt và chấm điểm việc của
/// nhân viên, còn Giám đốc chỉ thấy bản tổng hợp sau cùng.
/// </para>
/// <para>
/// <b>Hai cổng.</b> Trình lên (<see cref="LyDoChuaTrinhDuocAsync"/>): việc tự làm phải có tiến độ
/// mới nhất 100%, việc tổng hợp phải có mọi việc con đã trình. Xác nhận
/// (<see cref="NhanhChoDuyetAsync"/>): xét lại cả nhánh, vì dữ liệu đang chạy đã có việc được
/// trình khi tiến độ mới 50% (15/12/2026) — chỉ chặn lúc trình thì việc đó vẫn được xác nhận lọt.
/// </para>
/// <para>
/// Trong lúc CHO_XAC_NHAN nhiệm vụ bị khoá: không báo cáo tiến độ (kiểm ở đây), không thêm hay
/// gỡ tệp (TepDinhKemService), không giao thêm việc con (NhiemVuService.GiaoTiepXuongAsync), và
/// phần việc cấp dưới bên trong không bị trả lại được (<see cref="DuyetBaoCaoAsync"/>).
/// </para>
/// <para>
/// <b>Việc đã giao xuống cấp dưới</b> (<see cref="TienDoTongHop"/>): người nhận không tự báo tiến
/// độ nữa — tiến độ tổng hợp từ việc con. Mỗi phần việc chỉ có MỘT con số tiến độ, do người làm
/// thật báo.
/// </para>
/// </summary>
public sealed class XuLyNhiemVuService
{
    private readonly TaskDbContext _db;
    private readonly ILogger<XuLyNhiemVuService> _log;

    public XuLyNhiemVuService(TaskDbContext db, ILogger<XuLyNhiemVuService> log)
    {
        _db = db;
        _log = log;
    }

    // =====================================================================
    // TIẾN ĐỘ
    // =====================================================================

    /// <summary>
    /// Ghi một lần cập nhật tiến độ. Chỉ người được giao.
    ///
    /// <para>
    /// <b>Luôn INSERT dòng mới, không bao giờ sửa dòng cũ.</b> Lịch sử tiến độ là dữ liệu
    /// để chấm điểm và để đối chiếu khi nghiệm thu — ghi đè là mất dấu vết.
    /// </para>
    /// <para>
    /// Nếu nhiệm vụ đang ở YEU_CAU_BO_SUNG thì việc cập nhật tiến độ đồng nghĩa người thực
    /// hiện đã bắt tay làm lại, nên tự chuyển về DANG_THUC_HIEN. Bước chuyển này vẫn đi qua
    /// bảng vòng đời chứ không gán thẳng.
    /// </para>
    /// </summary>
    public async Task<KetQua<TienDoDto>> CapNhatTienDoAsync(
        long taskId, CapNhatTienDoRequest yeuCau, long userId, CancellationToken ct = default)
    {
        if (yeuCau.ProgressPercent is < 0 or > 100)
        {
            return KetQua<TienDoDto>.DuLieuKhongHopLe(
                $"Phần trăm tiến độ phải nằm trong khoảng 0 đến 100. Giá trị nhận được: {yeuCau.ProgressPercent}.");
        }

        if (yeuCau.Content is { Length: > 2000 })
        {
            return KetQua<TienDoDto>.DuLieuKhongHopLe("Nội dung cập nhật không được quá 2000 ký tự.");
        }

        var nv = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (nv is null) return KetQua<TienDoDto>.KhongTimThay($"Không tìm thấy nhiệm vụ #{taskId}.");

        if (nv.AssigneeId != userId)
        {
            return KetQua<TienDoDto>.KhongCoQuyen(
                "Chỉ người được giao mới cập nhật được tiến độ của nhiệm vụ này.");
        }

        if (nv.StatusCode != TrangThaiNhiemVu.DangThucHien &&
            nv.StatusCode != TrangThaiNhiemVu.YeuCauBoSung)
        {
            return KetQua<TienDoDto>.ThatBai(
                $"Chỉ cập nhật được tiến độ khi nhiệm vụ đang ở \"Đang thực hiện\" hoặc " +
                $"\"Yêu cầu bổ sung\". Nhiệm vụ này đang ở \"{TrangThaiNhiemVu.TenHienThi(nv.StatusCode)}\".",
                MaLoiChung.ChuyenTrangThaiKhongHopLe);
        }

        // Việc đã giao xuống cấp dưới: tiến độ tổng hợp từ việc con, người nhận không tự báo nữa.
        // Cho báo thì một phần việc có hai con số song song và cấp trên không biết tin cái nào.
        if (await TienDoTongHop.LaTongHopAsync(_db, taskId, ct))
        {
            return KetQua<TienDoDto>.ThatBai(
                "Nhiệm vụ này đã giao xuống cấp dưới nên tiến độ được tổng hợp tự động từ các " +
                "nhiệm vụ con. Cấp dưới báo cáo tiến độ trên nhiệm vụ của họ rồi trình lên bạn; " +
                "trình đủ thì bạn xác nhận tổng hợp và trình nhiệm vụ này lên cấp trên.",
                MaLoiChung.ChuyenTrangThaiKhongHopLe);
        }

        var banGhi = new TaskProgress
        {
            TaskId = taskId,
            UserId = userId,
            ProgressPercent = yeuCau.ProgressPercent,
            Content = yeuCau.Content?.Trim()
        };
        _db.TaskProgresses.Add(banGhi);

        // Đang bị trả lại mà cập nhật tiến độ nghĩa là đã bắt tay làm lại.
        if (nv.StatusCode == TrangThaiNhiemVu.YeuCauBoSung &&
            TrangThaiNhiemVu.ChuyenDuoc(nv.StatusCode, TrangThaiNhiemVu.DangThucHien))
        {
            nv.StatusCode = TrangThaiNhiemVu.DangThucHien;
            _log.LogInformation("Nhiệm vụ #{Id} trở lại Đang thực hiện sau khi bị yêu cầu bổ sung", taskId);
        }

        // Một lần SaveChanges duy nhất: EF Core gói mọi thay đổi đang theo dõi vào cùng
        // một giao dịch, nên bản ghi tiến độ và trạng thái nhiệm vụ không thể lệch nhau.
        await _db.SaveChangesAsync(ct);

        var tenNguoi = await _db.Users.AsNoTracking()
            .Where(u => u.Id == userId).Select(u => u.FullName).FirstOrDefaultAsync(ct);

        return KetQua<TienDoDto>.Ok(new TienDoDto
        {
            Id = banGhi.Id,
            UserId = userId,
            TenNguoiCapNhat = tenNguoi,
            ProgressPercent = banGhi.ProgressPercent,
            Content = banGhi.Content,
            CreatedAt = banGhi.CreatedAt
        });
    }

    /// <summary>Lịch sử tiến độ của một nhiệm vụ, mới nhất lên đầu.</summary>
    public async Task<KetQua<IReadOnlyList<TienDoDto>>> LichSuTienDoAsync(
        long taskId, long userId, CancellationToken ct = default)
    {
        var (tonTai, duocXem) = await PhamViToChuc.QuyenXemAsync(_db, taskId, userId, ct);
        if (!tonTai)
            return KetQua<IReadOnlyList<TienDoDto>>.KhongTimThay($"Không tìm thấy nhiệm vụ #{taskId}.");

        if (!duocXem)
            return KetQua<IReadOnlyList<TienDoDto>>.KhongCoQuyen("Bạn không có quyền xem nhiệm vụ này.");

        var ds = await _db.TaskProgresses.AsNoTracking()
            .Where(p => p.TaskId == taskId)
            .OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id)
            .Select(p => new TienDoDto
            {
                Id = p.Id,
                UserId = p.UserId,
                TenNguoiCapNhat = p.User!.FullName,
                ProgressPercent = p.ProgressPercent,
                Content = p.Content,
                CreatedAt = p.CreatedAt
            })
            .ToListAsync(ct);

        return KetQua<IReadOnlyList<TienDoDto>>.Ok(ds);
    }

    // =====================================================================
    // BÁO CÁO
    // =====================================================================

    /// <summary>
    /// Người thực hiện trình lên người giao trực tiếp: DANG_THUC_HIEN -> CHO_XAC_NHAN.
    ///
    /// <para>
    /// Việc tự làm: khi tiến độ mới nhất đã 100%. Việc tổng hợp: khi mọi việc con đã trình lên —
    /// đây chính là bước "xác nhận tổng hợp" của cấp giữa (<see cref="LyDoChuaTrinhDuocAsync"/>).
    /// Giao diện chỉ cho bấm lúc đó, nhưng luật thật nằm ở đây.
    /// </para>
    ///
    /// <para>
    /// Một nhiệm vụ có thể có nhiều báo cáo — mỗi lần bị từ chối rồi gửi lại là thêm một
    /// bản ghi mới, giữ nguyên các bản cũ để còn đối chiếu.
    /// </para>
    /// </summary>
    public async Task<KetQua<BaoCaoDto>> GuiBaoCaoAsync(
        long taskId, GuiBaoCaoRequest yeuCau, long userId, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(yeuCau.Content))
        {
            return KetQua<BaoCaoDto>.DuLieuKhongHopLe("Nội dung báo cáo không được để trống.");
        }

        var nv = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == taskId, ct);
        if (nv is null) return KetQua<BaoCaoDto>.KhongTimThay($"Không tìm thấy nhiệm vụ #{taskId}.");

        if (nv.AssigneeId != userId)
        {
            return KetQua<BaoCaoDto>.KhongCoQuyen(
                "Chỉ người được giao mới gửi được báo cáo cho nhiệm vụ này.");
        }

        // Việc tổng hợp không có tiến độ riêng để báo "đã bắt tay làm lại", nên bị trả lại thì
        // trình lại thẳng — vẫn đi đủ hai bước hợp lệ: YEU_CAU_BO_SUNG -> DANG_THUC_HIEN -> CHO_XAC_NHAN.
        var tu = nv.StatusCode;
        if (tu == TrangThaiNhiemVu.YeuCauBoSung
            && TrangThaiNhiemVu.ChuyenDuoc(tu, TrangThaiNhiemVu.DangThucHien)
            && await TienDoTongHop.LaTongHopAsync(_db, taskId, ct))
        {
            tu = TrangThaiNhiemVu.DangThucHien;
        }

        if (!TrangThaiNhiemVu.ChuyenDuoc(tu, TrangThaiNhiemVu.ChoXacNhan))
        {
            var goiY = nv.StatusCode == TrangThaiNhiemVu.YeuCauBoSung
                ? " Hãy cập nhật tiến độ trước để tiếp tục thực hiện, rồi mới gửi báo cáo mới."
                : string.Empty;

            return KetQua<BaoCaoDto>.ThatBai(
                $"Không gửi được báo cáo khi nhiệm vụ đang ở " +
                $"\"{TrangThaiNhiemVu.TenHienThi(nv.StatusCode)}\".{goiY}",
                MaLoiChung.ChuyenTrangThaiKhongHopLe);
        }

        var chuaTrinhDuoc = await LyDoChuaTrinhDuocAsync(taskId, ct);
        if (chuaTrinhDuoc is not null)
        {
            return KetQua<BaoCaoDto>.ThatBai(
                $"Chưa trình lên được: {chuaTrinhDuoc}. Việc tự làm trình khi tiến độ đã đạt 100%; " +
                "việc đã giao xuống cấp dưới trình khi mọi nhiệm vụ con đã trình lên bạn.",
                MaLoiChung.ChuyenTrangThaiKhongHopLe);
        }

        var baoCao = new TaskReport
        {
            TaskId = taskId,
            ReporterId = userId,
            Content = yeuCau.Content.Trim(),
            Status = TrangThaiBaoCao.ChoXacNhan
        };
        _db.TaskReports.Add(baoCao);

        nv.StatusCode = TrangThaiNhiemVu.ChoXacNhan;

        await _db.SaveChangesAsync(ct);

        _log.LogInformation("Nhiệm vụ #{Id} gửi báo cáo #{BaoCaoId}, chờ xác nhận", taskId, baoCao.Id);

        var tenNguoi = await _db.Users.AsNoTracking()
            .Where(u => u.Id == userId).Select(u => u.FullName).FirstOrDefaultAsync(ct);

        return KetQua<BaoCaoDto>.Ok(ChuyenDoi(baoCao, tenNguoi, null));
    }

    /// <summary>
    /// Xử lý một lần trình. Hai thao tác, của hai người khác nhau:
    ///
    /// <list type="bullet">
    ///   <item><b>Xác nhận hoàn thành</b> — chỉ người tạo nhiệm vụ GỐC, chỉ trên nhiệm vụ gốc.
    ///         Nhiệm vụ gốc và MỌI phần việc đang chờ bên dưới cùng chuyển sang HOAN_THANH; mỗi
    ///         phần việc nhận điểm riêng (<see cref="DuyetBaoCaoRequest.DiemPhanViec"/>). Chỉ khi
    ///         cả nhánh đã trình đủ (<see cref="NhanhChoDuyetAsync"/>).</item>
    ///   <item><b>Trả lại</b> (yêu cầu bổ sung) — người giao TRỰC TIẾP, ở mọi cấp. Bắt buộc có ý
    ///         kiến. Ở cấp giữa chỉ khi việc cha của họ còn mở: đã trình việc cha lên thì phần việc
    ///         bên dưới khoá theo, phải chờ cấp trên trả việc cha về trước.</item>
    /// </list>
    /// <para>
    /// Trước 16/12/2026 người giao trực tiếp xác nhận được luôn, nên trưởng phòng duyệt và chấm
    /// điểm phần việc của nhân viên, còn Giám đốc chỉ duyệt bản tổng hợp sau cùng.
    /// </para>
    /// </summary>
    public async Task<KetQua<BaoCaoDto>> DuyetBaoCaoAsync(
        long baoCaoId, DuyetBaoCaoRequest yeuCau, long userId, CancellationToken ct = default)
    {
        var baoCao = await _db.TaskReports
            .Include(r => r.Task)
            .FirstOrDefaultAsync(r => r.Id == baoCaoId, ct);

        if (baoCao?.Task is null)
            return KetQua<BaoCaoDto>.KhongTimThay($"Không tìm thấy báo cáo #{baoCaoId}.");

        var nv = baoCao.Task;

        if (nv.CreatorId != userId)
        {
            return KetQua<BaoCaoDto>.KhongCoQuyen(
                "Chỉ người giao nhiệm vụ mới được xử lý lần trình này.");
        }

        // Chỉ xử lý lần trình còn đang chờ. Xử lý lại lần đã xong sẽ làm trạng thái nhiệm vụ
        // nhảy lung tung so với lịch sử trình duyệt.
        if (baoCao.Status != TrangThaiBaoCao.ChoXacNhan)
        {
            return KetQua<BaoCaoDto>.ThatBai(
                $"Lần trình này đã được xử lý rồi (trạng thái: " +
                $"\"{TrangThaiBaoCao.TenHienThi(baoCao.Status)}\"), không xử lý lại được.",
                MaLoiChung.ChuyenTrangThaiKhongHopLe);
        }

        if (!yeuCau.XacNhan && string.IsNullOrWhiteSpace(yeuCau.ReviewNote))
        {
            return KetQua<BaoCaoDto>.DuLieuKhongHopLe(
                "Phải nêu lý do khi trả lại, để người thực hiện biết cần bổ sung gì.");
        }

        // Trùng ràng buộc CK_TASK_REPORTS_QUALITY / COMPLETION. Kiểm ở đây để trả thông
        // báo tiếng Việt thay vì ORA-02290.
        if (DiemSai(yeuCau.QualityScore, yeuCau.CompletionScore)
            || (yeuCau.DiemPhanViec?.Any(d => DiemSai(d.QualityScore, d.CompletionScore)) ?? false))
        {
            return KetQua<BaoCaoDto>.DuLieuKhongHopLe(
                "Điểm chất lượng và mức hoàn thành chấm theo thang 1 đến 5.");
        }

        var trangThaiMoi = yeuCau.XacNhan
            ? TrangThaiNhiemVu.HoanThanh
            : TrangThaiNhiemVu.YeuCauBoSung;

        if (!TrangThaiNhiemVu.ChuyenDuoc(nv.StatusCode, trangThaiMoi))
        {
            return KetQua<BaoCaoDto>.ThatBai(
                $"Không chuyển được nhiệm vụ từ \"{TrangThaiNhiemVu.TenHienThi(nv.StatusCode)}\" " +
                $"sang \"{TrangThaiNhiemVu.TenHienThi(trangThaiMoi)}\".",
                MaLoiChung.ChuyenTrangThaiKhongHopLe);
        }

        var nhanh = new List<TaskItem>();
        if (yeuCau.XacNhan)
        {
            // Cấp giữa không xác nhận phần việc của cấp dưới — họ tổng hợp rồi trình lên.
            if (nv.ParentTaskId is { } chaId)
            {
                var goc = await PhamViToChuc.TimGocAsync(_db, nv.Id, ct);
                var tenNguoiDuyet = goc is { } g ? await TenAsync(g.NguoiDuyetId, ct) : null;
                return KetQua<BaoCaoDto>.ThatBai(
                    "Bạn không xác nhận hoàn thành phần việc của cấp dưới — phần việc này được " +
                    "duyệt cùng cả nhánh. Khi mọi phần việc đã trình lên, bạn xác nhận tổng hợp và " +
                    $"trình nhiệm vụ #{chaId} lên; {tenNguoiDuyet ?? "người giao gốc"} duyệt và chấm " +
                    "điểm từng người. Nếu phần việc chưa đạt, chọn \"Trả lại\".",
                    MaLoiChung.ChuyenTrangThaiKhongHopLe);
            }

            // Cổng thứ hai: xét lại cả nhánh. Việc trình từ trước khi có cổng thứ nhất (tiến độ
            // chưa 100%, việc con còn dở) phải bị chặn ở đây, không thì vẫn thành HOAN_THANH.
            var (dsNhanh, chuaDuyetDuoc) = await NhanhChoDuyetAsync(nv.Id, ct);
            if (chuaDuyetDuoc is not null)
            {
                return KetQua<BaoCaoDto>.ThatBai(
                    $"Chưa xác nhận hoàn thành được: {chuaDuyetDuoc}. " +
                    "Hãy chọn \"Yêu cầu bổ sung\" để trả việc về.",
                    MaLoiChung.ChuyenTrangThaiKhongHopLe);
            }
            nhanh = dsNhanh;

            // Điểm chỉ được chấm cho phần việc đang chờ trong đúng nhánh này. Lặng lẽ bỏ qua thì
            // giao diện gửi nhầm id cũng không ai biết, và người làm mất điểm mà không ai hay.
            var trongNhanh = nhanh.Select(t => t.Id).ToHashSet();
            var lac = (yeuCau.DiemPhanViec ?? new())
                .Select(d => d.TaskId).Where(id => !trongNhanh.Contains(id)).Distinct().ToList();
            if (lac.Count > 0)
            {
                return KetQua<BaoCaoDto>.DuLieuKhongHopLe(
                    "Có điểm chấm cho nhiệm vụ không nằm trong nhánh đang chờ duyệt: " +
                    string.Join(", ", lac.Select(id => $"#{id}")) + ".");
            }
        }
        else if (nv.ParentTaskId is { } chaId)
        {
            // Trả lại phần việc cấp dưới là đổi một phần của bản tổng hợp. Đã trình việc cha lên
            // thì bản tổng hợp đang khoá (TrangThaiNhiemVu.MoDeLamViec), không đổi sau lưng cấp trên.
            var trangThaiCha = await _db.Tasks.AsNoTracking()
                .Where(t => t.Id == chaId).Select(t => t.StatusCode).FirstOrDefaultAsync(ct);
            if (trangThaiCha is not null && !TrangThaiNhiemVu.DangMoDeLamViec(trangThaiCha))
            {
                return KetQua<BaoCaoDto>.ThatBai(
                    trangThaiCha == TrangThaiNhiemVu.ChoXacNhan
                        ? $"Bạn đã trình nhiệm vụ #{chaId} lên cấp trên nên các phần việc bên trong " +
                          $"đang khoá theo. Chờ cấp trên yêu cầu bổ sung nhiệm vụ #{chaId} rồi mới " +
                          "trả lại phần việc này."
                        : $"Nhiệm vụ #{chaId} đang ở \"{TrangThaiNhiemVu.TenHienThi(trangThaiCha)}\" " +
                          "nên không trả lại phần việc bên dưới được.",
                    MaLoiChung.ChuyenTrangThaiKhongHopLe);
            }
        }

        var luc = DateTime.Now;
        baoCao.Status = yeuCau.XacNhan ? TrangThaiBaoCao.DaXacNhan : TrangThaiBaoCao.TuChoi;
        baoCao.ReviewerId = userId;
        baoCao.ReviewNote = yeuCau.ReviewNote?.Trim();
        baoCao.ReviewedAt = luc;
        baoCao.QualityScore = yeuCau.QualityScore;
        baoCao.CompletionScore = yeuCau.CompletionScore;

        nv.StatusCode = trangThaiMoi;

        // Xác nhận lan xuống cả nhánh: mọi phần việc đang chờ hoàn thành cùng lúc, lần trình đang
        // chờ của từng phần được ghi người duyệt và điểm riêng. Đây là chỗ DUY NHẤT phần việc cấp
        // dưới thành HOAN_THANH, nên điểm AI dùng luôn do người duyệt gốc chấm.
        if (nhanh.Count > 0)
        {
            var ids = nhanh.Select(t => t.Id).ToList();
            var dangCho = await _db.TaskReports
                .Where(r => ids.Contains(r.TaskId) && r.Status == TrangThaiBaoCao.ChoXacNhan)
                .ToListAsync(ct);
            var diem = (yeuCau.DiemPhanViec ?? new())
                .GroupBy(d => d.TaskId).ToDictionary(g => g.Key, g => g.Last());

            foreach (var t in nhanh)
            {
                t.StatusCode = TrangThaiNhiemVu.HoanThanh;
                diem.TryGetValue(t.Id, out var d);
                foreach (var r in dangCho.Where(r => r.TaskId == t.Id))
                {
                    r.Status = TrangThaiBaoCao.DaXacNhan;
                    r.ReviewerId = userId;
                    r.ReviewedAt = luc;
                    r.QualityScore = d?.QualityScore;
                    r.CompletionScore = d?.CompletionScore;
                }
            }
        }

        // Báo cáo, nhiệm vụ và cả nhánh bên dưới nằm trong CÙNG một SaveChanges, nên EF Core gói
        // chúng vào một giao dịch. Không có cảnh nhiệm vụ gốc hoàn thành mà việc con còn treo.
        await _db.SaveChangesAsync(ct);

        _log.LogInformation(
            "Báo cáo #{BaoCaoId} được {KetQua}, nhiệm vụ #{TaskId} -> {TrangThai}, kèm {SoPhanViec} phần việc bên dưới",
            baoCaoId, yeuCau.XacNhan ? "xác nhận" : "trả lại", nv.Id, trangThaiMoi, nhanh.Count);

        var ten = await TenAsync(baoCao.ReporterId, ct);
        var tenDuyet = await TenAsync(userId, ct);

        return KetQua<BaoCaoDto>.Ok(ChuyenDoi(baoCao, ten, tenDuyet));
    }

    private static bool DiemSai(int? chatLuong, int? hoanThanh)
        => chatLuong is < 1 or > 5 || hoanThanh is < 1 or > 5;

    private Task<string?> TenAsync(long userId, CancellationToken ct)
        => _db.Users.AsNoTracking()
            .Where(u => u.Id == userId).Select(u => (string?)u.FullName).FirstOrDefaultAsync(ct);

    /// <summary>Danh sách báo cáo của một nhiệm vụ, mới nhất lên đầu.</summary>
    public async Task<KetQua<IReadOnlyList<BaoCaoDto>>> DanhSachBaoCaoAsync(
        long taskId, long userId, CancellationToken ct = default)
    {
        var (tonTai, duocXem) = await PhamViToChuc.QuyenXemAsync(_db, taskId, userId, ct);
        if (!tonTai)
            return KetQua<IReadOnlyList<BaoCaoDto>>.KhongTimThay($"Không tìm thấy nhiệm vụ #{taskId}.");

        if (!duocXem)
            return KetQua<IReadOnlyList<BaoCaoDto>>.KhongCoQuyen("Bạn không có quyền xem nhiệm vụ này.");

        var ds = await _db.TaskReports.AsNoTracking()
            .Where(r => r.TaskId == taskId)
            .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id)
            .Select(r => new BaoCaoDto
            {
                Id = r.Id,
                ReporterId = r.ReporterId,
                TenNguoiBaoCao = r.Reporter!.FullName,
                Content = r.Content,
                ReportStatus = r.Status,
                TenTrangThaiBaoCao = TrangThaiBaoCao.TenHienThi(r.Status),
                ReviewerId = r.ReviewerId,
                TenNguoiDuyet = r.Reviewer != null ? r.Reviewer.FullName : null,
                ReviewNote = r.ReviewNote,
                QualityScore = r.QualityScore,
                CompletionScore = r.CompletionScore,
                CreatedAt = r.CreatedAt,
                ReviewedAt = r.ReviewedAt
            })
            .ToListAsync(ct);

        return KetQua<IReadOnlyList<BaoCaoDto>>.Ok(ds);
    }

    /// <summary>
    /// Các lần trình đang chờ chính người này xử lý — mọi lần trình lên nhiệm vụ do họ giao. Với
    /// người giao gốc là việc chờ DUYỆT; với cấp giữa là phần việc cấp dưới chờ họ xem lại và tổng
    /// hợp (họ chỉ trả lại được, không xác nhận — <see cref="DuyetBaoCaoAsync"/>).
    /// </summary>
    public async Task<KetQua<IReadOnlyList<BaoCaoDto>>> ChoToiDuyetAsync(
        long userId, CancellationToken ct = default)
    {
        var ds = await _db.TaskReports.AsNoTracking()
            .Where(r => r.Status == TrangThaiBaoCao.ChoXacNhan && r.Task!.CreatorId == userId)
            .OrderBy(r => r.CreatedAt)
            .Select(r => new BaoCaoDto
            {
                Id = r.Id,
                ReporterId = r.ReporterId,
                TenNguoiBaoCao = r.Reporter!.FullName,
                Content = r.Content,
                ReportStatus = r.Status,
                TenTrangThaiBaoCao = TrangThaiBaoCao.TenHienThi(r.Status),
                CreatedAt = r.CreatedAt
            })
            .ToListAsync(ct);

        return KetQua<IReadOnlyList<BaoCaoDto>>.Ok(ds);
    }

    // =====================================================================

    /// <summary>
    /// Cổng TRÌNH LÊN: nhiệm vụ này đã đủ điều kiện trình lên người giao trực tiếp chưa.
    ///
    /// <list type="bullet">
    ///   <item><b>Việc tổng hợp</b> (còn việc con chưa huỷ): mọi việc con phải đã TRÌNH lên — đang
    ///         chờ hoặc đã hoàn thành. Không đòi đã hoàn thành: cấp giữa không duyệt, phần việc của
    ///         cấp dưới chỉ hoàn thành khi người giao gốc duyệt cả nhánh. Việc con tạm dừng VẪN
    ///         tính là chưa trình. Số tự báo cũ của người nhận, nếu có từ trước khi giao, không tính.</item>
    ///   <item><b>Việc tự làm</b>: tiến độ MỚI NHẤT phải đạt 100%. "Mới nhất" theo đúng thứ tự của
    ///         lịch sử tiến độ (thời điểm giảm dần, rồi Id giảm dần), nên con số người dùng thấy
    ///         trên màn hình và con số luật này xét luôn là một.</item>
    /// </list>
    /// <para>
    /// Chỉ xét con trực tiếp: mỗi việc con muốn ở trạng thái đã trình thì chính nó đã phải qua
    /// cổng này, nên cả nhánh bên dưới đã được bảo đảm theo.
    /// </para>
    /// </summary>
    /// <returns><c>null</c> nếu đủ điều kiện; ngược lại là câu giải thích vì sao chưa.</returns>
    private async Task<string?> LyDoChuaTrinhDuocAsync(long taskId, CancellationToken ct)
    {
        var con = await _db.Tasks.AsNoTracking()
            .Where(t => t.ParentTaskId == taskId && t.StatusCode != TrangThaiNhiemVu.DaHuy)
            .OrderBy(t => t.Id)
            .Select(t => new { t.Id, t.StatusCode })
            .ToListAsync(ct);

        if (con.Count > 0)
        {
            var chuaTrinh = con.Where(c => !DaTrinh(c.StatusCode)).ToList();
            if (chuaTrinh.Count == 0) return null;

            var ds = string.Join(", ", chuaTrinh.Select(c =>
                $"#{c.Id} đang \"{TrangThaiNhiemVu.TenHienThi(c.StatusCode)}\""));
            return $"còn {chuaTrinh.Count}/{con.Count} nhiệm vụ con cấp dưới chưa trình lên ({ds})";
        }

        return LyDoTienDoChuaDu(await TienDoMoiNhatAsync(taskId, ct));
    }

    /// <summary>
    /// Cổng XÁC NHẬN: cả nhánh dưới nhiệm vụ gốc đã trình đủ chưa, và trả về những phần việc sẽ
    /// hoàn thành theo (đang theo dõi thay đổi, để <see cref="DuyetBaoCaoAsync"/> ghi luôn).
    ///
    /// <para>
    /// Xét lại TOÀN BỘ nhánh chứ không chỉ con trực tiếp như lúc trình: người duyệt gốc xác nhận
    /// cho mọi người một lần, nên một phần việc tạm dừng hay bị trả lại sâu bên dưới cũng phải
    /// chặn được. Nhánh đã huỷ thì bỏ qua cả nhánh. Việc tự làm (lá) đang chờ thì xét lại tiến độ
    /// 100% — dữ liệu cũ có việc được trình khi mới 50%.
    /// </para>
    /// </summary>
    private async Task<(List<TaskItem> ChoDuyet, string? LyDo)> NhanhChoDuyetAsync(
        long gocId, CancellationToken ct, int doSauToiDa = 10)
    {
        // Toả xuống theo chiều rộng, bỏ nhánh đã huỷ. Tập đã thăm chặn dữ liệu hỏng có vòng.
        var tatCa = new List<TaskItem>();
        var coCon = new HashSet<long>();
        var daTham = new HashSet<long> { gocId };
        var tang = new List<long> { gocId };
        for (var i = 0; i < doSauToiDa && tang.Count > 0; i++)
        {
            var tangSau = await _db.Tasks
                .Where(t => t.ParentTaskId != null && tang.Contains(t.ParentTaskId.Value)
                            && t.StatusCode != TrangThaiNhiemVu.DaHuy)
                .OrderBy(t => t.Id)
                .ToListAsync(ct);

            tang = new List<long>();
            foreach (var t in tangSau)
            {
                if (!daTham.Add(t.Id)) continue;
                coCon.Add(t.ParentTaskId!.Value);
                tatCa.Add(t);
                tang.Add(t.Id);
            }
        }

        var chuaTrinh = tatCa.Where(t => !DaTrinh(t.StatusCode)).ToList();
        if (chuaTrinh.Count > 0)
        {
            var ds = string.Join(", ", chuaTrinh.Select(t =>
                $"#{t.Id} đang \"{TrangThaiNhiemVu.TenHienThi(t.StatusCode)}\""));
            return (new(), $"còn {chuaTrinh.Count} phần việc trong nhánh chưa trình lên ({ds})");
        }

        // Lá cần xét tiến độ: nhiệm vụ gốc nếu tự làm, và mọi phần việc tự làm đang chờ.
        var laCanXet = tatCa
            .Where(t => t.StatusCode == TrangThaiNhiemVu.ChoXacNhan && !coCon.Contains(t.Id))
            .Select(t => t.Id)
            .ToList();
        if (!coCon.Contains(gocId)) laCanXet.Add(gocId);

        if (laCanXet.Count > 0)
        {
            var tienDo = (await _db.TaskProgresses.AsNoTracking()
                    .Where(p => laCanXet.Contains(p.TaskId))
                    .Select(p => new { p.TaskId, p.ProgressPercent, p.CreatedAt, p.Id })
                    .ToListAsync(ct))
                .GroupBy(p => p.TaskId)
                .ToDictionary(
                    g => g.Key,
                    g => (int?)g.OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id)
                        .First().ProgressPercent);

            foreach (var id in laCanXet.OrderBy(x => x == gocId ? 0 : 1).ThenBy(x => x))
            {
                var lyDo = LyDoTienDoChuaDu(tienDo.GetValueOrDefault(id));
                if (lyDo is not null) return (new(), id == gocId ? lyDo : $"phần việc #{id} {lyDo}");
            }
        }

        return (tatCa.Where(t => t.StatusCode == TrangThaiNhiemVu.ChoXacNhan).ToList(), null);
    }

    /// <summary>Đã trình lên: đang chờ xử lý, hoặc đã hoàn thành.</summary>
    private static bool DaTrinh(string trangThai)
        => trangThai is TrangThaiNhiemVu.ChoXacNhan or TrangThaiNhiemVu.HoanThanh;

    /// <summary>Tiến độ mới nhất, cùng thứ tự với lịch sử tiến độ trên màn hình.</summary>
    private Task<int?> TienDoMoiNhatAsync(long taskId, CancellationToken ct)
        => _db.TaskProgresses.AsNoTracking()
            .Where(p => p.TaskId == taskId)
            .OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id)
            .Select(p => (int?)p.ProgressPercent)
            .FirstOrDefaultAsync(ct);

    private static string? LyDoTienDoChuaDu(int? tienDo) => tienDo switch
    {
        null => "chưa có lần báo cáo tiến độ nào",
        < 100 => $"tiến độ mới đạt {tienDo}%",
        _ => null
    };

    private static BaoCaoDto ChuyenDoi(TaskReport r, string? tenNguoiBaoCao, string? tenNguoiDuyet) => new()
    {
        Id = r.Id,
        ReporterId = r.ReporterId,
        TenNguoiBaoCao = tenNguoiBaoCao,
        Content = r.Content,
        ReportStatus = r.Status,
        TenTrangThaiBaoCao = TrangThaiBaoCao.TenHienThi(r.Status),
        ReviewerId = r.ReviewerId,
        TenNguoiDuyet = tenNguoiDuyet,
        ReviewNote = r.ReviewNote,
        QualityScore = r.QualityScore,
        CompletionScore = r.CompletionScore,
        CreatedAt = r.CreatedAt,
        ReviewedAt = r.ReviewedAt
    };
}
