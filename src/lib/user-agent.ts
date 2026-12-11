/** Rút gọn User-Agent → "Chrome · Windows" (đủ để nhận ra thiết bị, không cần thư viện) */
export function describeUserAgent(ua: string | null): { browser: string; os: string } {
  if (!ua) return { browser: "Không rõ", os: "Không rõ" };
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Zalo/i.test(ua)
        ? "Zalo"
        : /FBAN|FBAV/.test(ua)
          ? "Facebook"
          : /CriOS|Chrome\//.test(ua)
            ? "Chrome"
            : /FxiOS|Firefox\//.test(ua)
              ? "Firefox"
              : /Safari\//.test(ua)
                ? "Safari"
                : /curl|node|undici/i.test(ua)
                  ? "Ứng dụng/script"
                  : "Trình duyệt khác";
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "macOS"
            : /Linux/.test(ua)
              ? "Linux"
              : "Không rõ";
  return { browser, os };
}
