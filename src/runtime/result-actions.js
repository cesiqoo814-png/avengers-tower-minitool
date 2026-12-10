import { IP } from './config.js';

function buildVersion(options) {
  const value = options && options.miniToolEnv && options.miniToolEnv.buildVersion;
  return /^[1-9]\d{6,}$/.test(String(value)) && Number.isSafeInteger(Number(value)) ? Number(value) : 0;
}

async function supportsInvite(xhs, tool) {
  if (!tool || typeof tool.share !== 'function') return false;
  let build = buildVersion(xhs.launchOptions);
  if (!build && typeof tool.getLaunchOptions === 'function') {
    try { build = buildVersion(await tool.getLaunchOptions()); } catch (_) { return false; }
  }
  return Math.floor(build / 1000) >= 9530;
}

export function bindResultActions(ui) {
  const el = ui.el;
  let tool, canInvite = false, busy = false;
  function buttons() {
    el.invite.disabled = busy || !canInvite;
    el.post.disabled = busy || !tool || typeof tool.postNote !== 'function';
    el.save.disabled = busy || (!!window.xhs && (!tool || typeof tool.saveImageToPhotosAlbum !== 'function'));
    el.again.disabled = busy;
  }
  async function refresh() {
    const xhs = window.xhs;
    tool = xhs && xhs.miniTool;
    canInvite = false;
    buttons();
    canInvite = await supportsInvite(xhs, tool);
    buttons();
    let hint = '';
    if (!xhs) hint = '本地预览可下载工牌。邀请朋友和发笔记可在小红书内使用。';
    else if (!canInvite) hint = '邀请朋友需在小红书 9.53 或更高版本中全屏打开。';
    el.platformHint.textContent = hint;
    el.platformHint.hidden = !hint;
  }

  async function cardFile() {
    const data = el.card.toDataURL('image/png');
    if (tool && typeof tool.writeTempFile === 'function') {
      try {
        const file = await tool.writeTempFile({ data });
        if (file && file.filePath) return file.filePath;
      } catch (_) { /* 发布和保存也接受工牌的 PNG 数据。 */ }
    }
    return data;
  }
  function action(button, perform, failure) {
    button.addEventListener('click', async function () {
      if (busy || button.disabled) return;
      busy = true;
      buttons();
      ui.resultStatus('');
      try { await perform(); }
      catch (error) {
        const code = Number(error && error.errCode);
        let message = failure;
        if (button === el.invite && code === 15502) message = '分享面板未打开，请在小红书内全屏打开小工具后再试。';
        if (button === el.invite && code === 15503) message = '今天的分享次数已用完，你仍可保存工牌。';
        ui.resultStatus(message);
      } finally {
        busy = false;
        buttons();
      }
    });
  }
  action(el.invite, function () {
    return tool.share({ type: 'card' });
  }, '暂时无法打开分享面板，请稍后重试。');
  action(el.post, async function () {
    await tool.postNote({
      title: '我在' + IP.tower + '上班的一天',
      content: el.share.textContent,
      pageType: 'photo_publish',
      mediaInfo: { image_resources: [{ url: await cardFile() }] }
    });
  }, '未能打开笔记编辑页，可先保存工牌。');
  action(el.save, async function () {
    const file = await cardFile();
    if (tool) {
      await tool.saveImageToPhotosAlbum({ filePath: file });
      ui.resultStatus('工牌已保存到相册。');
      return;
    }
    const link = document.createElement('a');
    link.href = file;
    link.download = 'avengers-badge.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
    ui.resultStatus('已开始下载工牌。');
  }, '工牌未保存，请检查相册权限或稍后重试。');
  return refresh;
}
