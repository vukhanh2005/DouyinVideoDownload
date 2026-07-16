const { InvalidURLError } = require('./errors');

/**
 * Trích xuất URL Douyin hợp lệ từ một chuỗi đầu vào bất kỳ.
 * Chuỗi có thể chứa văn bản chia sẻ kèm theo URL.
 * 
 * @param {string} text - Chuỗi văn bản đầu vào.
 * @returns {string} - URL Douyin đầu tiên tìm thấy.
 * @throws {InvalidURLError} - Nếu không tìm thấy URL Douyin nào hợp lệ.
 */
function extractDouyinUrl(text) {
  if (!text || typeof text !== 'string') {
    throw new InvalidURLError('Đầu vào không hợp lệ hoặc rỗng.');
  }

  // Regex trích xuất URL bắt đầu bằng http:// hoặc https://
  const urlRegex = /(https?:\/\/[^\s]+)/gi;
  const matches = text.match(urlRegex);

  if (!matches) {
    throw new InvalidURLError('Không tìm thấy bất kỳ liên kết URL nào trong chuỗi.');
  }

  // Lọc tìm URL Douyin hợp lệ
  const validDomains = ['douyin.com', 'iesdouyin.com'];
  for (const urlStr of matches) {
    try {
      const url = new URL(urlStr);
      const hostname = url.hostname.toLowerCase();
      
      const isValid = validDomains.some(domain => 
        hostname === domain || hostname.endsWith('.' + domain)
      );

      if (isValid) {
        // Loại bỏ các ký tự thừa ở cuối URL nếu có
        let cleanedUrl = urlStr;
        cleanedUrl = cleanedUrl.replace(/[.,\/#!$%\^&\*;:{}=\-_`~()]+$/, '');
        return cleanedUrl;
      }
    } catch (e) {
      // Bỏ qua nếu không phải URL hợp lệ
    }
  }

  throw new InvalidURLError('Không tìm thấy liên kết Douyin (douyin.com hoặc iesdouyin.com) hợp lệ.');
}

module.exports = {
  extractDouyinUrl
};
