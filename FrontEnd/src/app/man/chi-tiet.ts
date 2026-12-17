import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, GoiYService, NhiemVuService } from '../core/api.service';
import {
  BaoCao, DiemPhanViec, GoiYResponse, MAU_TRANG_THAI, MaTrangThai, MucUuTien, NguoiDung, NhiemVuChiTiet,
  NhiemVuCon, PhanViecTrongNhanh, TepDinhKem, UngVien,
} from '../core/models';

@Component({
  selector: 'app-chi-tiet',
  standalone: true,
  imports: [FormsModule, DatePipe],
  template: `
    @if (dangTai()) {
      <p class="trong">Đang tải…</p>
    } @else if (!nv()) {
      <p class="trong">Không tìm thấy nhiệm vụ.</p>
    } @else {
      <div class="dau-trang">
        <div>
          <span class="the-trang-thai" [style.background]="mau()">{{ nv()!.tenTrangThai }}</span>
          <h1>{{ nv()!.title }}</h1>
        </div>
        <button class="phu-nhat" (click)="quayLai()">← Quay lại</button>
      </div>

      @if (loi()) {
        <div class="bao-loi">{{ loi() }}</div>
      }
      @if (thanhCong()) {
        <div class="bao-ok">{{ thanhCong() }}</div>
      }

      <div class="hai-cot">
        <div class="trai">
          <section class="the">
            <h2>Thông tin</h2>
            @if (nv()!.description) {
              <p class="mo-ta">{{ nv()!.description }}</p>
            }
            <dl>
              <dt>Người giao</dt><dd>{{ nv()!.tenNguoiTao }}</dd>
              <dt>Người thực hiện</dt>
              <dd>{{ nv()!.tenNguoiThucHien ?? '— chưa giao' }}</dd>
              <dt>Phòng thực thi</dt>
              <dd>
                {{ nv()!.tenPhongBan ?? '— chưa xác định' }}{{ nv()!.tenNhom ? ' · ' + nv()!.tenNhom : '' }}
              </dd>
              <dt>Mức ưu tiên</dt><dd>{{ nv()!.tenUuTien }}</dd>
              <dt>Hạn hoàn thành</dt>
              <dd [class.qua-han]="nv()!.quaHan">
                {{ nv()!.dueDate ? (nv()!.dueDate | date: 'dd/MM/yyyy') : '— chưa đặt' }}
              </dd>
            </dl>
          </section>

          <!-- ------------------------------ hành động theo trạng thái -->
          <section class="the">
            <h2>Hành động</h2>

            <!-- Nhiệm vụ đã dừng: nói ngay vì sao và ai quyết định, đặt trên mọi thao tác
                 khác để người thực hiện không mất công tìm nút rồi mới biết là bị dừng. -->
            @if (daDung()) {
              <div class="bao-dung" [class.huy]="nv()!.statusCode === 'DA_HUY'">
                <strong>
                  {{ nv()!.statusCode === 'DA_HUY' ? 'Nhiệm vụ đã huỷ' : 'Nhiệm vụ đang tạm dừng' }}
                </strong>
                <p class="ly-do">{{ nv()!.lyDoDung }}</p>
                <p class="boi">
                  {{ nv()!.tenNguoiDung }} · {{ nv()!.dungLuc | date: 'dd/MM/yyyy HH:mm' }}
                  @if (nv()!.statusCode === 'TAM_DUNG') {
                    · có thể mở lại để làm tiếp
                  } @else {
                    · không mở lại được
                  }
                </p>
              </div>
            }

            <!-- Luồng trình duyệt: mỗi chặng một hộp nói rõ đang ở đâu, chờ ai, vì sao nút
                 biến mất. Dùng lại khung .bao-dung, chỉ đổi màu. -->
            @if (nv()!.statusCode === 'HOAN_THANH') {
              <div class="bao-dung xong">
                <strong>Nhiệm vụ đã hoàn thành</strong>
                @if (baoCaoDaDuyet(); as bc) {
                  <p class="boi">
                    {{ bc.tenNguoiDuyet }} xác nhận · {{ bc.reviewedAt | date: 'dd/MM/yyyy HH:mm' }}
                  </p>
                }
              </div>
            }
            @if (laNguoiThucHien() && nv()!.statusCode === 'CHO_XAC_NHAN') {
              <div class="bao-dung cho">
                @if (laGoc()) {
                  <strong>Đã trình cấp trên duyệt</strong>
                  <p class="ly-do">Đang chờ {{ nv()!.tenNguoiTao }} xác nhận.</p>
                } @else {
                  <!-- Việc con: người giao trực tiếp không duyệt, họ gộp vào bản tổng hợp rồi
                       trình tiếp; người duyệt gốc xác nhận cả nhánh một lần. -->
                  <strong>Đã trình lên {{ nv()!.tenNguoiTao }}</strong>
                  <p class="ly-do">
                    {{ nv()!.tenNguoiTao }} tổng hợp cùng các phần việc khác rồi trình lên
                    {{ nv()!.tenNguoiDuyet }} duyệt cả nhánh.
                  </p>
                }
                <p class="boi">
                  Trong lúc chờ, nhiệm vụ bị khoá: không báo cáo tiến độ, không thêm hay gỡ tệp.
                  Bị trả lại thì nhiệm vụ mở lại.
                </p>
              </div>
            }
            @if (laNguoiThucHien() && nv()!.statusCode === 'YEU_CAU_BO_SUNG') {
              <div class="bao-dung">
                <strong>{{ baoCaoBiTraLai()?.tenNguoiDuyet ?? 'Cấp trên' }} yêu cầu bổ sung</strong>
                @if (baoCaoBiTraLai(); as bc) {
                  <p class="ly-do">{{ bc.reviewNote }}</p>
                  <p class="boi">
                    {{ bc.tenNguoiDuyet }} · {{ bc.reviewedAt | date: 'dd/MM/yyyy HH:mm' }}
                  </p>
                }
                <p class="boi">
                  {{ nv()!.laTongHop
                    ? 'Mở phần việc cần sửa ở khối Chuỗi giao việc để trả lại cho cấp dưới, hoặc giao thêm việc mới; mọi phần việc đã trình lại thì xác nhận tổng hợp và trình lại.'
                    : 'Sửa xong thì báo cáo tiến độ lại — đạt 100% sẽ trình lại được.' }}
                </p>
              </div>
            }

            @if (coTheGiao()) {
              <div class="hanh-dong">
                <select [(ngModel)]="nguoiNhanId">
                  <option [ngValue]="null">— Chọn người thực hiện —</option>
                  @for (n of nhanVien(); track n.id) {
                    <option [ngValue]="n.id">
                      {{ n.fullName }}{{ n.jobTitle ? ' — ' + n.jobTitle : '' }}
                    </option>
                  }
                </select>
                <button (click)="giao()" [disabled]="!nguoiNhanId">Giao nhiệm vụ</button>
              </div>
            }

            <!-- Đã giao nhưng người nhận chưa bấm Tiếp nhận: backend vẫn cho đổi người.
                 Phải nói rõ đây là ĐỔI người, không thì người giao tưởng thao tác lúc nãy
                 chưa ăn và bấm giao lại lần nữa. -->
            @if (coTheDoiNguoi()) {
              <p class="mo">
                Đã giao cho <strong>{{ nv()!.tenNguoiThucHien }}</strong> — chưa tiếp nhận.
                Còn đổi được người cho tới khi họ bấm Tiếp nhận.
              </p>
              <div class="hanh-dong">
                <select [(ngModel)]="nguoiNhanId">
                  <option [ngValue]="null">— Giữ nguyên người hiện tại —</option>
                  @for (n of nguoiCoTheDoiSang(); track n.id) {
                    <option [ngValue]="n.id">
                      {{ n.fullName }}{{ n.jobTitle ? ' — ' + n.jobTitle : '' }}
                    </option>
                  }
                </select>
                <button class="phu-nhat" (click)="giao()" [disabled]="!nguoiNhanId">
                  Đổi người thực hiện
                </button>
              </div>
            }

            @if (coTheTiepNhan()) {
              <div class="nhom-nut">
                <button class="nut-chinh" (click)="tiepNhan()">Nhận nhiệm vụ</button>
                <!-- Chỉ hiện với người còn có cấp dưới để giao. Nhân viên cấp thấp nhất
                     thì không có nút này. -->
                @if (coTheGiaoTiepXuong()) {
                  <button [class.dang-mo]="khungMo() === 'giao-tiep'"
                          (click)="moKhungGiaoTiep()">
                    Nhận và giao cho cấp dưới
                  </button>
                }
              </div>
            }

            <!-- Giao tiếp xuống: chép sẵn tiêu đề và mô tả của nhiệm vụ gốc, để người giao
                 không phải nhớ lại nội dung rồi gõ lại từ đầu. -->
            @if (khungMo() === 'giao-tiep') {
              <div class="hanh-dong doc khung">
                <p class="nhac">
                  Tạo một nhiệm vụ con giao xuống cấp dưới. Nhiệm vụ này vẫn thuộc trách
                  nhiệm của bạn, nhưng từ đây bạn <strong>không tự báo tiến độ</strong> nữa: tiến
                  độ tổng hợp từ các nhiệm vụ con. Cấp dưới làm xong thì trình lên bạn; đủ hết thì
                  bạn xác nhận tổng hợp và trình lên. <strong>{{ nv()!.tenNguoiDuyet }}</strong>
                  duyệt và chấm điểm cả nhánh.
                </p>

                <label>
                  Tiêu đề <span class="bat-buoc">*</span>
                  <input [(ngModel)]="gtTieuDe" maxlength="200" />
                </label>

                <label>
                  Mô tả
                  <textarea [(ngModel)]="gtMoTa" rows="3"></textarea>
                </label>

                <div class="hang-3">
                  <label>
                    Người thực hiện <span class="bat-buoc">*</span>
                    <select [(ngModel)]="gtNguoiNhanId">
                      <option [ngValue]="null">— Chọn người —</option>
                      @for (n of nhanVien(); track n.id) {
                        <option [ngValue]="n.id">
                          {{ n.fullName }}{{ n.jobTitle ? ' — ' + n.jobTitle : '' }}
                        </option>
                      }
                    </select>
                  </label>
                  <label>
                    Mức ưu tiên
                    <select [(ngModel)]="gtUuTien">
                      <option value="LOW">Thấp</option>
                      <option value="MEDIUM">Trung bình</option>
                      <option value="HIGH">Cao</option>
                    </select>
                  </label>
                  <label>
                    Hạn hoàn thành
                    <input type="date" [(ngModel)]="gtHan" />
                  </label>
                </div>

                <!-- Gợi ý ngay tại chỗ. Phòng đã do nhiệm vụ cha quyết định nên AI bỏ hẳn
                     bước đoán phòng, chấm thẳng từng người trong phạm vi giao việc của mình. -->
                <div class="hang-goi-y">
                  <button class="phu-nhat" [disabled]="dangGoiY() || !gtTieuDe.trim()"
                          (click)="xinGoiY()">
                    {{ dangGoiY() ? 'Đang tính…' : 'Gợi ý người phù hợp' }}
                  </button>
                  @if (goiY(); as kq) {
                    <small>
                      {{ kq.phuongPhap }} · xét {{ kq.soUngVienDaXet }} người · {{ kq.thoiGianMs }}ms
                    </small>
                  }
                </div>

                @if (goiY(); as kq) {
                  @if (kq.phamViMoTa) {
                    <p class="pham-vi">{{ kq.phamViMoTa }}</p>
                  }

                  @for (c of kq.canhBao; track c) {
                    <div class="canh-bao-ai">{{ c }}</div>
                  }

                  @if (kq.kyNangYeuCau.length) {
                    <div class="ky-nang">
                      <span class="nho mo">Kỹ năng cần:</span>
                      @for (k of kq.kyNangYeuCau; track k.skillId) {
                        <span class="chip">{{ k.ten }}</span>
                      }
                    </div>
                  }

                  <div class="ds-ung-vien">
                    @for (uv of kq.ungVien; track uv.userId) {
                      <button class="the-ung-vien" [class.duoc-chon]="gtNguoiNhanId === uv.userId"
                              [title]="uv.lyDo.join('\n')" (click)="chonUngVien(uv)">
                        <span class="hang-so">{{ uv.thuHang }}</span>
                        <span class="khoi-ten">
                          <strong>{{ uv.fullName }}</strong>
                          <small>{{ uv.chucDanh }}{{ uv.tenNhom ? ' · ' + uv.tenNhom : '' }}</small>
                          <small class="ly-do-goi">{{ uv.lyDo[0] }}</small>
                        </span>
                        <span class="diem-uv">{{ (uv.diem * 100).toFixed(0) }}</span>
                      </button>
                    }
                  </div>

                  <p class="nho mo">AI chỉ đề xuất. Quyết định giao việc vẫn thuộc về bạn.</p>
                }

                <div class="hang">
                  <button class="phu-nhat" (click)="dongKhung()">Huỷ bỏ</button>
                  <button class="nut-chinh" [disabled]="!gtNguoiNhanId" (click)="giaoTiepXuong()">
                    {{ nv()!.statusCode === 'DA_GIAO' ? 'Nhận và giao xuống' : 'Giao xuống' }}
                  </button>
                </div>
              </div>
            }

            <!-- Việc của người thực hiện. Tự làm: báo cáo tiến độ, đạt 100% thì trình. Đã giao
                 xuống cấp dưới: KHÔNG tự báo nữa — tiến độ tổng hợp từ việc con; cấp dưới trình
                 lên, đủ hết thì người nhận xác nhận tổng hợp (trình chính việc này lên). Cấp giữa
                 không duyệt; người tạo nhiệm vụ gốc duyệt cả nhánh. Luật thật ở backend
                 (XuLyNhiemVuService, TienDoTongHop). -->
            @if (dangLamViec()) {
              @if (nv()!.laTongHop) {
                <p class="mo">
                  Đã giao xuống cấp dưới — tiến độ tổng hợp tự động từ {{ nv()!.soViecCon }} nhiệm
                  vụ con: <strong>{{ nv()!.tienDoPhanTram ?? 0 }}%</strong>,
                  {{ nv()!.soViecConDaTrinh ?? 0 }}/{{ nv()!.soViecCon }} đã trình lên bạn.
                </p>
              }
              <div class="nhom-nut">
                @if (coTheCapNhatTienDo()) {
                  <button [class.dang-mo]="khungMo() === 'tien-do'" (click)="moKhung('tien-do')">
                    Báo cáo tiến độ
                  </button>
                }
                @if (coTheGiaoTiepXuong()) {
                  <button [class.dang-mo]="khungMo() === 'giao-tiep'" (click)="moKhungGiaoTiep()">
                    {{ nv()!.laTongHop ? 'Giao thêm cho cấp dưới' : 'Giao cho cấp dưới' }}
                  </button>
                }
                @if (hienNutTrinh()) {
                  <button class="nut-chinh" [class.dang-mo]="khungMo() === 'trinh-duyet'"
                          [disabled]="!coTheTrinhDuyet()" (click)="moKhung('trinh-duyet')">
                    {{ nv()!.laTongHop ? 'Xác nhận tổng hợp & trình lên' : 'Trình cấp trên duyệt' }}
                  </button>
                }
              </div>
              @if (nv()!.laTongHop) {
                @if (!coTheTrinhDuyet()) {
                  <p class="mo nho">
                    Còn {{ nhiemVuConChuaTrinh().length }} nhiệm vụ con chưa trình lên (khối Chuỗi
                    giao việc). Cấp dưới trình đủ thì bấm được Xác nhận tổng hợp.
                  </p>
                }
              } @else if (nv()!.statusCode === 'DANG_THUC_HIEN' && !daDu100()) {
                <p class="mo nho">
                  Tiến độ hiện tại {{ nv()!.tienDoPhanTram ?? 0 }}%. Báo cáo đạt 100% thì hiện
                  nút Trình cấp trên duyệt.
                </p>
              }
            }

            @if (coTheCapNhatTienDo() && khungMo() === 'tien-do') {
              <div class="hanh-dong doc khung">
                <label>
                  Tiến độ: {{ phanTram }}%
                  <input type="range" min="0" max="100" [(ngModel)]="phanTram" />
                </label>
                <textarea
                  [(ngModel)]="noiDungTienDo"
                  rows="2"
                  placeholder="Mô tả công việc đã làm…"
                ></textarea>
                <p class="mo nho">
                  Mỗi lần báo cáo thêm một dòng vào lịch sử, số mới nhất là tiến độ hiện tại.
                </p>
                <div class="hang">
                  <button class="phu-nhat" (click)="dongKhung()">Huỷ</button>
                  <button class="nut-chinh" (click)="capNhatTienDo()">Gửi báo cáo tiến độ</button>
                </div>
              </div>
            }

            @if (coTheTrinhDuyet() && khungMo() === 'trinh-duyet') {
              <div class="hanh-dong doc khung">
                @if (nv()!.laTongHop) {
                  <p class="nhac">
                    Xác nhận các phần việc cấp dưới đã trình là đủ, và trình bản tổng hợp lên
                    <strong>{{ nv()!.tenNguoiTao }}</strong>. Từ lúc trình, nhiệm vụ này và mọi phần
                    việc bên dưới bị khoá cho tới khi cấp trên xử lý.
                    @if (nv()!.tenNguoiTao !== nv()!.tenNguoiDuyet) {
                      {{ nv()!.tenNguoiTao }} tổng hợp tiếp rồi trình lên
                      {{ nv()!.tenNguoiDuyet }} duyệt cả nhánh.
                    } @else {
                      {{ nv()!.tenNguoiDuyet }} đọc từng phần việc và chấm điểm từng người.
                    }
                  </p>
                } @else {
                  <p class="nhac">
                    Trình kết quả lên <strong>{{ nv()!.tenNguoiTao }}</strong>. Từ lúc trình,
                    nhiệm vụ bị khoá cho tới khi cấp trên xử lý — kiểm lại tệp đính kèm trước khi
                    bấm.
                  </p>
                }
                <textarea
                  [(ngModel)]="noiDungBaoCao"
                  rows="3"
                  [placeholder]="nv()!.laTongHop
                    ? 'Tổng hợp kết quả: các phần việc đã làm gì, còn lưu ý gì…'
                    : 'Tóm tắt kết quả: đã làm gì, kiểm chứng thế nào…'"
                ></textarea>
                <div class="hang">
                  <button class="phu-nhat" (click)="dongKhung()">Huỷ</button>
                  <button class="nut-chinh" [disabled]="!noiDungBaoCao.trim()" (click)="trinhDuyet()">
                    {{ nv()!.laTongHop ? 'Xác nhận tổng hợp và trình lên' : 'Xác nhận trình duyệt' }}
                  </button>
                </div>
              </div>
            }

            <!-- Người duyệt gốc: xác nhận một lần cho cả nhánh, chấm điểm từng người. Khớp
                 XuLyNhiemVuService.DuyetBaoCaoAsync. -->
            @if (coTheDuyet()) {
              <div class="hanh-dong doc">
                <p class="mo">
                  {{ nv()!.tenNguoiThucHien }} đã trình {{ nv()!.laTongHop ? 'bản tổng hợp' : 'kết quả' }},
                  chờ bạn duyệt:
                </p>
                @if (baoCaoDangCho(); as bc) {
                  <blockquote class="trich-bc">
                    {{ bc.content }}
                    <small>
                      {{ bc.createdAt | date: 'dd/MM/yyyy HH:mm' }} · tiến độ {{ nv()!.tienDoPhanTram ?? 0 }}%
                    </small>
                  </blockquote>
                }
                <!-- Cùng luật với lúc trình. Chỉ còn gặp ở việc đã trình từ trước khi có luật. -->
                @if (lyDoChuaXacNhanDuoc(); as lyDo) {
                  <div class="bao-dung">
                    <strong>Chưa xác nhận hoàn thành được</strong>
                    <p class="ly-do">{{ lyDo }}.</p>
                    <p class="boi">Chọn Yêu cầu bổ sung để trả việc về.</p>
                  </div>
                }
                <textarea
                  [(ngModel)]="yKien"
                  rows="2"
                  placeholder="Ý kiến (bắt buộc khi yêu cầu bổ sung)…"
                ></textarea>

                <!-- Chấm điểm từng người: người nhận nhiệm vụ gốc, rồi từng phần việc đang chờ bên
                     dưới. Điểm này là dữ liệu AI dùng để đánh giá hiệu suất từng người. -->
                <div class="ds-cham">
                  <div class="dong-cham">
                    <span class="ai-cham">
                      <strong>{{ nv()!.tenNguoiThucHien }}</strong>
                      <small>{{ nv()!.laTongHop ? 'tổng hợp' : 'thực hiện' }} · #{{ nv()!.id }}</small>
                    </span>
                    <select [(ngModel)]="diemChatLuong" title="Chất lượng">
                      <option [ngValue]="null">Chất lượng</option>
                      @for (d of thangDiem; track d) {
                        <option [ngValue]="d">CL {{ d }}/5</option>
                      }
                    </select>
                    <select [(ngModel)]="diemHoanThanh" title="Mức hoàn thành">
                      <option [ngValue]="null">Hoàn thành</option>
                      @for (d of thangDiem; track d) {
                        <option [ngValue]="d">HT {{ d }}/5</option>
                      }
                    </select>
                  </div>
                  @for (pv of phanViecChoCham(); track pv.taskId) {
                    <div class="dong-cham" [style.padding-left.px]="pv.cap * 16">
                      <span class="ai-cham">
                        <strong>{{ pv.tenNguoiThucHien ?? 'chưa giao' }}</strong>
                        <small>
                          <a (click)="moNhiemVu(pv.taskId)">#{{ pv.taskId }} {{ pv.title }}</a>
                          {{ pv.laTongHop ? ' · tổng hợp' : '' }}
                        </small>
                        @if (pv.noiDungBaoCao) {
                          <small class="trich-con">“{{ pv.noiDungBaoCao }}”</small>
                        }
                      </span>
                      <select [(ngModel)]="diemCon[pv.taskId].cl" title="Chất lượng">
                        <option [ngValue]="null">Chất lượng</option>
                        @for (d of thangDiem; track d) {
                          <option [ngValue]="d">CL {{ d }}/5</option>
                        }
                      </select>
                      <select [(ngModel)]="diemCon[pv.taskId].ht" title="Mức hoàn thành">
                        <option [ngValue]="null">Hoàn thành</option>
                        @for (d of thangDiem; track d) {
                          <option [ngValue]="d">HT {{ d }}/5</option>
                        }
                      </select>
                    </div>
                  }
                </div>
                <small class="mo">
                  Chất lượng bắt buộc cho từng người khi xác nhận — AI dùng điểm này để đánh giá hiệu
                  suất người thực hiện.
                </small>
                <div class="hang">
                  <button class="nut-dat" [disabled]="!!lyDoChuaXacNhanDuoc()" (click)="duyet(true)">
                    ✓ {{ phanViecChoCham().length ? 'Xác nhận hoàn thành cả nhánh' : 'Xác nhận hoàn thành' }}
                  </button>
                  <button class="nut-tu-choi" (click)="duyet(false)">✕ Yêu cầu bổ sung</button>
                </div>
              </div>
            }

            <!-- Cấp giữa nhận phần việc cấp dưới trình lên: KHÔNG duyệt, chỉ xem lại và trả lại
                 nếu chưa đạt. Đạt thì để đó, gộp vào bản tổng hợp ở việc cha. -->
            @if (coTheTraLai()) {
              <div class="hanh-dong doc">
                <p class="mo">{{ nv()!.tenNguoiThucHien }} đã trình phần việc này lên bạn:</p>
                @if (baoCaoDangCho(); as bc) {
                  <blockquote class="trich-bc">
                    {{ bc.content }}
                    <small>
                      {{ bc.createdAt | date: 'dd/MM/yyyy HH:mm' }} · tiến độ {{ nv()!.tienDoPhanTram ?? 0 }}%
                    </small>
                  </blockquote>
                }
                <p class="mo nho">
                  Bạn không duyệt phần việc này. Đạt thì không cần làm gì: khi mọi phần việc đã trình
                  lên, bạn xác nhận tổng hợp ở nhiệm vụ cha
                  <a (click)="moNhiemVu(nv()!.parentTaskId!)">#{{ nv()!.parentTaskId }}</a> và trình
                  lên — {{ nv()!.tenNguoiDuyet }} duyệt và chấm điểm cả nhánh. Chưa đạt thì trả lại kèm
                  ý kiến.
                </p>
                @if (lyDoKhoaTraLai(); as khoa) {
                  <p class="mo nho">{{ khoa }}</p>
                } @else {
                  <textarea
                    [(ngModel)]="yKien"
                    rows="2"
                    placeholder="Cần bổ sung gì? (bắt buộc khi trả lại)…"
                  ></textarea>
                  <div class="hang">
                    <button class="nut-tu-choi" (click)="traLai()">✕ Trả lại, yêu cầu bổ sung</button>
                  </div>
                }
              </div>
            }

            <!-- Người tạo: sửa, xoá, dừng, huỷ hoặc mở lại. Tách khỏi nhóm nút của người
                 thực hiện bằng một đường kẻ, vì đây là thao tác của người quản lý. -->
            @if (coTheDungHoacHuy() || coTheMoLai() || coTheSua() || coTheXoa()) {
              <div class="nut-quan-ly">
                @if (coTheMoLai()) {
                  <button class="nut-mo-lai" (click)="moLai()">Mở lại nhiệm vụ</button>
                }
                @if (coTheSua()) {
                  <button [class.dang-mo]="khungMo() === 'sua'" (click)="moKhungSua()">
                    Sửa nhiệm vụ
                  </button>
                }
                @if (coTheXoa()) {
                  <button class="nut-huy" [class.dang-mo]="khungMo() === 'xoa'"
                          (click)="moKhung('xoa')">
                    Xoá nhiệm vụ
                  </button>
                }
                @if (coTheDungHoacHuy()) {
                  <button [class.dang-mo]="khungMo() === 'tam-dung'" (click)="moKhung('tam-dung')">
                    Tạm dừng
                  </button>
                  <button class="nut-huy" [class.dang-mo]="khungMo() === 'huy'"
                          (click)="moKhung('huy')">
                    Huỷ nhiệm vụ
                  </button>
                }
              </div>
            }

            <!-- Sửa nội dung nhiệm vụ. Backend chỉ cho sửa khi còn Mới tạo hoặc Đã giao;
                 giao diện ẩn nút ở các trạng thái khác cho khớp, nhưng vẫn hiện lỗi nếu
                 backend từ chối — quy tắc thật nằm ở backend, đây chỉ là lớp che. -->
            @if (khungMo() === 'sua') {
              <div class="hanh-dong doc khung">
                <p class="nhac">
                  Chỉ sửa được khi nhiệm vụ còn <strong>Mới tạo</strong> hoặc <strong>Đã giao</strong>.
                  Từ <strong>Đang thực hiện</strong> trở đi thì không, vì người thực hiện đã bỏ công
                  theo yêu cầu cũ — muốn đổi thì trao đổi rồi tạo nhiệm vụ mới.
                </p>

                <label>
                  Tiêu đề <span class="bat-buoc">*</span>
                  <input [(ngModel)]="sTieuDe" maxlength="200" />
                </label>

                <label>
                  Mô tả
                  <textarea [(ngModel)]="sMoTa" rows="3"></textarea>
                </label>

                <div class="hang-3">
                  <label>
                    Mức ưu tiên
                    <select [(ngModel)]="sUuTien">
                      <option value="LOW">Thấp</option>
                      <option value="MEDIUM">Trung bình</option>
                      <option value="HIGH">Cao</option>
                    </select>
                  </label>
                  <label>
                    Ngày bắt đầu
                    <input type="date" [(ngModel)]="sBatDau" />
                  </label>
                  <label>
                    Hạn hoàn thành
                    <input type="date" [(ngModel)]="sHan" />
                  </label>
                </div>

                <div class="hang">
                  <button class="phu-nhat" (click)="dongKhung()">Huỷ bỏ</button>
                  <button class="nut-chinh" [disabled]="!sTieuDe.trim()" (click)="luuSua()">
                    Lưu thay đổi
                  </button>
                </div>
              </div>
            }

            <!-- Xoá hẳn. Hỏi lại trước vì thao tác không lùi được. -->
            @if (khungMo() === 'xoa') {
              <div class="hanh-dong doc khung">
                <div class="canh-bao-con">
                  <p>
                    Xoá hẳn nhiệm vụ <strong>#{{ nv()!.id }} {{ nv()!.title }}</strong>?
                    Thao tác này <strong>không lùi lại được</strong>.
                  </p>
                  <p class="nho mo">
                    Chỉ xoá được khi nhiệm vụ còn <strong>Mới tạo</strong> và chưa phát sinh tiến
                    độ, báo cáo hay tệp đính kèm. Đã có rồi mà xoá là làm mất lịch sử làm việc của
                    người thực hiện — lúc đó hãy dùng <strong>Huỷ nhiệm vụ</strong> thay vì xoá.
                  </p>
                </div>

                <div class="hang">
                  <button class="phu-nhat" (click)="dongKhung()">Huỷ bỏ</button>
                  <button class="nut-huy-xac-nhan" (click)="xoaNhiemVu()">Xác nhận xoá hẳn</button>
                </div>
              </div>
            }

            @if (khungMo() === 'tam-dung' || khungMo() === 'huy') {
              <div class="hanh-dong doc khung">
                <label>
                  Lý do {{ khungMo() === 'huy' ? 'huỷ' : 'tạm dừng' }}
                  <span class="bat-buoc">*</span>
                  <textarea [(ngModel)]="lyDoDung" rows="2"
                            placeholder="Vì sao dừng nhiệm vụ này?"></textarea>
                </label>

                @if (nhiemVuConDangChay().length > 0) {
                  <div class="canh-bao-con">
                    <p>Nhiệm vụ này có <strong>{{ nhiemVuConDangChay().length }}</strong> nhiệm vụ
                      con đang thực hiện:</p>
                    <ul>
                      @for (c of nhiemVuConDangChay(); track c.id) {
                        <li>#{{ c.id }} {{ c.title }} — {{ c.tenNguoiThucHien ?? 'chưa giao' }}</li>
                      }
                    </ul>
                    <label class="o-tick">
                      <input type="checkbox" [(ngModel)]="kemNhiemVuCon" />
                      Dừng theo cả các nhiệm vụ con
                    </label>
                  </div>
                }

                <div class="hang">
                  <button class="phu-nhat" (click)="dongKhung()">Huỷ bỏ</button>
                  @if (khungMo() === 'huy') {
                    <button class="nut-huy-xac-nhan" (click)="huy()">Xác nhận huỷ hẳn</button>
                  } @else {
                    <button class="nut-chinh" (click)="tamDung()">Xác nhận tạm dừng</button>
                  }
                </div>
              </div>
            }

            @if (!coTheGiao() && !coTheDoiNguoi() && !coTheTiepNhan() && !dangLamViec()
                 && !coTheDuyet() && !coTheTraLai() && !coTheDungHoacHuy() && !coTheMoLai()
                 && nv()!.statusCode !== 'HOAN_THANH'
                 && !(laNguoiThucHien() && nv()!.statusCode === 'CHO_XAC_NHAN')) {
              <p class="mo">Hiện không có hành động nào dành cho bạn ở trạng thái này.</p>
            }
          </section>
        </div>

        <div class="phai">
          @if (nv()!.parentTaskId || nv()!.nhiemVuCon.length) {
            <section class="the">
              <h2>Chuỗi giao việc</h2>
              @if (nv()!.laTongHop) {
                <p class="mo nho">
                  Tiến độ tổng hợp {{ nv()!.tienDoPhanTram ?? 0 }}% — trung bình các nhiệm vụ con;
                  việc đã hoàn thành tính 100%, việc đã huỷ không tính.
                </p>
              }
              @if (nv()!.parentTaskId) {
                <div class="muc-cha" (click)="moNhiemVu(nv()!.parentTaskId!)">
                  <span class="nhan-cap">Nhiệm vụ cha</span>
                  <span>#{{ nv()!.parentTaskId }} {{ nv()!.tieuDeNhiemVuCha }}</span>
                </div>
              }
              @for (c of nv()!.nhiemVuCon; track c.id) {
                <div class="muc-con" (click)="moNhiemVu(c.id)">
                  <span class="nhan" [style.color]="mauTrangThaiCon(c.statusCode)"
                        [style.background]="mauTrangThaiCon(c.statusCode) + '18'">
                    {{ c.tenTrangThai }}
                  </span>
                  <!-- Dòng người thực hiện nằm TRONG khối tiêu đề, xuống hàng riêng: để nó đứng
                       ngang hàng thì nó giữ nguyên bề rộng và ép tiêu đề thành mỗi chữ một dòng. -->
                  <span class="ten-con">
                    #{{ c.id }} {{ c.title }}
                    <small>
                      {{ c.tenNguoiThucHien ?? 'chưa giao' }}
                      @if (c.statusCode !== 'DA_HUY') { · {{ c.tienDoPhanTram ?? 0 }}% }
                      @if (c.statusCode === 'CHO_XAC_NHAN' && laNguoiThucHien()) {
                        · <strong>đã trình lên bạn</strong>
                      }
                    </small>
                    @if (c.noiDungBaoCao) {
                      <small class="trich-con">{{ c.trangThaiBaoCao === 'TU_CHOI' ? 'Bản trình bị trả lại' : 'Đã trình' }} {{ c.baoCaoLuc | date: 'dd/MM HH:mm' }}: “{{ c.noiDungBaoCao }}”</small>
                    }
                  </span>
                </div>
              }
            </section>
          }

          <section class="the">
            <h2>Tệp đính kèm ({{ nv()!.tepDinhKem.length }})</h2>

            @if (nv()!.tepDinhKem.length === 0) {
              <p class="mo">Chưa có tệp nào.</p>
            } @else {
              @for (t of nv()!.tepDinhKem; track t.id) {
                <div class="muc-tep">
                  <span class="khoi-tep">
                    <strong>{{ t.fileName }}</strong>
                    <small>
                      {{ coChu(t.fileSize) }}
                      @if (t.tenNguoiTaiLen) { · {{ t.tenNguoiTaiLen }} }
                      @if (t.uploadedAt) { · {{ t.uploadedAt | date: 'dd/MM/yyyy' }} }
                    </small>
                  </span>
                  <button class="phu-nhat nut-tep" [disabled]="dangTaiTep()"
                          (click)="taiVeTep(t)">Tải về</button>
                  @if (coTheGoTep(t)) {
                    <button class="nut-huy nut-tep" (click)="goTep(t)">Gỡ</button>
                  }
                </div>
              }
            }

            <!-- Tải lên: ai mở được nhiệm vụ thì tải lên được, nhưng chỉ khi nhiệm vụ còn mở để
                 làm việc. Khớp TepDinhKemService.LyDoKhoaTep. -->
            @if (lyDoKhoaTep(); as khoa) {
              <p class="mo nho">{{ khoa }}</p>
            } @else {
              <div class="hang-tai-tep">
                <input type="file" #oTep (change)="chonTep($event)" [disabled]="dangTaiTep()" />
                <button class="nut-chinh nut-tep" [disabled]="!tepDaChon || dangTaiTep()"
                        (click)="taiLenTep(oTep)">
                  {{ dangTaiTep() ? 'Đang tải…' : 'Tải lên' }}
                </button>
              </div>
              <p class="mo nho">Tối đa 10 MB mỗi tệp.</p>
            }
          </section>

          <section class="the">
            <h2>Lịch sử tiến độ ({{ nv()!.lichSuTienDo.length }})</h2>
            @if (nv()!.laTongHop && nv()!.lichSuTienDo.length > 0) {
              <p class="mo nho">
                Đây là các lần tự báo trước khi giao xuống cấp dưới — không còn tính. Tiến độ hiện
                tại là số tổng hợp từ các nhiệm vụ con.
              </p>
            }
            @if (nv()!.lichSuTienDo.length === 0) {
              <p class="mo">Chưa có cập nhật nào.</p>
            } @else {
              @for (td of nv()!.lichSuTienDo; track td.id) {
                <div class="muc">
                  <div class="hang-muc">
                    <strong>{{ td.progressPercent }}%</strong>
                    <span class="mo">{{ td.tenNguoiCapNhat }}</span>
                    <span class="mo nho">{{ td.createdAt | date: 'dd/MM HH:mm' }}</span>
                  </div>
                  @if (td.content) {
                    <p>{{ td.content }}</p>
                  }
                </div>
              }
            }
          </section>

          <section class="the">
            <h2>Lịch sử trình duyệt ({{ nv()!.danhSachBaoCao.length }})</h2>
            @if (nv()!.danhSachBaoCao.length === 0) {
              <p class="mo">Chưa trình duyệt lần nào.</p>
            } @else {
              @for (bc of nv()!.danhSachBaoCao; track bc.id) {
                <div class="muc">
                  <div class="hang-muc">
                    <span class="nhan" [class.dat]="bc.reportStatus === 'DA_XAC_NHAN'"
                          [class.tu-choi]="bc.reportStatus === 'TU_CHOI'">
                      {{ bc.tenTrangThaiBaoCao }}
                    </span>
                    <span class="mo nho">{{ bc.createdAt | date: 'dd/MM HH:mm' }}</span>
                  </div>
                  <p>{{ bc.content }}</p>
                  @if (bc.qualityScore || bc.completionScore) {
                    <p class="diem-bc">
                      Chất lượng {{ bc.qualityScore ?? '—' }}/5 · Mức hoàn thành {{ bc.completionScore ?? '—' }}/5
                    </p>
                  }
                  @if (bc.reviewNote) {
                    <p class="y-kien">
                      <strong>{{ bc.tenNguoiDuyet }}:</strong> {{ bc.reviewNote }}
                    </p>
                  }
                </div>
              }
            }
          </section>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .dau-trang {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        margin-bottom: 20px;
        gap: 16px;
      }
      h1 {
        margin: 9px 0 0;
        font-size: 23px;
      }
      h2 {
        margin: 0 0 13px;
        font-size: 13px;
        font-weight: 600;
        letter-spacing: 0.03em;
        text-transform: uppercase;
        color: var(--chu-nhat);
      }
      .the-trang-thai {
        display: inline-flex;
        align-items: center;
        padding: 4px 12px;
        border-radius: 99px;
        font-size: 12px;
        font-weight: 600;
        color: #fff;
      }
      .hai-cot {
        display: grid;
        grid-template-columns: 1fr 400px;
        gap: 20px;
        align-items: start;
      }
      @media (max-width: 1040px) {
        .hai-cot {
          grid-template-columns: 1fr;
        }
      }
      .trai,
      .phai {
        display: grid;
        gap: 16px;
      }
      .the {
        padding: 20px;
      }
      .mo-ta {
        white-space: pre-wrap;
        line-height: 1.7;
        color: var(--chu-vua);
        margin: 0 0 18px;
      }

      /* Danh sach thuoc tinh: nhan xam nhat ben trai, gia tri dam ben phai. */
      dl {
        display: grid;
        grid-template-columns: 150px 1fr;
        gap: 10px 16px;
        margin: 0;
        font-size: 13.5px;
      }
      dt {
        color: var(--chu-nhat);
      }
      dd {
        margin: 0;
        color: var(--chu);
        font-weight: 500;
      }
      .qua-han {
        color: var(--do);
        font-weight: 600;
      }

      .hanh-dong {
        display: flex;
        gap: 10px;
        align-items: center;
        flex-wrap: wrap;
      }
      .hanh-dong.doc {
        display: grid;
        gap: 11px;
      }
      /* Hàng nút gập: mỗi nút một cột bằng nhau cho cân. */
      /* Bảng báo nhiệm vụ đã dừng. Vàng cho tạm dừng, xám cho huỷ hẳn — huỷ là
         chuyện đã xong, không cần màu cảnh báo. */
      .bao-dung {
        background: var(--cam-nhat);
        border: 1px solid #fde68a;
        border-left: 3px solid var(--cam);
        border-radius: var(--bo-nho);
        padding: 12px 14px;
        margin-bottom: 14px;
      }
      .bao-dung.huy {
        background: var(--nen-diu);
        border-color: var(--vien-dam);
        border-left-color: var(--chu-nhat);
      }
      .bao-dung strong {
        display: block;
        font-size: 13.5px;
        color: var(--chu);
        margin-bottom: 5px;
      }
      .bao-dung .ly-do {
        margin: 0 0 5px;
        font-size: 13px;
        color: var(--chu-vua);
        line-height: 1.6;
      }
      .bao-dung .boi {
        margin: 0;
        font-size: 11.5px;
        color: var(--chu-nhat);
      }
      .bao-dung.cho {
        background: var(--chinh-nhat);
        border-color: var(--chinh-vien);
        border-left-color: var(--chinh);
      }
      .bao-dung.xong {
        background: var(--xanh-nhat);
        border-color: #bbf7d0;
        border-left-color: var(--xanh);
      }
      .trich-bc {
        margin: 0 0 10px;
        padding: 8px 12px;
        border-left: 3px solid var(--vien-dam);
        background: var(--nen-diu);
        font-size: 13px;
        white-space: pre-line;
      }
      .trich-bc small {
        display: block;
        color: var(--chu-nhat);
      }

      /* Nút của người quản lý, tách khỏi nhóm nút người thực hiện bằng đường kẻ. */
      .nut-quan-ly {
        display: flex;
        gap: 10px;
        flex-wrap: wrap;
        border-top: 1px solid var(--vien);
        margin-top: 14px;
        padding-top: 14px;
      }
      .nut-huy {
        color: var(--do);
        border-color: #fca5a5;
      }
      .nut-huy:hover:not(:disabled) {
        background: var(--do-nhat);
        border-color: var(--do);
      }
      .nut-huy-xac-nhan {
        background: var(--do);
        border-color: var(--do);
        color: #fff;
        font-weight: 600;
      }
      .nut-huy-xac-nhan:hover:not(:disabled) {
        background: #b91c1c;
        border-color: #b91c1c;
      }
      .nut-mo-lai {
        background: var(--xanh);
        border-color: var(--xanh);
        color: #fff;
        font-weight: 600;
      }
      .nut-mo-lai:hover:not(:disabled) {
        background: #15803d;
        border-color: #15803d;
      }

      /* Danh sách nhiệm vụ con sẽ bị ảnh hưởng, hiện ngay trong khung xác nhận. */
      .canh-bao-con {
        background: var(--mat);
        border: 1px solid var(--vien);
        border-radius: var(--bo-nho);
        padding: 11px 13px;
        font-size: 12.5px;
      }
      .canh-bao-con p {
        margin: 0 0 6px;
        color: var(--chu-vua);
      }
      .canh-bao-con ul {
        margin: 0 0 9px;
        padding-left: 18px;
        color: var(--chu-nhat);
        line-height: 1.7;
      }
      .canh-bao-con .o-tick {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 12.5px;
        font-weight: 550;
        cursor: pointer;
      }
      .canh-bao-con .o-tick input {
        width: 15px;
        height: 15px;
        accent-color: var(--chinh);
        cursor: pointer;
      }

      /* Chuỗi giao việc: cha ở trên có nền xanh nhạt, con ở dưới thụt vào. */
      .muc-cha,
      .muc-con {
        display: flex;
        align-items: center;
        gap: 9px;
        padding: 9px 11px;
        border-radius: var(--bo-nho);
        cursor: pointer;
        font-size: 12.5px;
        transition: background var(--chuyen);
      }
      .muc-cha {
        background: var(--chinh-nhat);
        border: 1px solid var(--chinh-vien);
        color: var(--chinh-dam);
        margin-bottom: 10px;
      }
      .muc-con {
        border: 1px solid var(--vien);
        margin-bottom: 7px;
        margin-left: 14px;
      }
      .muc-cha:hover,
      .muc-con:hover {
        background: var(--nen-diu);
      }
      .nhan-cap {
        font-size: 10.5px;
        font-weight: 700;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        flex: none;
      }
      .ten-con {
        flex: 1;
        color: var(--chu);
        min-width: 0;
      }
      .ten-con small {
        display: block;
      }

      .hang-3 {
        display: grid;
        grid-template-columns: 1.4fr 1fr 1fr;
        gap: 10px;
      }
      @media (max-width: 620px) {
        .hang-3 {
          grid-template-columns: 1fr;
        }
      }
      .hang-goi-y {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .hang-goi-y small {
        color: var(--chu-nhat);
        font-size: 11.5px;
      }
      .pham-vi {
        margin: 0;
        font-size: 12px;
        color: var(--chu-nhat);
        line-height: 1.55;
      }
      .canh-bao-ai {
        font-size: 12px;
        line-height: 1.55;
        color: #92400e;
        background: #fffbeb;
        border-left: 3px solid #f59e0b;
        border-radius: 0 var(--bo-nho) var(--bo-nho) 0;
        padding: 8px 11px;
      }
      .ky-nang {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }
      .chip {
        font-size: 11.5px;
        padding: 2px 8px;
        border-radius: 999px;
        background: var(--chinh-nhat);
        color: var(--chinh);
      }
      .ds-ung-vien {
        display: grid;
        gap: 6px;
      }
      /* Cả thẻ là một nút: bấm đâu cũng chọn được người đó, không phải nhắm vào chữ "Chọn". */
      .the-ung-vien {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        text-align: left;
        padding: 8px 10px;
        background: var(--nen);
        border: 1px solid var(--vien);
        border-radius: var(--bo-nho);
        cursor: pointer;
      }
      .the-ung-vien:hover {
        border-color: var(--chinh-vien);
      }
      .the-ung-vien.duoc-chon {
        border-color: var(--chinh);
        background: var(--chinh-nhat);
      }
      .hang-so {
        flex: none;
        width: 20px;
        height: 20px;
        display: grid;
        place-items: center;
        border-radius: 50%;
        background: var(--chinh);
        color: #fff;
        font-size: 11px;
        font-weight: 600;
      }
      .khoi-ten {
        flex: 1;
        min-width: 0;
        display: grid;
        gap: 1px;
      }
      .khoi-ten strong {
        font-size: 13px;
      }
      .khoi-ten small {
        font-size: 11.5px;
        color: var(--chu-nhat);
      }
      .ly-do-goi {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .diem-uv {
        flex: none;
        font-size: 15px;
        font-weight: 700;
        color: var(--chinh);
      }

      .muc-tep {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 0;
        border-bottom: 1px solid var(--vien);
      }
      .khoi-tep {
        flex: 1;
        min-width: 0;
        display: grid;
        gap: 1px;
      }
      .khoi-tep strong {
        font-size: 13px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .khoi-tep small {
        font-size: 11.5px;
        color: var(--chu-nhat);
      }
      .nut-tep {
        flex: none;
        padding: 4px 10px;
        font-size: 12px;
      }
      .hang-tai-tep {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-top: 12px;
      }
      .hang-tai-tep input[type='file'] {
        flex: 1;
        min-width: 0;
        font-size: 12px;
      }

      .nhac {
        margin: 0;
        font-size: 12.5px;
        color: var(--chu-nhat);
        line-height: 1.6;
        background: var(--chinh-nhat);
        border-left: 3px solid var(--chinh-vien);
        border-radius: 0 var(--bo-nho) var(--bo-nho) 0;
        padding: 9px 12px;
      }

      .nhom-nut {
        display: grid;
        grid-auto-flow: column;
        grid-auto-columns: 1fr;
        gap: 10px;
      }
      /* Nút của khung đang mở chìm xuống, để thấy rõ đang ở biểu mẫu nào. */
      .nhom-nut button.dang-mo {
        background: var(--nen);
        border-color: var(--vien-dam);
        color: var(--chu-vua);
        box-shadow: none;
      }
      /* Khung biểu mẫu vừa mở: lùi vào và có vạch dọc nối lên nút vừa bấm. */
      .khung {
        margin-top: 12px;
        padding: 14px;
        border: 1px solid var(--vien);
        border-radius: var(--bo-nho);
        background: var(--nen-diu);
      }
      .hang {
        display: flex;
        gap: 10px;
        align-items: flex-end;
      }
      .hang button {
        flex: 1;
      }
      input[type='range'] {
        width: 100%;
        accent-color: var(--chinh);
        cursor: pointer;
      }
      label {
        display: grid;
        gap: 7px;
        font-size: 13px;
        font-weight: 550;
        color: var(--chu-vua);
      }
      /* Chấm điểm từng người khi duyệt cả nhánh: mỗi dòng một người, thụt lề theo cấp. */
      .ds-cham {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin: 4px 0;
      }
      .dong-cham {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 7px 10px;
        border: 1px solid var(--vien);
        border-radius: var(--bo-nho);
        background: var(--mat);
      }
      .dong-cham select {
        width: auto;
        min-width: 104px;
        flex: none;
      }
      .ai-cham {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        font-size: 13px;
      }
      .ai-cham small {
        color: var(--chu-nhat);
        font-size: 11.5px;
      }
      .ai-cham a,
      .hanh-dong a {
        color: var(--chinh);
        cursor: pointer;
      }
      .trich-con {
        font-style: italic;
        white-space: pre-line;
      }
      .nut-dat {
        background: var(--xanh);
        border-color: var(--xanh);
        color: #fff;
        font-weight: 600;
      }
      .nut-dat:hover:not(:disabled) {
        background: #15803d;
        border-color: #15803d;
      }
      .nut-tu-choi {
        background: var(--mat);
        border-color: #fca5a5;
        color: var(--do);
        font-weight: 600;
      }
      .nut-tu-choi:hover:not(:disabled) {
        background: var(--do-nhat);
        border-color: var(--do);
      }

      /* Dong thoi gian: moi muc mot vach doc ben trai. */
      .muc {
        border-top: 1px solid var(--vien);
        padding: 13px 0 0 14px;
        margin-top: 13px;
        position: relative;
      }
      .muc::before {
        content: '';
        position: absolute;
        left: 0;
        top: 15px;
        bottom: 2px;
        width: 2px;
        border-radius: 99px;
        background: var(--vien);
      }
      .muc:first-of-type {
        border-top: 0;
        padding-top: 0;
        margin-top: 0;
      }
      .muc:first-of-type::before {
        top: 3px;
      }
      .hang-muc {
        display: flex;
        align-items: center;
        gap: 9px;
        flex-wrap: wrap;
        margin-bottom: 5px;
      }
      .hang-muc strong {
        color: var(--chinh);
        font-size: 14px;
        font-weight: 700;
      }
      .muc p {
        margin: 0;
        font-size: 13px;
        color: var(--chu-vua);
        line-height: 1.65;
      }
      .diem-bc {
        margin-top: 7px !important;
        font-size: 12.5px !important;
        color: var(--chu-nhat) !important;
        background: var(--nen-diu);
        border: 1px solid var(--vien);
        border-radius: var(--bo-nho);
        padding: 7px 11px;
      }
      .y-kien {
        margin-top: 7px !important;
        font-size: 12.5px !important;
        background: var(--chinh-nhat);
        border-left: 3px solid var(--chinh-vien);
        border-radius: 0 var(--bo-nho) var(--bo-nho) 0;
        padding: 8px 11px;
      }

      .nhan {
        background: var(--cam-nhat);
        color: #92400e;
        border: 1px solid #fde68a;
      }
      .nhan.dat {
        background: var(--xanh-nhat);
        color: #166534;
        border-color: #bbf7d0;
      }
      .nhan.tu-choi {
        background: var(--do-nhat);
        color: #b91c1c;
        border-color: #fecaca;
      }
      .mo {
        color: var(--chu-nhat);
        font-size: 13px;
      }
      .nho {
        font-size: 11.5px;
      }
    `,
  ],
})
export class ChiTietComponent implements OnInit {
  private api = inject(NhiemVuService);
  private goiYApi = inject(GoiYService);
  private http = inject(HttpClient);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly auth = inject(AuthService);

  readonly nv = signal<NhiemVuChiTiet | null>(null);
  readonly nhanVien = signal<NguoiDung[]>([]);
  readonly dangTai = signal(true);
  readonly loi = signal('');
  readonly thanhCong = signal('');

  id = 0;
  nguoiNhanId: number | null = null;
  phanTram = 50;
  noiDungTienDo = '';
  noiDungBaoCao = '';

  /** Biểu mẫu hành động nào đang mở. Rỗng nghĩa là chỉ hiện hàng nút. */
  readonly khungMo = signal<
    'tien-do' | 'trinh-duyet' | 'tam-dung' | 'huy' | 'giao-tiep' | 'sua' | 'xoa' | ''
  >('');

  // Biểu mẫu sửa nhiệm vụ
  sTieuDe = '';
  sMoTa = '';
  sUuTien: MucUuTien = 'MEDIUM';
  sBatDau = '';
  sHan = '';

  lyDoDung = '';
  kemNhiemVuCon = true;

  // Biểu mẫu giao tiếp xuống
  gtTieuDe = '';
  gtMoTa = '';
  gtNguoiNhanId: number | null = null;
  gtUuTien: MucUuTien = 'MEDIUM';
  gtHan = '';

  readonly goiY = signal<GoiYResponse | null>(null);
  readonly dangGoiY = signal(false);

  tepDaChon: File | null = null;
  readonly dangTaiTep = signal(false);
  yKien = '';
  diemChatLuong: number | null = null;
  diemHoanThanh: number | null = null;
  /** Điểm từng phần việc cấp dưới khi duyệt cả nhánh, theo id nhiệm vụ. */
  diemCon: Record<number, { cl: number | null; ht: number | null }> = {};
  readonly thangDiem = [1, 2, 3, 4, 5];

  ngOnInit(): void {
    // Đọc mã nhiệm vụ theo dòng chứ không đọc snapshot một lần: bấm sang việc con hay việc cha
    // vẫn là route này, Angular dùng lại component, nên đọc snapshot thì URL đổi mà màn hình
    // đứng yên — trông như bấm không ăn.
    this.route.paramMap.subscribe((p) => {
      this.id = Number(p.get('id'));
      this.datLaiTrang();
      window.scrollTo({ top: 0 });
      this.tai();
    });

    if (this.auth.coTheGiaoViec()) {
      this.http
        .get<NguoiDung[]>('/api/nguoi-dung/nhan-vien')
        .subscribe({ next: (ds) => this.nhanVien.set(ds), error: () => undefined });
    }
  }

  tai(): void {
    this.dangTai.set(true);
    this.api.chiTiet(this.id).subscribe({
      next: (nv) => {
        this.nv.set(nv);
        this.phanTram = nv.tienDoPhanTram ?? 50;
        // Mỗi phần việc chờ chấm cần sẵn một ô để ngModel gắn vào. Giữ điểm đã chọn nếu tải lại
        // giữa chừng (ví dụ sau một lần bị backend chặn).
        for (const pv of nv.phanViecTrongNhanh ?? []) {
          this.diemCon[pv.taskId] ??= { cl: null, ht: null };
        }
        this.dangTai.set(false);
      },
      error: () => this.dangTai.set(false),
    });
  }

  mau(): string {
    const nv = this.nv();
    return nv ? (MAU_TRANG_THAI[nv.statusCode] ?? '#64748b') : '#64748b';
  }

  // --- Điều kiện hiện nút. Chỉ để che bớt giao diện; quyền thật do backend quyết định. ---

  /** Giao lần đầu — nhiệm vụ còn chưa có người thực hiện. */
  coTheGiao(): boolean {
    const nv = this.nv();
    return (
      !!nv &&
      this.auth.coTheGiaoViec() &&
      nv.creatorId === this.auth.nguoiDung()?.id &&
      nv.statusCode === 'MOI_TAO'
    );
  }

  /**
   * Đổi người khi đã giao nhưng người nhận chưa tiếp nhận.
   *
   * Backend cho phép (NhiemVuService.GiaoAsync xử lý riêng ca DA_GIAO) vì lúc này chưa ai
   * bắt tay vào việc. Tách khỏi {@link coTheGiao} để giao diện gọi đúng tên thao tác.
   */
  coTheDoiNguoi(): boolean {
    const nv = this.nv();
    return (
      !!nv &&
      this.auth.coTheGiaoViec() &&
      nv.creatorId === this.auth.nguoiDung()?.id &&
      nv.statusCode === 'DA_GIAO'
    );
  }

  /** Danh sách để đổi sang — bỏ người đang giữ việc, chọn lại chính họ thì vô nghĩa. */
  nguoiCoTheDoiSang(): NguoiDung[] {
    const dangGiu = this.nv()?.assigneeId;
    return this.nhanVien().filter((n) => n.id !== dangGiu);
  }

  coTheTiepNhan(): boolean {
    const nv = this.nv();
    return !!nv && nv.assigneeId === this.auth.nguoiDung()?.id && nv.statusCode === 'DA_GIAO';
  }

  /** Người thực hiện, việc đang làm hoặc bị trả lại để làm tiếp. */
  dangLamViec(): boolean {
    const t = this.nv()?.statusCode;
    return this.laNguoiThucHien() && (t === 'DANG_THUC_HIEN' || t === 'YEU_CAU_BO_SUNG');
  }

  /**
   * Tự báo tiến độ — chỉ với việc tự làm. Việc đã giao xuống cấp dưới thì tiến độ tổng hợp từ
   * việc con; backend cũng chặn (XuLyNhiemVuService.CapNhatTienDoAsync).
   */
  coTheCapNhatTienDo(): boolean {
    return this.dangLamViec() && !this.nv()!.laTongHop;
  }

  /** Người đang đăng nhập là người được giao nhiệm vụ này. */
  laNguoiThucHien(): boolean {
    const nv = this.nv();
    return !!nv?.assigneeId && nv.assigneeId === this.auth.nguoiDung()?.id;
  }

  /** Người đang đăng nhập là người giao trực tiếp nhiệm vụ này. */
  laNguoiTao(): boolean {
    const nv = this.nv();
    return !!nv && nv.creatorId === this.auth.nguoiDung()?.id;
  }

  /** Nhiệm vụ gốc của chuỗi — chỉ ở đây mới xác nhận hoàn thành được. */
  laGoc(): boolean {
    return !this.nv()?.parentTaskId;
  }

  /** Tiến độ mới nhất đã 100% chưa — cùng con số backend xét khi cho trình duyệt. */
  daDu100(): boolean {
    return this.nv()?.tienDoPhanTram === 100;
  }

  /**
   * Nhiệm vụ con chưa trình lên: chặn xác nhận tổng hợp. Khớp
   * XuLyNhiemVuService.LyDoChuaTrinhDuocAsync — đã trình là đang chờ hoặc đã hoàn thành; huỷ thì
   * không tính, tạm dừng VẪN tính là chưa trình. Khác {@link nhiemVuConDangChay} (dùng khi dừng
   * việc cha) đúng ở chỗ tạm dừng.
   */
  nhiemVuConChuaTrinh(): NhiemVuCon[] {
    return (this.nv()?.nhiemVuCon ?? []).filter(
      (c) => c.statusCode !== 'CHO_XAC_NHAN' && c.statusCode !== 'HOAN_THANH' && c.statusCode !== 'DA_HUY',
    );
  }

  /**
   * Hiện nút trình: người thực hiện, đang thực hiện. Việc tự làm thì thêm điều kiện tiến độ đã
   * 100%. Việc tổng hợp hiện nút luôn (khoá tới khi cấp dưới trình đủ, kèm lý do), và bị trả lại
   * thì trình lại thẳng được — nó không có tiến độ riêng để báo lại (backend làm y hệt).
   */
  hienNutTrinh(): boolean {
    const nv = this.nv();
    if (!nv || !this.laNguoiThucHien()) return false;
    if (nv.laTongHop) return nv.statusCode === 'DANG_THUC_HIEN' || nv.statusCode === 'YEU_CAU_BO_SUNG';
    return nv.statusCode === 'DANG_THUC_HIEN' && this.daDu100();
  }

  /** Bấm được nút trình: việc tổng hợp thì thêm điều kiện mọi nhiệm vụ con đã trình lên. */
  coTheTrinhDuyet(): boolean {
    return this.hienNutTrinh() && (!this.nv()!.laTongHop || this.nhiemVuConChuaTrinh().length === 0);
  }

  /** Lần trình đang chờ duyệt. Tối đa một, vì trình xong là nhiệm vụ khoá. */
  baoCaoDangCho(): BaoCao | undefined {
    return this.nv()?.danhSachBaoCao.find((b) => b.reportStatus === 'CHO_XAC_NHAN');
  }

  /** Lần bị trả lại gần nhất (backend sắp mới nhất lên đầu) — cấp trên cần bổ sung gì. */
  baoCaoBiTraLai(): BaoCao | undefined {
    return this.nv()?.danhSachBaoCao.find((b) => b.reportStatus === 'TU_CHOI');
  }

  /** Lần được xác nhận — ai duyệt, lúc nào. */
  baoCaoDaDuyet(): BaoCao | undefined {
    return this.nv()?.danhSachBaoCao.find((b) => b.reportStatus === 'DA_XAC_NHAN');
  }

  /**
   * Vì sao người duyệt gốc chưa xác nhận được; rỗng nếu được. Phần lớn đã bị chặn từ lúc trình,
   * nên chỉ còn gặp ở việc trình từ trước khi có luật, hoặc khi một phần việc bên dưới bị tạm dừng
   * sau khi trình. Backend xét đầy đủ hơn (NhanhChoDuyetAsync), đây chỉ để khoá nút cho khỏi bấm.
   */
  lyDoChuaXacNhanDuoc(): string {
    const nv = this.nv();
    if (!nv) return '';
    if (nv.laTongHop) {
      const chuaTrinh = (nv.phanViecTrongNhanh ?? []).filter(
        (pv) => pv.statusCode !== 'CHO_XAC_NHAN' && pv.statusCode !== 'HOAN_THANH',
      );
      if (chuaTrinh.length === 0) return '';
      const ds = chuaTrinh.map((pv) => `#${pv.taskId} đang "${pv.tenTrangThai}"`).join(', ');
      return `còn ${chuaTrinh.length} phần việc trong nhánh chưa trình lên (${ds})`;
    }
    if (nv.tienDoPhanTram === null || nv.tienDoPhanTram === undefined) {
      return 'chưa có lần báo cáo tiến độ nào';
    }
    return nv.tienDoPhanTram < 100 ? `tiến độ mới đạt ${nv.tienDoPhanTram}%` : '';
  }

  /** Duyệt cả nhánh: người tạo nhiệm vụ GỐC, khi nhiệm vụ gốc đang chờ. */
  coTheDuyet(): boolean {
    return this.laNguoiTao() && this.laGoc() && this.nv()!.statusCode === 'CHO_XAC_NHAN';
  }

  /** Phần việc bên dưới sẽ hoàn thành theo khi xác nhận — mỗi phần một dòng chấm điểm. */
  phanViecChoCham(): PhanViecTrongNhanh[] {
    return (this.nv()?.phanViecTrongNhanh ?? []).filter((pv) => pv.statusCode === 'CHO_XAC_NHAN');
  }

  /**
   * Cấp giữa xem lại phần việc cấp dưới đã trình lên mình: chỉ trả lại được, không xác nhận —
   * người duyệt gốc xác nhận cả nhánh.
   */
  coTheTraLai(): boolean {
    return this.laNguoiTao() && !this.laGoc() && this.nv()!.statusCode === 'CHO_XAC_NHAN';
  }

  /**
   * Vì sao chưa trả lại được; null nếu được. Đã trình việc cha lên thì phần việc bên dưới khoá
   * theo. Khớp XuLyNhiemVuService.DuyetBaoCaoAsync.
   */
  lyDoKhoaTraLai(): string | null {
    const nv = this.nv();
    const cha = nv?.trangThaiNhiemVuCha;
    if (!nv || !cha) return null;
    if (cha === 'CHO_XAC_NHAN') {
      return `Bạn đã trình nhiệm vụ #${nv.parentTaskId} lên cấp trên nên phần việc này đang khoá theo. ` +
        `Chờ cấp trên yêu cầu bổ sung nhiệm vụ #${nv.parentTaskId} rồi mới trả lại được.`;
    }
    const moDeLamViec: MaTrangThai[] = ['MOI_TAO', 'DA_GIAO', 'DANG_THUC_HIEN', 'YEU_CAU_BO_SUNG'];
    return moDeLamViec.includes(cha)
      ? null
      : `Nhiệm vụ cha #${nv.parentTaskId} không còn mở nên không trả lại phần việc này được.`;
  }

  // --- Hành động ---

  private xong(thongBao: string) {
    return {
      next: () => {
        this.thanhCong.set(thongBao);
        this.loi.set('');
        this.khungMo.set('');
        this.lyDoDung = '';
        // Trả ô chọn về rỗng. Để nguyên người vừa chọn thì màn hình trông như thao tác
        // chưa gửi đi, và người giao dễ bấm thêm lần nữa.
        this.nguoiNhanId = null;
        this.tai();
      },
      error: (e: any) => {
        this.thanhCong.set('');
        this.loi.set(e?.error?.detail ?? 'Thao tác không thực hiện được.');
      },
    };
  }

  /** Bấm nút đang mở lần nữa thì gập lại — đỡ phải tìm nút Huỷ. */
  moKhung(ten: 'tien-do' | 'trinh-duyet' | 'tam-dung' | 'huy' | 'giao-tiep' | 'sua' | 'xoa'): void {
    const mo = this.khungMo() !== ten;
    this.khungMo.set(mo ? ten : '');
    this.loi.set('');
    // Việc tổng hợp: điền sẵn bản trình của từng người để trưởng nhóm sửa tiếp, khỏi chép tay.
    // Chỉ điền khi ô còn trống, để không đè lên chữ người dùng đã gõ.
    if (mo && ten === 'trinh-duyet' && this.nv()?.laTongHop && !this.noiDungBaoCao.trim()) {
      this.noiDungBaoCao = this.banTongHopNhap();
    }
  }

  /** Bản nháp tổng hợp: mỗi phần việc con một dòng, kèm người làm và nội dung họ đã trình. */
  private banTongHopNhap(): string {
    const dong = (this.nv()?.nhiemVuCon ?? [])
      .filter((c) => c.statusCode !== 'DA_HUY')
      .map((c) => `- ${c.tenNguoiThucHien ?? 'chưa giao'} (#${c.id} ${c.title}): ` +
        (c.noiDungBaoCao?.trim() || 'chưa trình'));
    return dong.length ? `Tổng hợp kết quả các phần việc:\n${dong.join('\n')}` : '';
  }

  /** Về trạng thái trống khi chuyển sang nhiệm vụ khác trên cùng màn hình. */
  private datLaiTrang(): void {
    this.nv.set(null);
    this.khungMo.set('');
    this.loi.set('');
    this.thanhCong.set('');
    this.nguoiNhanId = null;
    this.noiDungTienDo = '';
    this.noiDungBaoCao = '';
    this.lyDoDung = '';
    this.gtTieuDe = '';
    this.gtMoTa = '';
    this.gtNguoiNhanId = null;
    this.gtHan = '';
    this.goiY.set(null);
    this.tepDaChon = null;
    this.yKien = '';
    this.diemChatLuong = null;
    this.diemHoanThanh = null;
    this.diemCon = {};
  }

  dongKhung(): void {
    this.khungMo.set('');
    this.loi.set('');
  }

  /** Nhiệm vụ đang ở một trong hai trạng thái dừng. */
  daDung(): boolean {
    const t = this.nv()?.statusCode;
    return t === 'TAM_DUNG' || t === 'DA_HUY';
  }

  /** Chỉ người tạo được dừng, và chỉ khi nhiệm vụ chưa kết thúc. */
  coTheDungHoacHuy(): boolean {
    const nv = this.nv();
    return (
      !!nv &&
      nv.creatorId === this.auth.nguoiDung()?.id &&
      nv.statusCode !== 'HOAN_THANH' &&
      nv.statusCode !== 'DA_HUY' &&
      nv.statusCode !== 'TAM_DUNG'
    );
  }

  /**
   * Sửa được không? Khớp đúng điều kiện của NhiemVuService.SuaAsync: chỉ người tạo, và chỉ khi
   * nhiệm vụ còn Mới tạo hoặc Đã giao.
   */
  coTheSua(): boolean {
    const nv = this.nv();
    return (
      !!nv &&
      nv.creatorId === this.auth.nguoiDung()?.id &&
      (nv.statusCode === 'MOI_TAO' || nv.statusCode === 'DA_GIAO')
    );
  }

  /**
   * Xoá được không? NhiemVuService.XoaAsync còn đòi nhiệm vụ chưa có tiến độ, báo cáo hay tệp
   * đính kèm — giao diện kiểm luôn hai thứ nó biết, phần tệp đính kèm thì để backend chặn.
   */
  coTheXoa(): boolean {
    const nv = this.nv();
    return (
      !!nv &&
      nv.creatorId === this.auth.nguoiDung()?.id &&
      nv.statusCode === 'MOI_TAO' &&
      nv.lichSuTienDo.length === 0 &&
      nv.danhSachBaoCao.length === 0 &&
      nv.tepDinhKem.length === 0
    );
  }

  /** Mở biểu mẫu sửa, chép sẵn nội dung đang có để người dùng sửa tại chỗ. */
  moKhungSua(): void {
    if (this.khungMo() === 'sua') {
      this.dongKhung();
      return;
    }
    const nv = this.nv();
    if (nv) {
      this.sTieuDe = nv.title;
      this.sMoTa = nv.description ?? '';
      this.sUuTien = nv.priority;
      this.sBatDau = nv.startDate ? nv.startDate.slice(0, 10) : '';
      this.sHan = nv.dueDate ? nv.dueDate.slice(0, 10) : '';
    }
    this.khungMo.set('sua');
    this.loi.set('');
  }

  luuSua(): void {
    if (!this.sTieuDe.trim()) {
      this.loi.set('Tiêu đề nhiệm vụ không được để trống.');
      return;
    }
    this.api
      .sua(this.id, {
        title: this.sTieuDe.trim(),
        description: this.sMoTa.trim() || null,
        priority: this.sUuTien,
        startDate: this.sBatDau || null,
        dueDate: this.sHan || null,
      })
      .subscribe(this.xong('Đã lưu thay đổi.'));
  }

  xoaNhiemVu(): void {
    this.api.xoa(this.id).subscribe({
      // Xoá xong thì không còn gì để xem — quay về danh sách thay vì tải lại trang trống.
      next: () => this.router.navigate(['/nhiem-vu']),
      error: (e: any) => {
        this.thanhCong.set('');
        this.loi.set(e?.error?.detail ?? 'Không xoá được nhiệm vụ.');
      },
    });
  }

  coTheMoLai(): boolean {
    const nv = this.nv();
    return !!nv && nv.creatorId === this.auth.nguoiDung()?.id && nv.statusCode === 'TAM_DUNG';
  }

  /** Nhiệm vụ con chưa kết thúc — đây là những việc sẽ bị ảnh hưởng nếu dừng. */
  nhiemVuConDangChay(): NhiemVuCon[] {
    return (this.nv()?.nhiemVuCon ?? []).filter(
      (c) => c.statusCode !== 'HOAN_THANH' && c.statusCode !== 'DA_HUY' && c.statusCode !== 'TAM_DUNG',
    );
  }

  mauTrangThaiCon(ma: MaTrangThai): string {
    return MAU_TRANG_THAI[ma] ?? '#64748b';
  }

  /**
   * Giao tiếp xuống được khi: đang là người nhận, có quyền giao việc, và còn người dưới
   * quyền để giao. Nhân viên cấp thấp nhất không có ai bên dưới nên không hiện nút.
   */
  coTheGiaoTiepXuong(): boolean {
    return this.auth.coTheGiaoViec() && this.nhanVien().length > 0;
  }

  /** Mở biểu mẫu giao tiếp, chép sẵn nội dung nhiệm vụ gốc. */
  moKhungGiaoTiep(): void {
    if (this.khungMo() === 'giao-tiep') {
      this.dongKhung();
      return;
    }
    const nv = this.nv();
    if (nv) {
      this.gtTieuDe = nv.title;
      this.gtMoTa = nv.description ?? '';
      this.gtUuTien = nv.priority;
      this.gtHan = nv.dueDate ? nv.dueDate.slice(0, 10) : '';
    }
    this.gtNguoiNhanId = null;
    this.goiY.set(null);
    this.khungMo.set('giao-tiep');
    this.loi.set('');
  }

  /**
   * Xin gợi ý cho nhiệm vụ con sắp giao.
   *
   * <para>Gửi kèm id nhiệm vụ cha để backend biết phòng đã cố định: không đoán phòng nữa mà
   * chấm thẳng trong số người mình giao được. Gửi theo tiêu đề/mô tả đang gõ chứ không theo
   * id nhiệm vụ, nên sửa lại nội dung cho sát phần việc con thì gợi ý đổi theo.</para>
   */
  xinGoiY(): void {
    this.dangGoiY.set(true);
    this.loi.set('');

    this.goiYApi
      .goiY({
        nhiemVuChaId: this.id,
        title: this.gtTieuDe,
        description: this.gtMoTa,
        soLuong: 5,
      })
      .subscribe({
        next: (kq) => {
          this.goiY.set(kq);
          this.dangGoiY.set(false);
        },
        error: (e: any) => {
          this.loi.set(e?.error?.detail ?? 'Không lấy được gợi ý.');
          this.dangGoiY.set(false);
        },
      });
  }

  chonUngVien(uv: UngVien): void {
    this.gtNguoiNhanId = uv.userId;
  }

  // ---------------------------------------------------------------- tệp đính kèm

  chonTep(su: Event): void {
    const o = su.target as HTMLInputElement;
    this.tepDaChon = o.files?.[0] ?? null;
    this.loi.set('');
  }

  taiLenTep(oTep: HTMLInputElement): void {
    if (!this.tepDaChon) return;
    this.dangTaiTep.set(true);
    this.api.taiLenTep(this.id, this.tepDaChon).subscribe({
      next: () => {
        this.thanhCong.set('Đã tải tệp lên.');
        this.loi.set('');
        this.tepDaChon = null;
        oTep.value = '';
        this.dangTaiTep.set(false);
        this.tai();
      },
      error: (e: any) => {
        this.thanhCong.set('');
        this.loi.set(e?.error?.detail ?? 'Không tải tệp lên được.');
        this.dangTaiTep.set(false);
      },
    });
  }

  /**
   * Tải tệp về.
   *
   * Phải đi qua HttpClient để interceptor gắn token, rồi mới dựng liên kết tạm từ blob —
   * trỏ thẻ <a> thẳng vào API thì trình duyệt điều hướng mà không mang header Authorization.
   */
  taiVeTep(t: TepDinhKem): void {
    this.dangTaiTep.set(true);
    this.api.taiVeTep(t.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = t.fileName;
        a.click();
        URL.revokeObjectURL(url);
        this.dangTaiTep.set(false);
      },
      error: (e: any) => {
        this.thanhCong.set('');
        this.loi.set(e?.error?.detail ?? 'Không tải tệp về được.');
        this.dangTaiTep.set(false);
      },
    });
  }

  /**
   * Gỡ được khi là người tải lên hoặc người tạo nhiệm vụ, và nhiệm vụ còn mở để làm việc.
   * Khớp TepDinhKemService.XoaAsync.
   */
  coTheGoTep(t: TepDinhKem): boolean {
    const toi = this.auth.nguoiDung()?.id;
    return !!toi && !this.lyDoKhoaTep() && (t.uploadedBy === toi || this.nv()?.creatorId === toi);
  }

  /**
   * Vì sao tệp đính kèm đang khoá; null nếu thêm, gỡ được. Khớp TepDinhKemService.LyDoKhoaTep:
   * chỉ đổi được khi nhiệm vụ còn Mới tạo, Đã giao, Đang thực hiện hoặc Yêu cầu bổ sung.
   */
  lyDoKhoaTep(): string | null {
    switch (this.nv()?.statusCode) {
      case 'CHO_XAC_NHAN':
        return 'Đã trình cấp trên duyệt — tệp đính kèm tạm khoá, không thêm hay gỡ được cho tới khi duyệt xong.';
      case 'HOAN_THANH':
        return 'Nhiệm vụ đã hoàn thành — tệp đính kèm là minh chứng đã được duyệt, không thay đổi được nữa.';
      case 'TAM_DUNG':
        return 'Nhiệm vụ đang tạm dừng — mở lại rồi mới thêm hay gỡ tệp.';
      case 'DA_HUY':
        return 'Nhiệm vụ đã huỷ — không thêm hay gỡ tệp được.';
      default:
        return null;
    }
  }

  goTep(t: TepDinhKem): void {
    this.api.xoaTep(t.id).subscribe(this.xong(`Đã gỡ tệp "${t.fileName}".`));
  }

  /** Đổi số byte sang dạng người đọc được. Rỗng thì ghi dấu gạch. */
  coChu(byte?: number | null): string {
    if (!byte && byte !== 0) return '—';
    if (byte < 1024) return `${byte} B`;
    if (byte < 1024 * 1024) return `${(byte / 1024).toFixed(0)} KB`;
    return `${(byte / 1024 / 1024).toFixed(1)} MB`;
  }

  giaoTiepXuong(): void {
    if (!this.gtTieuDe.trim()) {
      this.loi.set('Tiêu đề nhiệm vụ không được để trống.');
      return;
    }
    if (!this.gtNguoiNhanId) {
      this.loi.set('Hãy chọn người thực hiện.');
      return;
    }

    const daNhanTruoc = this.nv()?.statusCode !== 'DA_GIAO';
    this.api
      .giaoTiepXuong(this.id, {
        title: this.gtTieuDe.trim(),
        description: this.gtMoTa.trim() || null,
        priority: this.gtUuTien,
        dueDate: this.gtHan || null,
        assigneeId: this.gtNguoiNhanId,
      })
      .subscribe({
        // Backend trả về nhiệm vụ CON vừa tạo. Ở lại nhiệm vụ cha và tải lại, vì người
        // dùng vẫn đang theo dõi việc của mình — nhiệm vụ con hiện ngay ở khối Chuỗi giao việc.
        next: () => {
          this.thanhCong.set(
            daNhanTruoc
              ? 'Đã giao xuống cấp dưới — tiến độ nhiệm vụ này giờ tổng hợp từ các nhiệm vụ con.'
              : 'Đã nhận nhiệm vụ và giao xuống cấp dưới.',
          );
          this.loi.set('');
          this.khungMo.set('');
          this.tai();
        },
        error: (e: any) => {
          this.thanhCong.set('');
          this.loi.set(e?.error?.detail ?? 'Không giao tiếp xuống được.');
        },
      });
  }

  moNhiemVu(id: number): void {
    this.router.navigate(['/nhiem-vu', id]);
  }

  tamDung(): void {
    if (!this.kiemLyDo()) return;
    this.api
      .tamDung(this.id, this.lyDoDung, this.kemNhiemVuCon)
      .subscribe(this.xong('Đã tạm dừng nhiệm vụ.'));
  }

  huy(): void {
    if (!this.kiemLyDo()) return;
    this.api
      .huy(this.id, this.lyDoDung, this.kemNhiemVuCon)
      .subscribe(this.xong('Đã huỷ nhiệm vụ.'));
  }

  moLai(): void {
    this.api.moLai(this.id).subscribe(this.xong('Đã mở lại nhiệm vụ.'));
  }

  /** Lý do là bắt buộc — người bị dừng việc cần biết vì sao. */
  private kiemLyDo(): boolean {
    if (this.lyDoDung.trim()) return true;
    this.loi.set('Phải nêu lý do trước khi dừng nhiệm vụ.');
    return false;
  }

  giao(): void {
    if (!this.nguoiNhanId) return;
    const doiNguoi = this.coTheDoiNguoi();
    this.api
      .giao(this.id, this.nguoiNhanId)
      .subscribe(this.xong(doiNguoi ? 'Đã đổi người thực hiện.' : 'Đã giao nhiệm vụ.'));
  }

  tiepNhan(): void {
    this.api.tiepNhan(this.id).subscribe(this.xong('Đã tiếp nhận nhiệm vụ.'));
  }

  /**
   * Báo cáo tiến độ. Mỗi lần là một dòng mới trong lịch sử — sửa tiến độ nghĩa là báo cáo lại số
   * mới, dòng cũ giữ nguyên làm vết. Ô ghi chú chỉ xoá khi gửi thành công, để lỗi không nuốt mất
   * chữ đã gõ.
   */
  capNhatTienDo(): void {
    const phanTram = Number(this.phanTram);
    const xong = this.xong(
      phanTram === 100
        ? 'Đã báo cáo tiến độ 100% — giờ có thể trình cấp trên duyệt.'
        : `Đã báo cáo tiến độ ${phanTram}%.`,
    );
    this.api.capNhatTienDo(this.id, phanTram, this.noiDungTienDo).subscribe({
      next: () => {
        this.noiDungTienDo = '';
        xong.next();
      },
      error: xong.error,
    });
  }

  /** Trình lên cấp trên. Nội dung chỉ xoá khi trình thành công — bị chặn thì giữ lại để sửa. */
  trinhDuyet(): void {
    if (!this.noiDungBaoCao.trim()) {
      this.loi.set('Hãy tóm tắt kết quả trước khi trình.');
      return;
    }
    const xong = this.xong(
      this.nv()?.laTongHop
        ? 'Đã xác nhận tổng hợp và trình lên. Nhiệm vụ và các phần việc bên dưới tạm khoá cho tới khi cấp trên xử lý.'
        : 'Đã trình lên cấp trên. Nhiệm vụ tạm khoá cho tới khi cấp trên xử lý.',
    );
    this.api.guiBaoCao(this.id, this.noiDungBaoCao).subscribe({
      next: () => {
        this.noiDungBaoCao = '';
        xong.next();
      },
      error: xong.error,
    });
  }

  /**
   * Người duyệt gốc xác nhận cả nhánh hoặc yêu cầu bổ sung. Xác nhận thì mỗi người một điểm:
   * người nhận nhiệm vụ gốc chấm ở hai ô trên cùng, từng phần việc bên dưới chấm ở dòng của nó.
   */
  duyet(xacNhan: boolean): void {
    const bc = this.baoCaoDangCho();
    if (!bc) {
      this.loi.set('Không tìm thấy lần trình đang chờ duyệt.');
      return;
    }
    if (!xacNhan && !this.yKien.trim()) {
      this.loi.set('Phải nêu lý do khi yêu cầu bổ sung.');
      return;
    }

    const phanViec = this.phanViecChoCham();
    // Backend cho phép bỏ trống, nhưng xác nhận mà không chấm thì AI mất dữ liệu hiệu suất của
    // người đó — nên giao diện yêu cầu chấm ít nhất chất lượng cho TỪNG người.
    if (xacNhan) {
      const thieu = [
        ...(this.diemChatLuong === null ? [this.nv()?.tenNguoiThucHien ?? 'người thực hiện'] : []),
        ...phanViec
          .filter((pv) => this.diemCon[pv.taskId]?.cl == null)
          .map((pv) => pv.tenNguoiThucHien ?? `#${pv.taskId}`),
      ];
      if (thieu.length) {
        this.loi.set(`Chấm điểm chất lượng trước khi xác nhận: ${thieu.join(', ')}.`);
        return;
      }
    }

    const diemPhanViec: DiemPhanViec[] | undefined = xacNhan
      ? phanViec.map((pv) => ({
          taskId: pv.taskId,
          qualityScore: this.diemCon[pv.taskId]?.cl ?? null,
          completionScore: this.diemCon[pv.taskId]?.ht ?? null,
        }))
      : undefined;

    const xong = this.xong(
      xacNhan
        ? phanViec.length
          ? `Đã xác nhận hoàn thành cả nhánh — ${phanViec.length + 1} phần việc.`
          : 'Đã xác nhận hoàn thành.'
        : 'Đã yêu cầu bổ sung — nhiệm vụ mở lại cho người thực hiện.',
    );
    this.api
      .duyetBaoCao(bc.id, xacNhan, this.yKien, this.diemChatLuong, this.diemHoanThanh, diemPhanViec)
      .subscribe({
        // Ý kiến và điểm chỉ xoá khi duyệt thành công; bị chặn thì giữ lại để chọn cách khác.
        next: () => {
          this.yKien = '';
          this.diemChatLuong = null;
          this.diemHoanThanh = null;
          this.diemCon = {};
          xong.next();
        },
        error: xong.error,
      });
  }

  /** Cấp giữa trả lại phần việc cấp dưới đã trình lên mình. Bắt buộc có ý kiến. */
  traLai(): void {
    const bc = this.baoCaoDangCho();
    if (!bc) {
      this.loi.set('Không tìm thấy lần trình đang chờ.');
      return;
    }
    if (!this.yKien.trim()) {
      this.loi.set('Phải nêu cần bổ sung gì khi trả lại.');
      return;
    }
    const xong = this.xong('Đã trả lại — phần việc mở lại cho người thực hiện.');
    this.api.duyetBaoCao(bc.id, false, this.yKien).subscribe({
      next: () => {
        this.yKien = '';
        xong.next();
      },
      error: xong.error,
    });
  }

  quayLai(): void {
    this.router.navigate(['/nhiem-vu']);
  }
}
