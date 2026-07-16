document.addEventListener('DOMContentLoaded', () => {
  // DOM Elements
  const urlInput = document.getElementById('url-input');
  const analyzeBtn = document.getElementById('download-btn');
  const btnSpinner = document.getElementById('btn-spinner');
  const btnText = analyzeBtn.querySelector('.btn-text');
  
  const resultCard = document.getElementById('result-card');
  const videoAvatar = document.getElementById('video-avatar');
  const videoAuthor = document.getElementById('video-author');
  const videoTitle = document.getElementById('video-title');
  const statLikes = document.getElementById('stat-likes');
  const statComments = document.getElementById('stat-comments');
  const statShares = document.getElementById('stat-shares');
  const statCollects = document.getElementById('stat-collects');
  
  const startDownloadBtn = document.getElementById('start-download-btn');
  
  const progressCard = document.getElementById('progress-card');
  const progressStatus = document.getElementById('progress-status');
  const progressPercent = document.getElementById('progress-percent');
  const progressBarFill = document.getElementById('progress-bar-fill');
  const progressDownloaded = document.getElementById('progress-downloaded');
  const progressTotal = document.getElementById('progress-total');
  
  const alertBox = document.getElementById('alert-box');
  const alertIcon = document.getElementById('alert-icon');
  const alertMessage = document.getElementById('alert-message');

  let currentVideoInfo = null;
  let eventSource = null;

  // Utility: Hiển thị thông báo (Alert)
  function showAlert(message, type = 'error') {
    alertBox.className = `alert-box ${type}`;
    alertIcon.textContent = type === 'error' ? '❌' : '🎉';
    alertMessage.textContent = message;
    alertBox.style.display = 'flex';
  }

  function hideAlert() {
    alertBox.style.display = 'none';
  }

  // Utility: Format số lượng lớn (ví dụ 12345 -> 12.3K)
  function formatNumber(num) {
    if (num >= 1000000) {
      return (num / 1000000).toFixed(1) + 'M';
    }
    if (num >= 1000) {
      return (num / 1000).toFixed(1) + 'K';
    }
    return num.toString();
  }

  // Utility: Thiết lập trạng thái loading khi phân tích
  function setAnalyzeLoading(isLoading) {
    if (isLoading) {
      analyzeBtn.disabled = true;
      urlInput.disabled = true;
      btnSpinner.style.display = 'block';
      btnText.style.display = 'none';
      hideAlert();
      resultCard.style.display = 'none';
      progressCard.style.display = 'none';
    } else {
      analyzeBtn.disabled = false;
      urlInput.disabled = false;
      btnSpinner.style.display = 'none';
      btnText.style.display = 'block';
    }
  }

  // Event: Click nút Phân Tích
  analyzeBtn.addEventListener('click', async () => {
    const rawInput = urlInput.value.trim();
    if (!rawInput) {
      showAlert('Vui lòng nhập liên kết hoặc chuỗi chia sẻ Douyin.');
      return;
    }

    setAnalyzeLoading(true);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ text: rawInput })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Lỗi không xác định khi phân tích liên kết.');
      }

      currentVideoInfo = data.data;

      // Cập nhật giao diện kết quả
      videoAvatar.src = currentVideoInfo.author.avatar || 'https://p3.douyinpic.com/aweme/100x100/aweme-avatar/tos-cn-i-0813_owAAafIQICAgfidek5L06cAeEp0mmDA1GIc2AF.jpeg';
      videoAuthor.textContent = `${currentVideoInfo.author.nickname} (@${currentVideoInfo.author.uniqueId || 'Ẩn danh'})`;
      videoTitle.textContent = currentVideoInfo.title;
      
      statLikes.textContent = formatNumber(currentVideoInfo.statistics.likes);
      statComments.textContent = formatNumber(currentVideoInfo.statistics.comments);
      statShares.textContent = formatNumber(currentVideoInfo.statistics.shares);
      statCollects.textContent = formatNumber(currentVideoInfo.statistics.collects);

      resultCard.style.display = 'flex';
      startDownloadBtn.style.display = 'block';

    } catch (err) {
      showAlert(err.message);
    } finally {
      setAnalyzeLoading(false);
    }
  });

  // Event: Click nút Bắt đầu tải video không logo
  startDownloadBtn.addEventListener('click', () => {
    if (!currentVideoInfo) return;

    startDownloadBtn.style.display = 'none';
    progressCard.style.display = 'flex';
    
    progressStatus.textContent = 'Đang kết nối server để tải...';
    progressPercent.textContent = '0%';
    progressBarFill.style.width = '0%';
    progressDownloaded.textContent = '0.00 MB';
    progressTotal.textContent = '0.00 MB';
    hideAlert();

    const title = encodeURIComponent(currentVideoInfo.title);
    const url = encodeURIComponent(currentVideoInfo.urls.noWatermark);
    const id = encodeURIComponent(currentVideoInfo.id);

    if (eventSource) {
      eventSource.close();
    }

    eventSource = new EventSource(`/api/download?id=${id}&title=${title}&url=${url}`);

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        if (data.status === 'progress') {
          progressStatus.textContent = 'Đang tải video không logo...';
          const percent = data.percent || 0;
          progressPercent.textContent = `${percent}%`;
          progressBarFill.style.width = `${percent}%`;
          
          progressDownloaded.textContent = `${(data.downloaded / (1024 * 1024)).toFixed(2)} MB`;
          progressTotal.textContent = `${(data.total / (1024 * 1024)).toFixed(2)} MB`;
        } 
        else if (data.status === 'save_prompt') {
          // Trạng thái mở SaveFileDialog
          progressStatus.textContent = 'Vui lòng chọn nơi lưu video trên máy tính của bạn...';
          progressPercent.textContent = '100%';
          progressBarFill.style.width = '100%';
        }
        else if (data.status === 'completed') {
          progressStatus.textContent = 'Đã lưu video thành công!';
          progressPercent.textContent = '100%';
          progressBarFill.style.width = '100%';
          
          eventSource.close();
          eventSource = null;

          showAlert(`Tải thành công! Video đã được lưu. Đang tự động mở File Explorer...`, 'success');

          // Gọi API mở File Explorer và highlight file video
          fetch('/api/config/open-explorer', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ filePath: data.path })
          }).catch(err => {
            console.error("Lỗi khi gọi mở File Explorer:", err);
          });
        } 
        else if (data.status === 'error') {
          eventSource.close();
          eventSource = null;
          
          progressStatus.textContent = 'Tải xuống thất bại.';
          startDownloadBtn.style.display = 'block';
          showAlert(data.message || 'Lỗi không xác định trong quá trình tải xuống.');
        }
      } catch (err) {
        eventSource.close();
        eventSource = null;
        startDownloadBtn.style.display = 'block';
        showAlert('Lỗi xử lý dữ liệu tiến trình.');
      }
    };

    eventSource.onerror = (err) => {
      eventSource.close();
      eventSource = null;
      startDownloadBtn.style.display = 'block';
      progressStatus.textContent = 'Lỗi kết nối server.';
      showAlert('Không thể kết nối đến máy chủ để tải video.');
    };
  });
});
