const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec, spawn } = require('child_process');
const os = require('os');

// Import core modules
const { extractDouyinUrl } = require('./src/parser');
const { resolveAllRedirects, extractVideoId } = require('./src/resolver');
const { extractVideoInfo } = require('./src/extractor');
const { downloadVideo, sanitizeFilename } = require('./src/downloader');
const { DouyinDownloaderError } = require('./src/errors');

const DEFAULT_PORT = 49152; // Port ngẫu nhiên cao tránh trùng lặp
const PUBLIC_DIR = path.join(__dirname, 'public');

// Nếu chạy trong file EXE (pkg), ta cần lưu video ra đĩa thực bên cạnh file EXE
const isPkg = typeof process.pkg !== 'undefined';
const baseDir = isPkg ? path.dirname(process.execPath) : __dirname;
const TEMP_DIR = path.join(baseDir, 'temp');

// Tạo thư mục tạm thời nếu chưa có
if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

// Cấu hình lưu trữ đường dẫn
const CONFIG_FILE = path.join(baseDir, 'config.json');

function readConfig() {
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      const content = fs.readFileSync(CONFIG_FILE, 'utf8');
      const config = JSON.parse(content);
      if (config.downloadDir) {
        return config.downloadDir;
      }
    } catch (e) {
      console.error("Lỗi đọc file cấu hình config.json:", e.message);
    }
  }
  return null;
}

function writeConfig(dirPath) {
  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify({ downloadDir: dirPath }, null, 2), 'utf8');
  } catch (e) {
    console.error("Lỗi ghi file cấu hình config.json:", e.message);
  }
}

// Hàm di chuyển file an toàn (hỗ trợ cross-device link)
function moveFile(src, dest) {
  try {
    fs.renameSync(src, dest);
  } catch (err) {
    if (err.code === 'EXDEV') {
      fs.copyFileSync(src, dest);
      fs.unlinkSync(src);
    } else {
      throw err;
    }
  }
}

// Hàm gọi SaveFileDialog của Windows thông qua PowerShell
function showSaveFileDialog(defaultFileName, initialDir) {
  return new Promise((resolve, reject) => {
    const platform = os.platform();
    if (platform !== 'win32') {
      // Đối với macOS/Linux khi chạy local, ta lưu trực tiếp vào Downloads hoặc HOME
      const fallbackDir = path.join(os.homedir(), 'Downloads');
      return resolve(path.join(fallbackDir, defaultFileName));
    }

    const cleanDefaultName = defaultFileName.replace(/'/g, "''");
    const cleanInitialDir = initialDir ? initialDir.replace(/'/g, "''") : '';

    let initialDirScript = '';
    if (cleanInitialDir && fs.existsSync(cleanInitialDir)) {
      initialDirScript = `$dialog.InitialDirectory = '${cleanInitialDir}';`;
    }

    const psCommand = `
      $code = 'using System; using System.Runtime.InteropServices; public class Win32 { [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd); [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow); }';
      Add-Type -TypeDefinition $code -ErrorAction SilentlyContinue;
      [System.Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms') | Out-Null;
      $form = New-Object System.Windows.Forms.Form;
      $form.TopMost = $true;
      $form.Width = 1;
      $form.Height = 1;
      $form.Opacity = 0;
      $form.ShowInTaskbar = $false;
      $form.WindowState = [System.Windows.Forms.FormWindowState]::Minimized;
      
      $form.add_Shown({
        [Win32]::ShowWindowAsync($form.Handle, 9) | Out-Null;
        [Win32]::SetForegroundWindow($form.Handle) | Out-Null;
      });

      $dialog = New-Object System.Windows.Forms.SaveFileDialog;
      $dialog.Filter = 'Video Files (*.mp4)|*.mp4';
      $dialog.FileName = '${cleanDefaultName}';
      $dialog.Title = 'Chọn nơi lưu video Douyin';
      ${initialDirScript}
      $result = $dialog.ShowDialog($form);
      if ($result -eq [System.Windows.Forms.DialogResult]::OK) {
        Write-Output $dialog.FileName
      }
      $form.Dispose();
    `;

    const flatCommand = psCommand.replace(/\n/g, ' ').trim();
    
    exec(`powershell -NoProfile -Command "${flatCommand}"`, (err, stdout, stderr) => {
      if (err) {
        return reject(err);
      }
      resolve(stdout.trim() || null);
    });
  });
}

// Helper: Lấy Content-Type tương ứng của file
function getContentType(filePath) {
  const extname = path.extname(filePath).toLowerCase();
  switch (extname) {
    case '.html': return 'text/html; charset=utf-8';
    case '.css': return 'text/css; charset=utf-8';
    case '.js': return 'application/javascript; charset=utf-8';
    case '.json': return 'application/json; charset=utf-8';
    case '.png': return 'image/png';
    case '.jpg': return 'image/jpeg';
    case '.gif': return 'image/gif';
    case '.ico': return 'image/x-icon';
    default: return 'application/octet-stream';
  }
}

// Helper: Phục vụ file tĩnh
function serveStaticFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found - Không tìm thấy file.');
      return;
    }
    res.writeHead(200, { 'Content-Type': getContentType(filePath) });
    res.end(data);
  });
}

// Helper: Đọc dữ liệu POST body JSON
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch (e) {
        reject(e);
      }
    });
  });
}

// Tự động mở trình duyệt Edge ở chế độ App Mode hoặc trình duyệt mặc định
function openBrowser(port) {
  const url = `http://localhost:${port}`;
  const platform = os.platform();
  
  console.log(`Đang khởi chạy giao diện GUI tại: ${url}`);
  
  if (platform === 'win32') {
    exec(`start msedge --app="${url}"`, (err) => {
      if (err) {
        exec(`start ${url}`);
      }
    });
  } else if (platform === 'darwin') {
    exec(`open "${url}"`);
  } else {
    exec(`xdg-open "${url}"`);
  }
}

// Hàm khởi tạo và chạy Server
function startServer(port) {
  const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    const method = req.method;

    // --- CÁC ENDPOINT API ---

    // 1. API Analyze URL Douyin
    if (pathname === '/api/analyze' && method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const text = body.text;

        if (!text) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'error', message: 'Thiếu tham số text chứa URL.' }));
          return;
        }

        const douyinUrl = extractDouyinUrl(text);
        const finalUrl = await resolveAllRedirects(douyinUrl);
        const videoInfo = await extractVideoInfo(finalUrl);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'success', data: videoInfo }));
      } catch (error) {
        console.error('Lỗi khi phân tích:', error.message);
        res.writeHead(error instanceof DouyinDownloaderError ? 400 : 500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'error', message: error.message || 'Lỗi không xác định khi phân tích.' }));
      }
      return;
    }

    // 2. API Download Video (Server-Sent Events)
    if (pathname === '/api/download' && method === 'GET') {
      const id = parsedUrl.searchParams.get('id');
      const title = parsedUrl.searchParams.get('title');
      const videoUrl = parsedUrl.searchParams.get('url');

      if (!id || !title || !videoUrl) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'error', message: 'Thiếu các tham số id, title hoặc url.' }));
        return;
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*'
      });

      const sendEvent = (data) => {
        res.write(`data: ${JSON.stringify(data)}\n\n`);
      };

      // Tên file tạm thời
      const tempFileName = `temp_${id}.mp4`;
      const tempFilePath = path.join(TEMP_DIR, tempFileName);

      try {
        const safeTitle = sanitizeFilename(title);
        const finalFileName = `${id}_${safeTitle}.mp4`;

        // Bước 1: Tải video về thư mục tạm
        const downloadResult = await downloadVideo(
          videoUrl,
          TEMP_DIR,
          tempFileName,
          (downloaded, total) => {
            const percent = Math.floor((downloaded / total) * 100);
            sendEvent({
              status: 'progress',
              percent,
              downloaded,
              total
            });
          }
        );

        // Bước 2: Báo về frontend là đang mở hộp thoại chọn nơi lưu
        sendEvent({
          status: 'save_prompt',
          message: 'Đang mở hộp thoại chọn nơi lưu...'
        });

        // Đọc cấu hình thư mục lưu lần trước
        const lastSavedDir = readConfig();

        // Bước 3: Hiển thị SaveFileDialog cho người dùng chọn
        const selectedFilePath = await showSaveFileDialog(finalFileName, lastSavedDir);

        if (selectedFilePath) {
          // Bước 4: Di chuyển file từ thư mục tạm sang vị trí người dùng chọn
          moveFile(tempFilePath, selectedFilePath);

          // Ghi nhớ thư mục cha để lần sau tự điều hướng
          const newSavedDir = path.dirname(selectedFilePath);
          writeConfig(newSavedDir);

          // Báo thành công
          sendEvent({
            status: 'completed',
            path: selectedFilePath,
            size: downloadResult.size
          });
        } else {
          // Người dùng bấm Cancel trong SaveFileDialog -> Xóa file tạm
          if (fs.existsSync(tempFilePath)) {
            fs.unlinkSync(tempFilePath);
          }
          sendEvent({
            status: 'error',
            message: 'Bạn đã hủy chọn vị trí lưu video.'
          });
        }
        res.end();
      } catch (err) {
        console.error('Lỗi khi tải video:', err.message);
        // Xóa file tạm nếu có lỗi xảy ra
        if (fs.existsSync(tempFilePath)) {
          fs.unlinkSync(tempFilePath);
        }
        sendEvent({
          status: 'error',
          message: err.message
        });
        res.end();
      }
      return;
    }

    // 3. API Open File Explorer (Highlight/Select File)
    if (pathname === '/api/config/open-explorer' && method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const filePath = body.filePath;

        if (!filePath) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'error', message: 'Thiếu tham số filePath.' }));
          return;
        }

        const platform = os.platform();
        if (platform === 'win32') {
          // Dùng spawn để truyền đối số trực tiếp, tránh lỗi mã hóa Unicode tiếng Việt (ví dụ: 'Máy tính') trên cmd.exe
          spawn('explorer.exe', [`/select,${filePath}`], { detached: true, stdio: 'ignore' });
        } else if (platform === 'darwin') {
          spawn('open', ['-R', filePath], { detached: true, stdio: 'ignore' });
        } else {
          spawn('xdg-open', [path.dirname(filePath)], { detached: true, stdio: 'ignore' });
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'success' }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'error', message: e.message }));
      }
      return;
    }

    // --- PHỤC VỤ CÁC FILE TĨNH (FRONTEND) ---
    
    let filePath = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname);

    const relative = path.relative(PUBLIC_DIR, filePath);
    const isSafe = relative && !relative.startsWith('..') && !path.isAbsolute(relative);
    
    if (pathname !== '/' && !isSafe) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('403 Forbidden - Quyền truy cập bị từ chối.');
      return;
    }

    fs.stat(filePath, (err, stats) => {
      if (err || !stats.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('404 Not Found - Không tìm thấy file.');
        return;
      }
      serveStaticFile(res, filePath);
    });
  });

  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') {
      console.log(`Port ${port} đã bị sử dụng, đang thử port ${port + 1}...`);
      startServer(port + 1);
    } else {
      console.error('Lỗi khởi động Server:', e.message);
    }
  });

  server.listen(port, () => {
    console.log(`Server đang lắng nghe tại http://localhost:${port}`);
    openBrowser(port);
  });
}

startServer(DEFAULT_PORT);
