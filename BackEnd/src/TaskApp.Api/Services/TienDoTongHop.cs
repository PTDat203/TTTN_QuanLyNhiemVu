using Microsoft.EntityFrameworkCore;
using TaskApp.Api.Common;
using TaskApp.Api.Data;

namespace TaskApp.Api.Services;

/// <summary>
/// Tiến độ hiện tại của nhiệm vụ: do người nhận tự báo, hoặc tổng hợp từ cấp dưới.
///
/// <para>
/// Nhiệm vụ đã giao tiếp xuống — còn ít nhất một việc con chưa huỷ — là <b>nhiệm vụ tổng hợp</b>.
/// Người nhận nó KHÔNG tự báo tiến độ nữa, vì phần việc thật nằm ở cấp dưới: cấp dưới trình lên,
/// họ tổng hợp rồi trình tiếp lên cấp trên; người tạo nhiệm vụ gốc duyệt cả nhánh một lần. Tiến độ
/// của nó là trung bình tiến độ các việc con; việc con đã hoàn thành tính 100%, việc con lại là
/// việc tổng hợp thì tính đúng theo cách này, đệ quy tới tận người làm cuối cùng.
/// </para>
/// <para>
/// Trước 16/12/2026 người nhận vẫn tự báo được, nên một việc có hai con số song song — của
/// trưởng phòng và của nhân viên — và không ai biết tin con số nào.
/// </para>
/// <para>
/// Làm tròn XUỐNG: 99,7% hiện 99% chứ không 100%, để 100% chỉ xuất hiện khi mọi việc con đều đã
/// báo xong. Việc con đã huỷ không tính — phần đó đã chủ động bỏ.
/// </para>
/// </summary>
public static class TienDoTongHop
{
    /// <summary>Chặn trên độ sâu cây giao việc, phòng dữ liệu hỏng có vòng.</summary>
    private const int DoSauToiDa = 10;

    /// <summary>Tiến độ hiện tại của một nhiệm vụ.</summary>
    /// <param name="PhanTram">Phần trăm; <c>null</c> nếu tự làm mà chưa báo lần nào.</param>
    /// <param name="LaTongHop">Còn việc con chưa huỷ — con số là số tổng hợp.</param>
    /// <param name="SoCon">Số việc con trực tiếp chưa huỷ.</param>
    /// <param name="SoConXong">Trong đó đã được duyệt hoàn thành.</param>
    /// <param name="SoConDaTrinh">Trong đó đã trình lên — đang chờ hoặc đã hoàn thành.</param>
    public readonly record struct TienDo(int? PhanTram, bool LaTongHop, int SoCon, int SoConXong, int SoConDaTrinh);

    /// <summary>Nhiệm vụ có đang là việc tổng hợp không — còn việc con chưa huỷ.</summary>
    public static Task<bool> LaTongHopAsync(TaskDbContext db, long taskId, CancellationToken ct)
        => db.Tasks.AnyAsync(t => t.ParentTaskId == taskId && t.StatusCode != TrangThaiNhiemVu.DaHuy, ct);

    /// <summary>
    /// Tính tiến độ cho các nhiệm vụ cho trước VÀ mọi nhiệm vụ bên dưới chúng. Số lần gọi DB đi
    /// theo độ sâu cây chứ không theo số nhiệm vụ: một trang danh sách thường chỉ tốn 2–4 lần.
    /// </summary>
    public static async Task<Dictionary<long, TienDo>> TinhAsync(
        TaskDbContext db, IReadOnlyCollection<long> ids, CancellationToken ct)
    {
        var ketQua = new Dictionary<long, TienDo>();
        if (ids.Count == 0) return ketQua;

        // 1. Toả xuống theo chiều rộng, gom việc con chưa huỷ của từng nhiệm vụ.
        var con = new Dictionary<long, List<(long Id, string TrangThai)>>();
        var tatCa = new HashSet<long>(ids);
        var tang = tatCa.ToList();
        for (var i = 0; i < DoSauToiDa && tang.Count > 0; i++)
        {
            var tangSau = await db.Tasks.AsNoTracking()
                .Where(t => t.ParentTaskId != null && tang.Contains(t.ParentTaskId.Value)
                            && t.StatusCode != TrangThaiNhiemVu.DaHuy)
                .Select(t => new { t.Id, Cha = t.ParentTaskId!.Value, t.StatusCode })
                .ToListAsync(ct);

            tang = new List<long>();
            foreach (var c in tangSau)
            {
                if (!con.TryGetValue(c.Cha, out var ds)) con[c.Cha] = ds = new();
                ds.Add((c.Id, c.StatusCode));
                if (tatCa.Add(c.Id)) tang.Add(c.Id);
            }
        }

        // 2. Số tự báo mới nhất của mọi nhiệm vụ liên quan — cùng thứ tự với lịch sử tiến độ.
        var dsId = tatCa.ToList();
        var tuBao = (await db.TaskProgresses.AsNoTracking()
                .Where(p => dsId.Contains(p.TaskId))
                .Select(p => new { p.TaskId, p.ProgressPercent, p.CreatedAt, p.Id })
                .ToListAsync(ct))
            .GroupBy(p => p.TaskId)
            .ToDictionary(
                g => g.Key,
                g => g.OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id).First().ProgressPercent);

        // 3. Tính từ dưới lên, có ghi nhớ.
        TienDo Tinh(long id, int sau)
        {
            if (ketQua.TryGetValue(id, out var daCo)) return daCo;

            TienDo kq;
            if (sau < DoSauToiDa && con.TryGetValue(id, out var ds) && ds.Count > 0)
            {
                int tong = 0, xong = 0, daTrinh = 0;
                foreach (var (conId, trangThai) in ds)
                {
                    if (trangThai == TrangThaiNhiemVu.HoanThanh)
                    {
                        tong += 100;
                        xong++;
                        daTrinh++;
                    }
                    else
                    {
                        tong += Tinh(conId, sau + 1).PhanTram ?? 0;
                        if (trangThai == TrangThaiNhiemVu.ChoXacNhan) daTrinh++;
                    }
                }
                // Chia nguyên với số không âm là làm tròn xuống.
                kq = new TienDo(tong / ds.Count, true, ds.Count, xong, daTrinh);
            }
            else
            {
                kq = new TienDo(tuBao.TryGetValue(id, out var p) ? p : (int?)null, false, 0, 0, 0);
            }

            ketQua[id] = kq;
            return kq;
        }

        foreach (var id in dsId) Tinh(id, 0);
        return ketQua;
    }

    /// <summary>
    /// Phần một việc con góp vào tiến độ của việc cha: đã hoàn thành thì 100%, còn lại lấy tiến
    /// độ hiện tại của chính nó. Dùng để hiện từng dòng việc con cho khớp với con số tổng hợp.
    /// </summary>
    public static int? PhanGop(string trangThai, Dictionary<long, TienDo> bang, long id)
        => trangThai == TrangThaiNhiemVu.HoanThanh
            ? 100
            : bang.TryGetValue(id, out var td) ? td.PhanTram : null;
}
