const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const { URL } = require('url');
const { DownloadError } = require('./errors');

const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';

/**
 * Làm sạch tiêu đề video để đặt làm tên file an toàn cho hệ điều hành.
 */
function sanitizeFilename(title) {
  if (!title) return 'video';
  
  let cleaned = title.replace(/[\\/:*?"<>|]/g, '');
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  
  if (cleaned.length > 80) {
    cleaned = cleaned.substring(0, 80).trim();
  }
  
  return cleaned || 'video';
}

/**
 * Helper thực hiện download với khả năng tự động follow redirect.
 */
function downloadWithRedirect(urlStr, destPath, onProgress, resolve, reject, depth = 0) {
  const maxDepth = 10;
  if (depth > maxDepth) {
    return reject(new DownloadError(`Vượt quá giới hạn redirect tải video (${maxDepth} lần).`));
  }

  try {
    const url = new URL(urlStr);
    const client = url.protocol === 'https:' ? https : http;

    const options = {
      headers: {
        'User-Agent': MOBILE_UA,
        'Accept': '*/*',
        'Accept-Encoding': 'identity',
        'Range': 'bytes=0-'
      }
    };

    client.get(urlStr, options, (res) => {
      const statusCode = res.statusCode;

      if (statusCode >= 300 && statusCode < 400 && res.headers.location) {
        let redirectUrl = res.headers.location;
        if (!redirectUrl.startsWith('http')) {
          redirectUrl = new URL(redirectUrl, urlStr).href;
        }
        res.resume();
        return downloadWithRedirect(redirectUrl, destPath, onProgress, resolve, reject, depth + 1);
      }

      if (statusCode !== 200 && statusCode !== 206) {
        res.resume();
        return reject(new DownloadError(`Không thể tải video. HTTP Status: ${statusCode}`));
      }

      const totalBytes = parseInt(res.headers['content-length'], 10) || 0;
      const fileStream = fs.createWriteStream(destPath);
      let downloadedBytes = 0;

      res.pipe(fileStream);

      res.on('data', (chunk) => {
        downloadedBytes += chunk.length;
        if (typeof onProgress === 'function' && totalBytes > 0) {
          onProgress(downloadedBytes, totalBytes);
        }
      });

      fileStream.on('finish', () => {
        fileStream.close();
        resolve({
          path: destPath,
          size: downloadedBytes
        });
      });

      fileStream.on('error', (err) => {
        fs.unlink(destPath, () => {});
        reject(new DownloadError(`Lỗi khi ghi file video vào đĩa: ${err.message}`));
      });

      res.on('error', (err) => {
        fileStream.destroy();
        fs.unlink(destPath, () => {});
        reject(new DownloadError(`Lỗi kết nối stream trong quá trình tải video: ${err.message}`));
      });

    }).on('error', (err) => {
      reject(new DownloadError(`Lỗi kết nối mạng khi gửi yêu cầu tải video: ${err.message}`));
    });

  } catch (err) {
    reject(new DownloadError(`URL tải video bị lỗi hoặc không hợp lệ: ${urlStr}`));
  }
}

/**
 * Tải video từ URL chỉ định và lưu vào đường dẫn đích.
 */
function downloadVideo(url, outputDir, fileName, onProgress = null) {
  return new Promise((resolve, reject) => {
    try {
      if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
      }

      const fullFileName = fileName.endsWith('.mp4') ? fileName : `${fileName}.mp4`;
      const destPath = path.join(outputDir, fullFileName);

      downloadWithRedirect(url, destPath, onProgress, resolve, reject);
    } catch (err) {
      reject(new DownloadError(`Lỗi khởi tạo tải xuống: ${err.message}`));
    }
  });
}

module.exports = {
  sanitizeFilename,
  downloadVideo
};
