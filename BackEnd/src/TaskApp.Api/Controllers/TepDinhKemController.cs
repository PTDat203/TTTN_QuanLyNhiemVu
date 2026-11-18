using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TaskApp.Api.Auth;
using TaskApp.Api.Common;
using TaskApp.Api.Dtos;
using TaskApp.Api.Services;

namespace TaskApp.Api.Controllers;

/// <summary>
/// Tệp đính kèm của nhiệm vụ.
///
/// <para>
/// Quyền truy cập đi theo quyền xem nhiệm vụ: ai mở được nhiệm vụ thì tải lên và tải về được
/// tệp của nó. Quy tắc nằm ở <see cref="PhamViToChuc.QuyenXemAsync"/>, không viết lại ở đây.
/// </para>
/// </summary>
[ApiController]
[Authorize]
public sealed class TepDinhKemController : ControllerBase
{
    private readonly TepDinhKemService _service;
    private readonly NguoiDungHienTai _hienTai;

    public TepDinhKemController(TepDinhKemService service, NguoiDungHienTai hienTai)
    {
        _service = service;
        _hienTai = hienTai;
    }

    /// <summary>Tải một tệp lên, gắn vào nhiệm vụ.</summary>
    /// <remarks>Gửi dạng <c>multipart/form-data</c>, trường tên <c>tep</c>. Tối đa 10 MB.</remarks>
    [HttpPost("api/nhiem-vu/{taskId:long}/tep")]
    [RequestSizeLimit(TepDinhKemService.KichThuocToiDa + 4096)]
    [ProducesResponseType(typeof(TepDinhKemDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> TaiLen(long taskId, IFormFile tep, CancellationToken ct)
    {
        if (tep is null) return LoiHttp(null, "Thiếu tệp. Gửi multipart/form-data với trường \"tep\".");

        var kq = await _service.TaiLenAsync(taskId, tep, _hienTai.LayUserIdBatBuoc(), ct);
        return kq.ThanhCong ? Ok(kq.DuLieu) : LoiHttp(kq.MaLoi, kq.Loi);
    }

    /// <summary>Tải tệp về, trả đúng tên gốc người dùng đã đặt lúc tải lên.</summary>
    [HttpGet("api/tep/{id:long}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> TaiVe(long id, CancellationToken ct)
    {
        var kq = await _service.TaiVeAsync(id, _hienTai.LayUserIdBatBuoc(), ct);
        if (!kq.ThanhCong) return LoiHttp(kq.MaLoi, kq.Loi);

        var (luong, ten, kieu) = kq.DuLieu;
        return File(luong, kieu, ten);
    }

    /// <summary>Gỡ một tệp. Chỉ người tải lên hoặc người tạo nhiệm vụ.</summary>
    [HttpDelete("api/tep/{id:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Xoa(long id, CancellationToken ct)
    {
        var kq = await _service.XoaAsync(id, _hienTai.LayUserIdBatBuoc(), ct);
        return kq.ThanhCong ? NoContent() : LoiHttp(kq.MaLoi, kq.Loi);
    }

    private IActionResult LoiHttp(string? maLoi, string? thongBao)
    {
        var maHttp = maLoi switch
        {
            MaLoiChung.KhongCoQuyen => StatusCodes.Status403Forbidden,
            MaLoiChung.KhongTimThay => StatusCodes.Status404NotFound,
            MaLoiChung.ChuaXacThuc => StatusCodes.Status401Unauthorized,
            _ => StatusCodes.Status400BadRequest
        };

        return Problem(detail: thongBao, statusCode: maHttp, title: "Yêu cầu không thực hiện được");
    }
}
