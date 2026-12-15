import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../core/api.service';

/**
 * Đổi mật khẩu của chính người đang đăng nhập.
 *
 * Backend thu hồi hết refresh token khi đổi xong, nên không thể ở lại màn hình này như không có
 * gì xảy ra: đổi thành công là báo rồi đăng xuất, buộc đăng nhập lại bằng mật khẩu mới. Làm vậy
 * cũng là một lần xác nhận mật khẩu mới thật sự dùng được.
 */
@Component({
  selector: 'app-doi-mat-khau',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="khung">
      <div class="duong-dan nho">
        <a routerLink="/nhiem-vu">Nhiệm vụ</a>
        <span>/</span>
        <span>Đổi mật khẩu</span>
      </div>

      <form class="the" (ngSubmit)="gui()">
        <div class="dau-the">
          <h1>Đổi mật khẩu</h1>
          <p class="phu nho">
            Đổi xong bạn sẽ được đăng xuất khỏi mọi thiết bị và cần đăng nhập lại.
          </p>
        </div>

        @if (loi()) {
          <div class="bao-loi">{{ loi() }}</div>
        }
        @if (xong()) {
          <div class="bao-tot">Đổi mật khẩu thành công. Đang chuyển về trang đăng nhập…</div>
        }

        <label>
          <span>Mật khẩu hiện tại</span>
          <input
            name="matKhauCu"
            type="password"
            [(ngModel)]="matKhauCu"
            autocomplete="current-password"
            [disabled]="dangGui() || xong()"
            required
          />
        </label>

        <label>
          <span>Mật khẩu mới</span>
          <input
            name="matKhauMoi"
            type="password"
            [(ngModel)]="matKhauMoi"
            autocomplete="new-password"
            [disabled]="dangGui() || xong()"
            required
          />
          <small class="phu nho">Tối thiểu 6 ký tự, phải khác mật khẩu hiện tại.</small>
        </label>

        <label>
          <span>Nhập lại mật khẩu mới</span>
          <input
            name="xacNhan"
            type="password"
            [(ngModel)]="xacNhan"
            autocomplete="new-password"
            [disabled]="dangGui() || xong()"
            required
          />
          <!-- Chỉ báo lệch khi người dùng đã gõ gì đó ở ô này. Báo ngay từ ký tự đầu
               thì ai cũng thấy một dòng đỏ trong lúc đang gõ dở, rất khó chịu. -->
          @if (xacNhan && !khopNhau()) {
            <small class="lech nho">Hai ô mật khẩu mới chưa khớp nhau.</small>
          }
        </label>

        <div class="hang-nut">
          <button type="submit" class="nut-chinh" [disabled]="!guiDuoc()">
            {{ dangGui() ? 'Đang đổi…' : 'Đổi mật khẩu' }}
          </button>
          <a routerLink="/nhiem-vu" class="huy nho">Huỷ</a>
        </div>
      </form>
    </div>
  `,
  styles: [
    `
      .khung {
        max-width: 440px;
        margin: 0 auto;
        display: grid;
        gap: 14px;
      }

      .duong-dan {
        display: flex;
        align-items: center;
        gap: 7px;
        color: var(--chu-nhat);
      }
      .duong-dan a {
        color: var(--chu-nhat);
        text-decoration: none;
      }
      .duong-dan a:hover {
        color: var(--chinh);
      }

      form {
        padding: 24px 24px 22px;
        display: grid;
        gap: 15px;
      }

      .dau-the {
        display: grid;
        gap: 5px;
      }
      h1 {
        margin: 0;
        font-size: 18px;
        font-weight: 650;
        letter-spacing: -0.02em;
      }
      .dau-the p {
        margin: 0;
      }

      label {
        display: grid;
        gap: 6px;
      }
      label > span {
        font-size: 12px;
        font-weight: 600;
        color: var(--chu-vua);
      }
      label small {
        margin-top: 1px;
      }
      .lech {
        color: #b91c1c;
      }

      .hang-nut {
        display: flex;
        align-items: center;
        gap: 14px;
        border-top: 1px solid var(--vien);
        margin-top: 3px;
        padding-top: 16px;
      }
      .hang-nut button {
        min-width: 140px;
      }
      .huy {
        color: var(--chu-nhat);
        text-decoration: none;
      }
      .huy:hover {
        color: var(--chu-vua);
      }
    `,
  ],
})
export class DoiMatKhauComponent {
  private auth = inject(AuthService);
  private router = inject(Router);

  matKhauCu = '';
  matKhauMoi = '';
  xacNhan = '';

  readonly loi = signal('');
  readonly dangGui = signal(false);
  readonly xong = signal(false);

  readonly khopNhau = computed(() => this.matKhauMoi === this.xacNhan);

  /**
   * Chỉ bật nút khi mọi điều kiện kiểm được ở phía trình duyệt đều đạt. Backend vẫn kiểm lại
   * tất cả — đây thuần tuý là để người dùng không phải gửi đi rồi mới biết mình gõ lệch.
   */
  guiDuoc(): boolean {
    return (
      !this.dangGui() &&
      !this.xong() &&
      this.matKhauCu.length > 0 &&
      this.matKhauMoi.length >= 6 &&
      this.matKhauMoi !== this.matKhauCu &&
      this.matKhauMoi === this.xacNhan
    );
  }

  gui(): void {
    if (!this.guiDuoc()) return;

    this.dangGui.set(true);
    this.loi.set('');

    this.auth.doiMatKhau(this.matKhauCu, this.matKhauMoi).subscribe({
      next: () => {
        this.dangGui.set(false);
        this.xong.set(true);
        // Chờ một nhịp cho người dùng kịp đọc dòng báo thành công rồi mới đá ra đăng nhập.
        setTimeout(() => this.auth.dangXuat(), 1600);
      },
      error: (e) => {
        this.dangGui.set(false);
        this.loi.set(e?.error?.detail ?? 'Không đổi được mật khẩu. Thử lại sau.');
      },
    });
  }
}
