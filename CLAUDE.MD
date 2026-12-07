# Ngữ cảnh
Ứng dụng dùng cho công ty dịch vụ để ghi lại chi tiết đầu việc và các khoản thu chi. Các công việc và thu/chi được thực hiện bởi nhân viên và dữ liệu sẽ dược Admin quản lý.

# Yêu cầu ở GIAI ĐOẠN I
Xây dựng một website hỗ trợ nhập liệu tài chính về các khoản thu/chi. Bước đầu sẽ phục vụ khai báo và tổng hợp. Các bước báo cáo cao cấp hơn sẽ được phát triển sau

## Giao diện
- Giao điện trực quan, đơn giản để người mới dễ tiếp cận
- Hỗ trợ đa màn hình (responsive)

## Techstack
- Giao cho Claude quyết định techstack cho dự án
- Đối với database, hãy đề xuất và nêu lý do chọn một công nghệ cụ thể
## Tính năng
### Login/Logout - Employee/Admin
- Có tính năng login/logout và không có tính năng đăng ký tài khoản Employee. Employee chỉ có thể được tạo bởi Admin thông qua Admin portal (phát triển ở giai đoạn khác)
- Ở giai đoạn I, tạo account test gồm 1 Admin và 1 Employee (chưa có Admin portal lúc này)

### Tính năng chính của App
Vui lòng xem qua `/features`

## Hướng tiếp cận
- Dựa trên Agentic flow - Claude tự quyền quyết định hướng phát triển dự án nhưng phải thông qua sự chấp thuận của Human
- Ở giai đoạn đầu, các quyết định phải dựa trên:
    - Tối ưu về tốc độ phát triển
    - Tối ưu chi phí - ưu tiên giải pháp miễn phí nếu an toàn
    - Dễ mở rộng và thay đổi về sau (thêm tính năng, thay đổi database, etc)
- Đặt bảo mật lên hàng đầu vì liên quan đến thông tin tài chính của doanh nghiệp