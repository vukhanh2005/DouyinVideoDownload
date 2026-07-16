const { ExtractError } = require('./errors');

const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';

/**
 * Tải HTML của trang Douyin và trích xuất thông tin video từ window._ROUTER_DATA.
 */
async function extractVideoInfo(url) {
  let html = '';
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': MOBILE_UA,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache'
      }
    });

    if (!response.ok) {
      throw new ExtractError(`Không thể tải trang Douyin. HTTP Status: ${response.status}`);
    }

    html = await response.text();
  } catch (err) {
    if (err instanceof ExtractError) throw err;
    throw new ExtractError(`Lỗi kết nối mạng khi tải trang chi tiết video: ${err.message}`);
  }

  let routerDataRaw = null;
  
  const jsonMatch = html.match(/window\._ROUTER_DATA\s*=\s*({[\s\S]*?})(?:;?\s*<\/script>|;?\s*\n|$)/);
  if (jsonMatch && jsonMatch[1]) {
    routerDataRaw = jsonMatch[1];
  } else {
    const fallbackMatch = html.match(/window\._ROUTER_DATA\s*=\s*([^\n]+)/);
    if (fallbackMatch && fallbackMatch[1]) {
      let rawText = fallbackMatch[1].trim();
      rawText = rawText.replace(/;?\s*<\/script>.*$/, '');
      rawText = rawText.replace(/;$/, '');
      routerDataRaw = rawText;
    }
  }

  if (!routerDataRaw) {
    throw new ExtractError('Không tìm thấy dữ liệu video (window._ROUTER_DATA) trong trang HTML. Có thể Douyin đã thay đổi cấu trúc trang.');
  }

  let routerData;
  try {
    routerData = JSON.parse(routerDataRaw);
  } catch (err) {
    throw new ExtractError(`Lỗi khi parse dữ liệu JSON trích xuất được: ${err.message}`);
  }

  const loaderData = routerData.loaderData || {};
  let videoInfoRes = null;
  
  for (const key in loaderData) {
    if (loaderData[key] && loaderData[key].videoInfoRes) {
      videoInfoRes = loaderData[key].videoInfoRes;
      break;
    }
  }

  if (!videoInfoRes || !videoInfoRes.item_list || videoInfoRes.item_list.length === 0) {
    throw new ExtractError('Không tìm thấy danh sách video (item_list) trong dữ liệu trích xuất.');
  }

  const videoData = videoInfoRes.item_list[0];
  const videoId = videoData.aweme_id;
  const desc = videoData.desc || 'Video không có tiêu đề';
  const author = {
    nickname: videoData.author?.nickname || 'Ẩn danh',
    uniqueId: videoData.author?.unique_id || '',
    avatar: videoData.author?.avatar_thumb?.url_list?.[0] || ''
  };

  const statistics = {
    likes: videoData.statistics?.digg_count || 0,
    comments: videoData.statistics?.comment_count || 0,
    shares: videoData.statistics?.share_count || 0,
    collects: videoData.statistics?.collect_count || 0
  };

  const playAddrWm = videoData.video?.play_addr?.url_list?.[0] || '';
  if (!playAddrWm) {
    throw new ExtractError('Không tìm thấy liên kết tải video (play_addr) trong dữ liệu.');
  }

  const playAddrNoWm = playAddrWm.replace('/playwm/', '/play/');

  return {
    id: videoId,
    title: desc,
    author,
    statistics,
    urls: {
      watermark: playAddrWm,
      noWatermark: playAddrNoWm
    },
    raw: videoData
  };
}

module.exports = {
  extractVideoInfo
};
