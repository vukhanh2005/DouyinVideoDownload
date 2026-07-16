/**
 * Lớp lỗi cơ sở cho tất cả các lỗi trong ứng dụng Douyin Downloader
 */
class DouyinDownloaderError extends Error {
  constructor(message) {
    super(message);
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Lỗi xảy ra khi URL không hợp lệ hoặc không tìm thấy URL Douyin
 */
class InvalidURLError extends DouyinDownloaderError {
  constructor(message = 'Không tìm thấy URL Douyin hợp lệ từ chuỗi đầu vào.') {
    super(message);
  }
}

/**
 * Lỗi xảy ra khi không thể giải quyết redirect hoặc vượt quá giới hạn chuyển hướng
 */
class RedirectError extends DouyinDownloaderError {
  constructor(message) {
    super(message);
  }
}

/**
 * Lỗi xảy ra khi không thể trích xuất dữ liệu video từ trang HTML
 */
class ExtractError extends DouyinDownloaderError {
  constructor(message) {
    super(message);
  }
}

/**
 * Lỗi xảy ra trong quá trình tải xuống video
 */
class DownloadError extends DouyinDownloaderError {
  constructor(message) {
    super(message);
  }
}

module.exports = {
  DouyinDownloaderError,
  InvalidURLError,
  RedirectError,
  ExtractError,
  DownloadError
};
