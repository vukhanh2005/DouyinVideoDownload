#!/usr/bin/env node

const readline = require('readline/promises');
const { stdin: input, stdout: output } = require('process');
const path = require('path');

// Import các module tự xây dựng
const { extractDouyinUrl } = require('./src/parser.js');
const { resolveAllRedirects, extractVideoId } = require('./src/resolver.js');
const { extractVideoInfo } = require('./src/extractor.js');
const { downloadVideo, sanitizeFilename } = require('./src/downloader.js');
const { DouyinDownloaderError } = require('./src/errors.js');

// Màu sắc terminal ANSI
const COLORS = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  bgBlue: '\x1b[44m'
};

// Hiển thị Banner ASCII Art đẹp mắt
function printBanner() {
  console.log(`\n${COLORS.bold}${COLORS.cyan}====================================================`);
  console.log(`     ____                   _          __  __      `);
  console.log(`    / __ \\____  __  ____  _(_)___     / / / /____  `);
  console.log(`   / / / / __ \\/ / / / / / / / __ \\   / /_/ / ___/  `);
  console.log(`  / /_/ / /_/ / /_/ / /_/ / / / / /  / __  (__  )   `);
  console.log(` /_____/\\____/\\__,_/\\__, /_/_/_/ /_/[_/_/_/____/    `);
  console.log(`                   /____/                           `);
  console.log(`  Bypass Login & No-Watermark Douyin Downloader CLI`);
  console.log(`====================================================${COLORS.reset}\n`);
}

// Biến quản lý spinner CLI
let spinnerInterval = null;
function startSpinner(text) {
  const chars = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
  let i = 0;
  process.stdout.write(`  ${COLORS.cyan}${chars[i]}${COLORS.reset} ${text}`);
  spinnerInterval = setInterval(() => {
    i = (i + 1) % chars.length;
    process.stdout.write(`\r  ${COLORS.cyan}${chars[i]}${COLORS.reset} ${text}`);
  }, 80);
}

function stopSpinner(success = true, statusText = '') {
  if (spinnerInterval) {
    clearInterval(spinnerInterval);
    spinnerInterval = null;
  }
  const mark = success 
    ? `${COLORS.bold}${COLORS.green}✔${COLORS.reset}` 
    : `${COLORS.bold}${COLORS.red}✖${COLORS.reset}`;
  process.stdout.write(`\r  ${mark} ${statusText}\n`);
}

// In bảng thông tin chi tiết của video
function printVideoTable(info) {
  console.log(`\n${COLORS.bold}${COLORS.magenta}📸 THÔNG TIN VIDEO TRÍCH XUẤT:${COLORS.reset}`);
  console.log(`${COLORS.bold}───────────────────────────────────────────────────${COLORS.reset}`);
  console.log(`  ${COLORS.bold}ID Video:${COLORS.reset}      ${info.id}`);
  console.log(`  ${COLORS.bold}Tác giả:${COLORS.reset}       ${COLORS.green}${info.author.nickname}${COLORS.reset} (@${info.author.uniqueId})`);
  console.log(`  ${COLORS.bold}Tiêu đề:${COLORS.reset}       ${info.title.substring(0, 100)}${info.title.length > 100 ? '...' : ''}`);
  console.log(`  ${COLORS.bold}Lượt thích:${COLORS.reset}    ${COLORS.yellow}${info.statistics.likes.toLocaleString()}${COLORS.reset} | ${COLORS.bold}Bình luận:${COLORS.reset} ${info.statistics.comments.toLocaleString()}`);
  console.log(`  ${COLORS.bold}Chia sẻ:${COLORS.reset}       ${info.statistics.shares.toLocaleString()} | ${COLORS.bold}Yêu thích:${COLORS.reset} ${info.statistics.collects.toLocaleString()}`);
  console.log(`${COLORS.bold}───────────────────────────────────────────────────${COLORS.reset}\n`);
}

// Vẽ thanh tiến trình tải xuống
function drawProgressBar(downloaded, total) {
  const width = 30;
  const ratio = downloaded / total;
  const percentage = Math.floor(ratio * 100);
  const filledCount = Math.round(ratio * width);
  const emptyCount = width - filledCount;
  
  const filled = `${COLORS.green}█${COLORS.reset}`.repeat(filledCount);
  const empty = `${COLORS.white}░${COLORS.reset}`.repeat(emptyCount);
  
  const downloadedMb = (downloaded / (1024 * 1024)).toFixed(2);
  const totalMb = (total / (1024 * 1024)).toFixed(2);
  
  process.stdout.write(`\r  Tải video: [${filled}${empty}] ${COLORS.bold}${percentage}%${COLORS.reset} | ${downloadedMb} MB / ${totalMb} MB`);
}

// Quy trình thực thi chính
async function main() {
  printBanner();
  
  let rawInput = process.argv[2];
  
  if (!rawInput) {
    const rl = readline.createInterface({ input, output });
    try {
      rawInput = await rl.question(`${COLORS.bold}${COLORS.yellow}👉 Vui lòng dán liên kết hoặc chuỗi chia sẻ Douyin: ${COLORS.reset}`);
    } finally {
      rl.close();
    }
  }

  rawInput = rawInput?.trim();
  if (!rawInput) {
    console.log(`\n${COLORS.bold}${COLORS.red}✖ Lỗi: Không nhận được thông tin đầu vào. Kết thúc.${COLORS.reset}\n`);
    process.exit(1);
  }

  const isPkg = typeof process.pkg !== 'undefined';
  const baseDir = isPkg ? path.dirname(process.execPath) : __dirname;
  const outputDir = path.join(baseDir, 'downloads');

  try {
    console.log(`${COLORS.bold}${COLORS.blue}ℹ Bắt đầu xử lý đầu vào...${COLORS.reset}`);
    const douyinUrl = extractDouyinUrl(rawInput);
    console.log(`  ↳ URL trích xuất: ${COLORS.cyan}${douyinUrl}${COLORS.reset}`);

    startSpinner('Đang theo dõi redirect để tìm liên kết gốc...');
    const finalUrl = await resolveAllRedirects(douyinUrl);
    const videoId = extractVideoId(finalUrl);
    stopSpinner(true, `Đã tìm thấy link video gốc (ID: ${COLORS.bold}${videoId}${COLORS.reset})`);

    startSpinner('Đang phân tích thông tin video và giải mã link không watermark...');
    const videoInfo = await extractVideoInfo(finalUrl);
    stopSpinner(true, 'Đã lấy thành công thông tin video!');

    printVideoTable(videoInfo);

    const safeTitle = sanitizeFilename(videoInfo.title);
    const fileName = `${videoId}_${safeTitle}`;
    
    console.log(`${COLORS.bold}${COLORS.blue}ℹ Bắt đầu tải video không watermark...${COLORS.reset}`);
    
    const downloadResult = await downloadVideo(
      videoInfo.urls.noWatermark, 
      outputDir, 
      fileName, 
      (downloaded, total) => {
        drawProgressBar(downloaded, total);
      }
    );

    console.log('\n');
    
    console.log(`${COLORS.bold}${COLORS.green}🎉 TẢI VIDEO THÀNH CÔNG KHÔNG LOGO!${COLORS.reset}`);
    console.log(`📁 Thư mục lưu: ${COLORS.cyan}${outputDir}${COLORS.reset}`);
    console.log(`📄 File video:   ${COLORS.yellow}${path.basename(downloadResult.path)}${COLORS.reset}`);
    console.log(`⚖ Dung lượng:   ${(downloadResult.size / (1024 * 1024)).toFixed(2)} MB`);
    console.log(`${COLORS.bold}───────────────────────────────────────────────────${COLORS.reset}\n`);

  } catch (error) {
    if (spinnerInterval) {
      stopSpinner(false, 'Gặp lỗi trong quá trình xử lý!');
    }
    
    console.log('\n');
    if (error instanceof DouyinDownloaderError) {
      console.error(`${COLORS.bold}${COLORS.red}✖ LỖI HỆ THỐNG:${COLORS.reset}`);
      console.error(`  ↳ ${COLORS.red}${error.message}${COLORS.reset}`);
    } else {
      console.error(`${COLORS.bold}${COLORS.red}✖ LỖI KHÔNG XÁC ĐỊNH:${COLORS.reset}`);
      console.error(`  ↳ ${COLORS.red}${error.stack || error.message || error}${COLORS.reset}`);
    }
    console.log(`\n${COLORS.bold}${COLORS.yellow}💡 Vui lòng thử lại với một URL khác hoặc liên hệ kỹ thuật nếu lỗi lặp lại.${COLORS.reset}\n`);
    process.exit(1);
  }
}

main();
