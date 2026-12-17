import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './api.service';

/** Chặn route khi chưa đăng nhập. */
export const guardDangNhap: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.daDangNhap()) return true;

  router.navigate(['/dang-nhap']);
  return false;
};

/**
 * Chặn màn tạo nhiệm vụ với người không tạo được nhiệm vụ gốc — chỉ Giám đốc tạo được.
 * Trưởng phòng, trưởng nhóm giao việc bằng nút "Giao cho cấp dưới" ở màn chi tiết.
 *
 * Đây chỉ là lớp che giao diện cho đỡ rối. Quyền thật vẫn do backend quyết định —
 * mọi endpoint đều tự kiểm vai trò và phạm vi, nên chặn ở frontend không phải biện pháp bảo mật.
 */
export const guardTaoNhiemVu: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.coTheTaoNhiemVu()) return true;

  router.navigate(['/nhiem-vu']);
  return false;
};
