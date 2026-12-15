using System.Collections.Concurrent;

namespace TaskApp.Api.Auth;

/// <summary>
/// Đếm số lần đăng nhập sai liên tiếp và tạm chặn khi vượt ngưỡng.
///
/// <para>
/// Mật khẩu đã băm bằng BCrypt với hệ số công việc 11, nên mỗi lần thử mất khoảng một phần
/// mười giây — tự nó đã làm việc dò chậm đi rất nhiều. Nhưng chậm không phải là chặn: để
/// nguyên thì kẻ tấn công vẫn thử được vài trăm nghìn mật khẩu một ngày trên một tài khoản.
/// Lớp này dựng thêm một bức tường cứng phía trước.
/// </para>
///
/// <para>
/// <b>Chỉ đếm lần SAI.</b> Đăng nhập đúng xoá sạch bộ đếm, nên người dùng bình thường —
/// kể cả gõ nhầm vài lần rồi gõ đúng — không bao giờ chạm tới ngưỡng. Bộ kiểm thử đăng nhập
/// liên tiếp bảy tài khoản từ cùng một máy cũng không bị ảnh hưởng, vì đó đều là lần đúng.
/// </para>
///
/// <para>
/// <b>Khoá theo cặp (tên đăng nhập + địa chỉ IP), không theo tên đăng nhập.</b> Nếu chỉ khoá
/// theo tên thì ai cũng có thể cố tình gõ sai mật khẩu của giám đốc năm lần để khoá tài khoản
/// đó — biến biện pháp bảo vệ thành công cụ phá hoại. Ghép thêm IP thì kẻ tấn công chỉ tự
/// chặn chính mình. Đổi lại, kẻ tấn công có nhiều IP vẫn lách được; chặn triệt để cần tới
/// giới hạn tần suất ở tầng mạng, nằm ngoài phạm vi ứng dụng.
/// </para>
///
/// <para>
/// <b>Trạng thái nằm trong bộ nhớ tiến trình</b> — cùng đánh đổi đã chọn cho kho refresh token
/// ở <see cref="JwtService"/>: khởi động lại API là bộ đếm về không, và chạy nhiều máy chủ
/// song song thì mỗi máy đếm riêng. Chấp nhận được cho phạm vi một đơn vị; bản chạy thật nhiều
/// máy nên chuyển bộ đếm sang Redis hoặc bảng dùng chung.
/// </para>
/// </summary>
public sealed class ChanDoMatKhau
{
    /// <summary>Số lần sai liên tiếp tối đa trước khi bị chặn.</summary>
    public const int SoLanSaiToiDa = 5;

    /// <summary>Thời gian chặn sau khi vượt ngưỡng.</summary>
    public static readonly TimeSpan ThoiGianChan = TimeSpan.FromMinutes(1);

    /// <summary>Bộ đếm nằm yên quá lâu thì bỏ đi, không giữ mãi trong bộ nhớ.</summary>
    private static readonly TimeSpan QuenSauKhiYen = TimeSpan.FromMinutes(30);

    private sealed class Dem
    {
        public int SoLanSai;
        public DateTime ChamGanNhat;
        public DateTime ChanDen;
    }

    private readonly ConcurrentDictionary<string, Dem> _bang = new(StringComparer.Ordinal);
    private readonly ILogger<ChanDoMatKhau> _log;
    private DateTime _donGanNhat = DateTime.UtcNow;

    public ChanDoMatKhau(ILogger<ChanDoMatKhau> log) => _log = log;

    /// <summary>
    /// Còn bị chặn thì trả về thời gian phải chờ, ngược lại trả null.
    /// </summary>
    public TimeSpan? ConBiChan(string username, string? diaChiIp)
    {
        if (!_bang.TryGetValue(Khoa(username, diaChiIp), out var dem)) return null;

        lock (dem)
        {
            var conLai = dem.ChanDen - DateTime.UtcNow;
            return conLai > TimeSpan.Zero ? conLai : null;
        }
    }

    /// <summary>Ghi nhận một lần đăng nhập sai. Đủ ngưỡng thì bật chặn.</summary>
    public void GhiNhanSai(string username, string? diaChiIp)
    {
        DonBoDemCu();

        var khoa = Khoa(username, diaChiIp);
        var dem = _bang.GetOrAdd(khoa, _ => new Dem());

        lock (dem)
        {
            var bayGio = DateTime.UtcNow;

            // Hết hạn chặn mà lại sai tiếp thì đếm lại từ đầu, không cộng dồn vô hạn.
            if (dem.ChanDen != default && dem.ChanDen <= bayGio)
            {
                dem.SoLanSai = 0;
                dem.ChanDen = default;
            }

            dem.SoLanSai++;
            dem.ChamGanNhat = bayGio;

            if (dem.SoLanSai >= SoLanSaiToiDa)
            {
                dem.ChanDen = bayGio + ThoiGianChan;
                _log.LogWarning(
                    "Chặn đăng nhập {Username} từ {Ip} trong {Giay} giây sau {So} lần sai liên tiếp",
                    username, diaChiIp ?? "(không rõ)", (int)ThoiGianChan.TotalSeconds, dem.SoLanSai);
            }
        }
    }

    /// <summary>Đăng nhập đúng — xoá bộ đếm của cặp này.</summary>
    public void XoaDem(string username, string? diaChiIp)
        => _bang.TryRemove(Khoa(username, diaChiIp), out _);

    /// <summary>Số cặp đang được theo dõi. Chỉ dùng để chẩn đoán.</summary>
    public int SoMucDangGiu => _bang.Count;

    // Tên đăng nhập không phân biệt hoa thường khi ghép khoá, để "GiamDoc" và "giamdoc"
    // không thành hai bộ đếm riêng rồi nhân đôi số lần được thử.
    private static string Khoa(string username, string? diaChiIp)
        => $"{username.Trim().ToLowerInvariant()}\n{diaChiIp ?? string.Empty}";

    /// <summary>
    /// Dọn các bộ đếm đã nằm yên quá lâu. Gọi kèm lúc ghi nhận sai thay vì dựng một bộ hẹn giờ
    /// riêng: bảng này chỉ lớn lên khi có người gõ sai, nên dọn ngay tại đó là đủ.
    /// </summary>
    private void DonBoDemCu()
    {
        var bayGio = DateTime.UtcNow;
        if (bayGio - _donGanNhat < QuenSauKhiYen) return;
        _donGanNhat = bayGio;

        foreach (var (khoa, dem) in _bang)
        {
            bool bo;
            lock (dem)
            {
                bo = bayGio - dem.ChamGanNhat > QuenSauKhiYen && dem.ChanDen <= bayGio;
            }
            if (bo) _bang.TryRemove(khoa, out _);
        }
    }
}
