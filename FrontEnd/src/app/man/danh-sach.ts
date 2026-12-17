import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService, NhiemVuService } from '../core/api.service';
import {
  DANH_SACH_TRANG_THAI, KetQuaPhanTrang, MAU_TRANG_THAI, MAU_UU_TIEN,
  NhiemVuLoc, NhiemVuTomTat,
} from '../core/models';

@Component({
  selector: 'app-danh-sach',
  standalone: true,
  imports: [FormsModule, RouterLink, DatePipe],
  template: `
    <div class="dau-trang">
      <div>
        <h1>Nhiệm vụ</h1>
        <p class="phu">{{ moTaTab() }}</p>
      </div>
      <!-- Chỉ Giám đốc tạo nhiệm vụ gốc. Cấp giữa giao việc bằng "Giao cho cấp dưới" ở màn
           chi tiết của việc mình đã nhận. -->
      @if (auth.coTheTaoNhiemVu()) {
        <a routerLink="/nhiem-vu/tao" class="nut-chinh">+ Tạo nhiệm vụ</a>
      }
    </div>

    <!--
      Hai tab chỉ hiện với trưởng phòng và trưởng nhóm — hai cấp ở giữa, vừa nhận việc từ
      trên vừa giao xuống. Giám đốc chỉ giao (không ai giao việc cho giám đốc), nhân viên
      chỉ nhận (không giao được cho ai), nên mỗi bên chỉ có một danh sách. Bày ra một tab
      luôn rỗng thì rối hơn là bỏ đi.
    -->
    @if (coHaiTab()) {
      <div class="hang-tab" role="tablist">
        <button
          role="tab"
          [class.dang-chon]="tab() === 'toi-lam'"
          [attr.aria-selected]="tab() === 'toi-lam'"
          (click)="doiTab('toi-lam')"
        >
          Nhiệm vụ tôi cần thực hiện
        </button>
        <button
          role="tab"
          [class.dang-chon]="tab() === 'toi-giao'"
          [attr.aria-selected]="tab() === 'toi-giao'"
          (click)="doiTab('toi-giao')"
        >
          Nhiệm vụ tôi giao
        </button>
      </div>
    }

    <div class="bo-loc the">
      <input
        placeholder="Tìm theo tiêu đề…"
        [(ngModel)]="loc.tuKhoa"
        (keyup.enter)="tai(1)"
      />

      <select [(ngModel)]="loc.statusCode" (change)="tai(1)">
        <option value="">Mọi trạng thái</option>
        @for (t of danhSachTrangThai; track t.ma) {
          <option [value]="t.ma">{{ t.ten }}</option>
        }
      </select>

      <select [(ngModel)]="loc.priority" (change)="tai(1)">
        <option value="">Mọi mức ưu tiên</option>
        <option value="HIGH">Cao</option>
        <option value="MEDIUM">Trung bình</option>
        <option value="LOW">Thấp</option>
      </select>

      <label class="o-tick">
        <input type="checkbox" [(ngModel)]="loc.quaHan" (change)="tai(1)" />
        Chỉ việc quá hạn
      </label>

      <button (click)="tai(1)">Lọc</button>
      <button class="phu-nhat" (click)="xoaLoc()">Xoá lọc</button>
    </div>

    @if (dangTai()) {
      <p class="trong">Đang tải…</p>
    } @else if (!ketQua() || ketQua()!.tongSoDong === 0) {
      <p class="trong">{{ loiKhiRong() }}</p>
    } @else {
      <div class="khung-bang the">
      <table>
        <thead>
          <tr>
            <th>Tiêu đề</th>
            <th>Trạng thái</th>
            <th>Ưu tiên</th>
            <th>{{ cotNguoiThucHien() ? 'Người thực hiện' : 'Người giao' }}</th>
            @if (auth.coTheGiaoViec()) {
              <th>Phòng · Nhóm</th>
            }
            <th>Hạn</th>
            <th>Tiến độ</th>
          </tr>
        </thead>
        <tbody>
          @for (nv of ketQua()!.danhSach; track nv.id) {
            <tr (click)="moChiTiet(nv.id)">
              <!-- Vạch màu trạng thái bên trái: lướt dọc bảng là tách được từng dòng và
                   thấy ngay việc nào đang ở đâu, không phải đọc nhãn từng dòng. -->
              <td class="tieu-de" [style.box-shadow]="'inset 3px 0 0 ' + mauTrangThai(nv)">
                <span class="ten">{{ nv.title }}</span>
                <span class="phu-dong">
                  #{{ nv.id }}{{ nv.laTongHop ? ' · ' + nv.soViecCon + ' việc con' : '' }}
                </span>
              </td>
              <td>
                <span class="nhan" [style.color]="mauTrangThai(nv)"
                      [style.background]="mauTrangThai(nv) + '18'">
                  <i class="dot" [style.background]="mauTrangThai(nv)"></i>
                  {{ nv.tenTrangThai }}
                </span>
              </td>
              <td class="mot-dong">
                <span class="cham" [style.background]="mauUuTien(nv)"></span>{{ nv.tenUuTien }}
              </td>
              <td>
                @if (tenNguoiCot(nv); as ten) {
                  <span class="nguoi"><i class="avatar">{{ chuCaiDau(ten) }}</i>{{ ten }}</span>
                } @else {
                  <span class="mo">— chưa giao</span>
                }
              </td>
              @if (auth.coTheGiaoViec()) {
                <td class="phong">{{ nv.tenNhom ?? nv.tenPhongBan ?? '—' }}</td>
              }
              <td class="mot-dong">
                @if (nv.dueDate) {
                  <span [class.qua-han]="nv.quaHan">{{ nv.dueDate | date: 'dd/MM/yyyy' }}</span>
                  <!-- Việc đã xong hay đã huỷ thì đếm ngược hạn chỉ là nhiễu. -->
                  @if (nv.statusCode !== 'HOAN_THANH' && nv.statusCode !== 'DA_HUY') {
                    @if (nv.quaHan) {
                      <span class="phu-dong do">Quá hạn {{ -nv.soNgayConLai! }} ngày</span>
                    } @else if (nv.soNgayConLai === 0) {
                      <span class="phu-dong cam">Hết hạn hôm nay</span>
                    } @else if (nv.soNgayConLai !== null && nv.soNgayConLai! <= 3) {
                      <span class="phu-dong cam">Còn {{ nv.soNgayConLai }} ngày</span>
                    }
                  }
                } @else {
                  <span class="mo">—</span>
                }
              </td>
              <td class="mot-dong">
                @if (nv.tienDoPhanTram !== null && nv.tienDoPhanTram !== undefined) {
                  <span class="tien-do">
                    <span class="thanh">
                      <i [style.width.%]="nv.tienDoPhanTram" [class.xong]="nv.tienDoPhanTram >= 100"></i>
                    </span>
                    <b>{{ nv.tienDoPhanTram }}%</b>
                  </span>
                  @if (nv.laTongHop) {
                    <span class="phu-dong">Tổng hợp từ việc con</span>
                  }
                } @else {
                  <span class="mo">—</span>
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
      </div>

      <div class="phan-trang">
        <button [disabled]="!ketQua()!.coTrangTruoc" (click)="tai(ketQua()!.trangHienTai - 1)">
          ← Trước
        </button>
        <span>
          Trang {{ ketQua()!.trangHienTai }} / {{ ketQua()!.tongSoTrang }}
          · {{ ketQua()!.tongSoDong }} nhiệm vụ
        </span>
        <button [disabled]="!ketQua()!.coTrangSau" (click)="tai(ketQua()!.trangHienTai + 1)">
          Sau →
        </button>
      </div>
    }
  `,
  styles: [
    `
      .dau-trang {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 16px;
        margin-bottom: 20px;
      }
      h1 {
        margin: 0;
        font-size: 24px;
      }
      .phu {
        margin: 3px 0 0;
        font-size: 13.5px;
      }
      a.nut-chinh {
        display: inline-flex;
        align-items: center;
        padding: 10px 17px;
        border-radius: var(--bo-nho);
        text-decoration: none;
        font-size: 14px;
        font-weight: 600;
        white-space: nowrap;
      }
      a.nut-chinh:hover {
        background: var(--chinh-dam);
      }

      .hang-tab {
        display: flex;
        gap: 4px;
        margin-bottom: 14px;
        border-bottom: 1px solid var(--vien);
      }
      .hang-tab button {
        background: none;
        border: 0;
        border-bottom: 2px solid transparent;
        border-radius: 0;
        padding: 9px 14px;
        margin-bottom: -1px;
        font-size: 14px;
        font-weight: 550;
        color: var(--chu-nhat);
        cursor: pointer;
        white-space: nowrap;
        transition: color var(--chuyen), border-color var(--chuyen);
      }
      .hang-tab button:hover {
        color: var(--chu);
      }
      .hang-tab button.dang-chon {
        color: var(--chinh);
        border-bottom-color: var(--chinh);
      }

      .bo-loc {
        display: flex;
        gap: 9px;
        flex-wrap: wrap;
        align-items: center;
        margin-bottom: 16px;
        padding: 13px 15px;
      }
      .bo-loc input:not([type]) {
        min-width: 230px;
        flex: 1 1 230px;
      }
      .bo-loc select {
        width: auto;
        min-width: 158px;
      }
      .o-tick {
        display: flex;
        align-items: center;
        gap: 7px;
        font-size: 13.5px;
        color: var(--chu-vua);
        white-space: nowrap;
        cursor: pointer;
      }
      .o-tick input {
        width: 15px;
        height: 15px;
        accent-color: var(--chinh);
        cursor: pointer;
      }

      /* overflow-x: auto vừa cắt gọn bảng theo bốn góc bo của thẻ, vừa cho bảng cuộn ngang
         khi màn hẹp thay vì phá vỡ bố cục. */
      .khung-bang {
        overflow-x: auto;
      }
      table {
        width: 100%;
        border-collapse: collapse;
      }
      /* Hàng tên cột đậm và nền tối hơn dòng dữ liệu, để tách hẳn khỏi các nhiệm vụ bên dưới. */
      th {
        text-align: left;
        padding: 13px 16px;
        background: var(--nen);
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        color: var(--chu-vua);
        border-bottom: 2px solid var(--vien-dam);
        white-space: nowrap;
      }
      td {
        padding: 12px 16px;
        border-bottom: 1px solid var(--vien);
        font-size: 13.5px;
        color: var(--chu-vua);
        vertical-align: middle;
      }
      tbody tr:last-child td {
        border-bottom: 0;
      }
      tbody tr {
        cursor: pointer;
        transition: background var(--chuyen);
      }
      /* Nền xen kẽ để mắt không trượt sang dòng bên cạnh; hover phải đứng sau để thắng. */
      tbody tr:nth-child(even) {
        background: var(--nen-diu);
      }
      tbody tr:hover {
        background: var(--chinh-nhat);
      }
      .tieu-de {
        min-width: 240px;
        max-width: 360px;
      }
      .ten {
        display: block;
        font-weight: 600;
        color: var(--chu);
        line-height: 1.35;
      }
      .phu-dong {
        display: block;
        margin-top: 3px;
        font-size: 11.5px;
        color: var(--chu-mo);
      }
      .phu-dong.cam {
        color: var(--cam);
        font-weight: 600;
      }
      .phu-dong.do {
        color: var(--do);
        font-weight: 600;
      }
      .mot-dong {
        white-space: nowrap;
      }
      .nhan .dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        flex: none;
      }
      .cham {
        display: inline-block;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        margin-right: 7px;
        vertical-align: 1px;
      }
      .qua-han {
        color: var(--do);
        font-weight: 600;
      }
      .nguoi {
        display: inline-flex;
        align-items: center;
        gap: 9px;
        white-space: nowrap;
      }
      .avatar {
        flex: none;
        display: grid;
        place-items: center;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        background: var(--chinh-nhat);
        border: 1px solid var(--chinh-vien);
        color: var(--chinh-dam);
        font-size: 10.5px;
        font-style: normal;
        font-weight: 700;
      }
      .phong {
        color: var(--chu-nhat);
        font-size: 12.5px;
        white-space: nowrap;
      }
      .tien-do {
        display: inline-flex;
        align-items: center;
        gap: 9px;
      }
      .tien-do b {
        min-width: 36px;
        font-size: 12.5px;
        font-weight: 600;
      }
      .thanh {
        width: 84px;
        height: 6px;
        background: var(--vien);
        border-radius: 99px;
        overflow: hidden;
      }
      .thanh i {
        display: block;
        height: 100%;
        border-radius: 99px;
        background: var(--chinh);
      }
      .thanh i.xong {
        background: var(--xanh);
      }

      .trong {
        text-align: center;
        padding: 56px 20px;
        color: var(--chu-nhat);
        background: var(--mat);
        border: 1px dashed var(--vien-dam);
        border-radius: var(--bo);
      }

      .phan-trang {
        display: flex;
        justify-content: center;
        align-items: center;
        gap: 16px;
        margin-top: 18px;
        font-size: 13.5px;
        color: var(--chu-nhat);
      }

      @media (max-width: 760px) {
        .dau-trang {
          flex-direction: column;
        }
        .khung-bang {
          overflow-x: auto;
        }
      }
    `,
  ],
})
export class DanhSachComponent implements OnInit {
  private api = inject(NhiemVuService);
  private router = inject(Router);
  readonly auth = inject(AuthService);

  readonly danhSachTrangThai = DANH_SACH_TRANG_THAI;
  readonly ketQua = signal<KetQuaPhanTrang<NhiemVuTomTat> | null>(null);
  readonly dangTai = signal(false);

  /**
   * Tab đang mở. `toi-lam` là việc giao cho mình, `toi-giao` là việc mình giao đi.
   *
   * Lọc ở backend bằng hai tham số có sẵn `assigneeId` và `creatorId`, không lọc trong
   * trình duyệt: lọc ở đây thì phân trang sẽ sai — trang 1 lấy 15 dòng rồi mới bỏ bớt,
   * nên số đếm và số trang không còn khớp với thứ người dùng nhìn thấy.
   *
   * Giám đốc không có tab "toi-lam" nên cố định ở `toi-giao`. Nhân viên không có tab nào:
   * giá trị để `toi-lam` cho khớp nghĩa, còn danh sách thì backend đã tự giới hạn theo
   * người đăng nhập.
   */
  readonly tab = signal<'toi-lam' | 'toi-giao'>(this.auth.laGiamDoc() ? 'toi-giao' : 'toi-lam');

  /** Chỉ trưởng phòng và trưởng nhóm thấy hai tab. */
  coHaiTab(): boolean {
    return this.auth.coTheGiaoViec() && !this.auth.laGiamDoc();
  }

  loc: NhiemVuLoc = { trang: 1, kichThuocTrang: 15, statusCode: '', priority: '' };

  ngOnInit(): void {
    this.tai(1);
  }

  /** Cột thứ tư hiện người thực hiện hay người giao, tuỳ tab đang mở. */
  cotNguoiThucHien(): boolean {
    return this.auth.coTheGiaoViec() && this.tab() === 'toi-giao';
  }

  /** Tên hiện ở cột người: người thực hiện hay người giao, tuỳ tab. Rỗng khi chưa giao. */
  tenNguoiCot(nv: NhiemVuTomTat): string | null {
    return (this.cotNguoiThucHien() ? nv.tenNguoiThucHien : nv.tenNguoiTao) ?? null;
  }

  /** Chữ cái đầu của họ và tên — "Trương Thị Khánh Linh" thành "TL", giống ô tên ở đầu trang. */
  chuCaiDau(ten: string): string {
    const tu = ten.trim().split(/\s+/);
    const dau = tu[0]?.[0] ?? '';
    const cuoi = tu.length > 1 ? tu[tu.length - 1][0] : '';
    return (dau + cuoi).toUpperCase();
  }

  moTaTab(): string {
    if (!this.auth.coTheGiaoViec()) return 'Nhiệm vụ được giao cho bạn';
    if (this.auth.laGiamDoc()) {
      return 'Việc bạn giao đi — cấp dưới tổng hợp và trình lên, bạn duyệt kết quả cuối cùng';
    }
    return this.tab() === 'toi-lam'
      ? 'Việc được giao cho bạn, bạn là người thực hiện'
      : 'Việc bạn giao tiếp xuống cấp dưới — họ trình lên, bạn tổng hợp rồi trình cấp trên';
  }

  loiKhiRong(): string {
    const coLoc = !!(this.loc.tuKhoa || this.loc.statusCode || this.loc.priority || this.loc.quaHan);
    if (coLoc) return 'Không có nhiệm vụ nào khớp điều kiện lọc.';
    if (!this.auth.coTheGiaoViec()) return 'Chưa có nhiệm vụ nào được giao cho bạn.';
    return this.tab() === 'toi-lam'
      ? 'Chưa có nhiệm vụ nào được giao cho bạn.'
      : 'Bạn chưa giao nhiệm vụ nào cho cấp dưới.';
  }

  doiTab(t: 'toi-lam' | 'toi-giao'): void {
    if (this.tab() === t) return;
    this.tab.set(t);
    // Giữ nguyên bộ lọc đang đặt, chỉ quay về trang 1 vì số dòng của hai tab khác nhau.
    this.tai(1);
  }

  tai(trang: number): void {
    this.dangTai.set(true);
    this.api.danhSach(this.locTheoTab(trang)).subscribe({
      next: (kq) => {
        this.ketQua.set(kq);
        this.loc.trang = trang;
        this.dangTai.set(false);
      },
      error: () => this.dangTai.set(false),
    });
  }

  /**
   * Ghép bộ lọc người dùng đặt với điều kiện của tab.
   *
   * Phải xoá hẳn tham số của tab kia chứ không để lại giá trị cũ — gửi cả `assigneeId`
   * lẫn `creatorId` thì backend AND hai điều kiện, và danh sách chỉ còn những việc mình
   * vừa tạo vừa tự nhận.
   */
  private locTheoTab(trang: number): NhiemVuLoc {
    const toi = this.auth.nguoiDung()?.id;
    const co = { ...this.loc, trang };
    delete co.assigneeId;
    delete co.creatorId;

    if (!toi || !this.auth.coTheGiaoViec()) return co;
    if (this.tab() === 'toi-lam') co.assigneeId = toi;
    else co.creatorId = toi;
    return co;
  }

  xoaLoc(): void {
    // Giữ tab đang mở: "xoá lọc" nói về bộ lọc, không phải về tab.
    this.loc = { trang: 1, kichThuocTrang: 15, statusCode: '', priority: '' };
    this.tai(1);
  }

  moChiTiet(id: number): void {
    this.router.navigate(['/nhiem-vu', id]);
  }

  mauTrangThai(nv: NhiemVuTomTat): string {
    return MAU_TRANG_THAI[nv.statusCode] ?? '#64748b';
  }

  mauUuTien(nv: NhiemVuTomTat): string {
    return MAU_UU_TIEN[nv.priority] ?? '#64748b';
  }
}
