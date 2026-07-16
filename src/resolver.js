const https = require('https');
const http = require('http');
const { URL } = require('url');
const { RedirectError } = require('./errors');

const DEFAULT_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';

/**
 * Thực hiện một request đơn lẻ và lấy thông tin chuyển hướng (redirect) nếu có.
 */
function getSingleStepRedirect(urlStr) {
  return new Promise((resolve, reject) => {
    try {
      const url = new URL(urlStr);
      const client = url.protocol === 'https:' ? https : http;
      
      const options = {
        method: 'GET',
        headers: {
          'User-Agent': DEFAULT_UA,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        }
      };

      const req = client.request(urlStr, options, (res) => {
        const statusCode = res.statusCode;
        res.resume(); // Giải phóng stream

        if (statusCode >= 300 && statusCode < 400 && res.headers.location) {
          let redirectUrl = res.headers.location;
          if (!redirectUrl.startsWith('http')) {
            redirectUrl = new URL(redirectUrl, urlStr).href;
          }
          resolve({ redirect: true, url: redirectUrl });
        } else {
          resolve({ redirect: false, url: urlStr });
        }
      });

      req.on('error', (err) => {
        reject(new RedirectError(`Lỗi kết nối mạng khi phân giải redirect cho URL: ${urlStr}. Chi tiết: ${err.message}`));
      });

      req.setTimeout(10000, () => {
        req.destroy();
        reject(new RedirectError(`Hết thời gian chờ (Timeout) khi kết nối tới: ${urlStr}`));
      });

      req.end();
    } catch (e) {
      reject(new RedirectError(`URL không hợp lệ trong quá trình redirect: ${urlStr}`));
    }
  });
}

/**
 * Theo dõi chuỗi redirect của URL Douyin để lấy URL đích cuối cùng.
 */
async function resolveAllRedirects(startUrl, onStep = null, maxDepth = 10) {
  let currentUrl = startUrl;
  let depth = 0;

  while (depth < maxDepth) {
    const result = await getSingleStepRedirect(currentUrl);
    if (result.redirect) {
      if (typeof onStep === 'function') {
        onStep(currentUrl, result.url, depth + 1);
      }
      currentUrl = result.url;
      depth++;
    } else {
      return currentUrl;
    }
  }

  throw new RedirectError(`Vượt quá giới hạn redirect tối đa (${maxDepth} lần) cho URL: ${startUrl}`);
}

/**
 * Trích xuất Video ID từ URL đích của Douyin.
 */
function extractVideoId(urlStr) {
  try {
    const url = new URL(urlStr);
    const pathname = url.pathname;
    
    const videoIdMatch = pathname.match(/\/(video|note)\/(\d+)/i);
    
    if (videoIdMatch && videoIdMatch[2]) {
      return videoIdMatch[2];
    }
    
    const segments = pathname.split('/').filter(Boolean);
    const lastSegment = segments[segments.length - 1];
    if (lastSegment && /^\d+$/.test(lastSegment)) {
      return lastSegment;
    }
    
    throw new RedirectError(`Không tìm thấy Video ID hợp lệ trong URL: ${urlStr}`);
  } catch (e) {
    if (e instanceof RedirectError) throw e;
    throw new RedirectError(`URL Douyin bị lỗi cấu trúc, không thể trích xuất ID: ${urlStr}`);
  }
}

module.exports = {
  resolveAllRedirects,
  extractVideoId
};
